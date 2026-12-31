// The safety net for what no connector captures (personal Zalo, WeChat or WhatsApp, a phone call):
// silence becomes an alert. Runs hourly from /api/jobs/drain for every company.
//
//  silence      a milestone owned by the factory, mill or customer is due within 3 days or overdue (up to 14 days)
//               and nothing has come in from that party for 5 days, and nobody has updated the milestone.
//  send_failed  an approved reply could not be sent on its connected channel.
//
// Each alert is raised once per key, emailed to the person responsible (the order's owner, or whoever approved
// the reply), escalated by email to owners and managers after 24 hours, and resolved by itself when the gap
// closes: a message from the party, a milestone update, the reply sent, the order closed.
import type { SupabaseClient } from '@supabase/supabase-js';
import { listOrders } from '@/lib/orders';
import { LABELS, isoOf, dayOf, today, type MilestoneKey } from '@/lib/core/path';
import { brandedHtml, sendMail } from '@/lib/mail';
import { emailDays } from '@/lib/email-schedule';

type Client = SupabaseClient<any, 'merch', any>; // eslint-disable-line @typescript-eslint/no-explicit-any

const APP = process.env.NEXT_PUBLIC_APP_URL || 'https://merch.getvia.xyz';
const SILENT_DAYS = 5, AHEAD = 3, BEHIND = 14, ESCALATE_HOURS = 24;
const DAY = 86_400_000;

type NewAlert = { kind: 'silence' | 'unsent' | 'send_failed'; key: string; order_id: string | null; party_id: string | null; message_id: string | null; milestone: string | null; due_date: string | null; assignee_user_id: string | null; detail: Record<string, unknown>; track?: 'production' | 'development'; style_id?: string | null; sample_id?: string | null };

export async function runAlerts(sb: Client, tenantId: string) {
  const now = Date.now(), T = today();
  const out = { raised: 0, resolved: 0, notified: 0, escalated: 0 };
  const [{ data: tenant }, orders, { data: owners }, { data: heard }, { data: touched }, { data: unsent }, { data: open }] = await Promise.all([
    sb.from('tenants').select('slug, name, settings').eq('id', tenantId).single(),
    listOrders(tenantId, { status: 'open' }, sb),
    sb.from('orders').select('id, owner_user_id').eq('tenant_id', tenantId).eq('status', 'open'),
    sb.from('messages').select('party_id, received_at').eq('tenant_id', tenantId).eq('direction', 'in').not('party_id', 'is', null).gte('received_at', new Date(now - 30 * DAY).toISOString()),
    sb.from('milestones').select('order_id, key, updated_at').eq('tenant_id', tenantId).gte('updated_at', new Date(now - 30 * DAY).toISOString()),
    sb.from('messages').select('id, created_at, sent_at, party_id, order_id, channel_id, raw').eq('tenant_id', tenantId).eq('direction', 'out').is('sent_at', null).not('raw->>draft_id', 'is', null),
    sb.from('alerts').select('id, kind, key, order_id, party_id, message_id, milestone, due_date, created_at, assignee_user_id, notified_at, escalated_at, detail').eq('tenant_id', tenantId).eq('status', 'open'),
  ]);
  const lastHeard = new Map<string, number>();
  for (const m of heard || []) { const t = Date.parse(m.received_at); if (t > (lastHeard.get(m.party_id) || 0)) lastHeard.set(m.party_id, t); }
  const lastTouched = new Map<string, number>();
  for (const m of touched || []) { const k = `${m.order_id}:${m.key}`, t = Date.parse(m.updated_at); if (t > (lastTouched.get(k) || 0)) lastTouched.set(k, t); }
  const ownerOf = new Map((owners || []).map((o) => [o.id, o.owner_user_id as string | null]));

  // 1. what should be open now
  const want: NewAlert[] = [];
  for (const o of orders) {
    const seen = new Set<string>();   // one silence alert per order and party: the most urgent milestone
    for (const m of Object.values(o.health.p).sort((x, y) => (x.expected ?? x.f) - (y.expected ?? y.f))) {
      if (m.status === 'done') continue;
      const due = m.expected ?? m.f;
      if (due - T > AHEAD || T - due > BEHIND) continue;
      const party = m.owner === 'factory' ? o.factory : m.owner === 'mill' ? o.mill : m.owner === 'customer' ? o.customer : null;
      if (!party || seen.has(party.id)) continue;
      const since = now - SILENT_DAYS * DAY;
      if ((lastHeard.get(party.id) || 0) > since || (lastTouched.get(`${o.id}:${m.key}`) || 0) > since) continue;
      const days = lastHeard.get(party.id) ? Math.floor((now - lastHeard.get(party.id)!) / DAY) : null;
      seen.add(party.id);
      // an overdue open milestone's forecast is always today, so the alert is keyed and dated on the date it was
      // promised (the reported date, else the plan): the same gap stays one alert instead of a new one every day
      const promised = m.expected ?? m.plan;
      want.push({ kind: 'silence', key: `silence:${o.id}:${m.key}:${isoOf(promised)}`, order_id: o.id, party_id: party.id, message_id: null, milestone: m.key, due_date: isoOf(promised), assignee_user_id: ownerOf.get(o.id) || null, detail: { po: o.po, customer: o.customer?.name || null, party: party.name, owner: m.owner, label: LABELS[m.key as MilestoneKey], days_silent: days } });
    }
  }
  // development: a sample round on a style due or overdue (a PO's own PP and TOP are covered by their milestones), not received, nothing heard from its maker for 5 days
  const { data: rounds } = await sb.from('samples').select('id, style_id, type, round, due_at, maker_party_id, updated_at, styles(code, owner_user_id), parties!samples_maker_party_id_fkey(name)').eq('tenant_id', tenantId).not('style_id', 'is', null).is('received_at', null).is('decision', null).not('maker_party_id', 'is', null).not('due_at', 'is', null);
  for (const r of rounds || []) {
    const due = dayOf(r.due_at as string);
    if (due - T > AHEAD || T - due > BEHIND) continue;
    const since = now - SILENT_DAYS * DAY;
    if ((lastHeard.get(r.maker_party_id as string) || 0) > since || Date.parse(r.updated_at) > since) continue;
    const st = r.styles as unknown as { code: string; owner_user_id: string | null } | null, maker = r.parties as unknown as { name: string } | null;
    const days = lastHeard.get(r.maker_party_id as string) ? Math.floor((now - lastHeard.get(r.maker_party_id as string)!) / DAY) : null;
    want.push({ kind: 'silence', key: `silence:sample:${r.id}:${r.due_at}`, order_id: null, party_id: r.maker_party_id as string, message_id: null, milestone: null, due_date: r.due_at as string, assignee_user_id: st?.owner_user_id || null, track: 'development', style_id: r.style_id as string, sample_id: r.id as string, detail: { style: st?.code || null, style_id: r.style_id, party: maker?.name || null, label: `${String(r.type).replace('_', ' ')} round ${r.round}`, days_silent: days } });
  }
  const draftIds = (unsent || []).map((m) => (m.raw as { draft_id?: string })?.draft_id).filter(Boolean) as string[];
  const { data: drafts } = draftIds.length ? await sb.from('drafts').select('id, decided_by, title').in('id', draftIds) : { data: [] };
  const draftOf = new Map((drafts || []).map((d) => [d.id, d]));
  const poOf = new Map(orders.map((o) => [o.id, o.po]));
  const partyName = new Map(orders.flatMap((o) => [o.customer, o.factory, o.mill]).filter(Boolean).map((p) => [p!.id, p!.name]));
  for (const m of unsent || []) {
    const raw = (m.raw || {}) as { draft_id?: string; send?: string; send_error?: string };
    const d = raw.draft_id ? draftOf.get(raw.draft_id) : null;
    const base = { order_id: m.order_id, party_id: m.party_id, message_id: m.id, milestone: null, due_date: null, assignee_user_id: d?.decided_by || ownerOf.get(m.order_id || '') || null };
    const detail = { po: poOf.get(m.order_id || '') || null, party: partyName.get(m.party_id || '') || null, title: d?.title || null };
    if (raw.send === 'failed') want.push({ kind: 'send_failed', key: `send_failed:${m.id}`, ...base, detail: { ...detail, error: raw.send_error || null } });
  }

  // 2. close what no longer applies (the party wrote, the milestone moved, the reply went, the order closed)
  const wantKeys = new Set(want.map((w) => w.key));
  for (const a of open || []) {
    if (wantKeys.has(a.key)) continue;
    const heardAfter = a.party_id && (lastHeard.get(a.party_id) || 0) > Date.parse(a.created_at);
    const resolution = a.kind === 'silence' ? (heardAfter ? 'heard' : 'updated') : 'sent';
    await sb.from('alerts').update({ status: 'resolved', resolved_at: new Date().toISOString(), resolution }).eq('id', a.id);
    out.resolved++;
  }

  // 3. raise the new ones (unique on tenant + key, so a second pass is a no-op)
  const have = new Set((open || []).map((a) => a.key));
  const fresh = want.filter((w) => !have.has(w.key));
  if (fresh.length) {
    const { data: inserted } = await sb.from('alerts').upsert(fresh.map((w) => ({ ...w, tenant_id: tenantId })), { onConflict: 'tenant_id,key', ignoreDuplicates: true }).select('id, key, kind, detail, assignee_user_id, due_date, milestone');
    out.raised = inserted?.length || 0;
    // a key that already exists was resolved earlier (the party wrote, or the old daily key landed on this date):
    // the same gap is open again, so reopen that row. A person's dismissal stands.
    const made = new Set((inserted || []).map((r) => r.key as string));
    const again = fresh.filter((w) => !made.has(w.key));
    if (again.length) {
      const { data: back } = await sb.from('alerts').select('id, key').eq('tenant_id', tenantId).eq('status', 'resolved').in('key', again.map((w) => w.key));
      for (const r of back || []) {
        const w = again.find((x) => x.key === r.key)!;
        await sb.from('alerts').update({ status: 'open', resolved_at: null, resolution: null, notified_at: null, escalated_at: null, created_at: new Date().toISOString(), assignee_user_id: w.assignee_user_id, due_date: w.due_date, detail: w.detail }).eq('id', r.id);
        out.raised++;
      }
    }
  }

  // 4. email: the person responsible once, then owners and managers after 24 hours
  const { data: pending } = await sb.from('alerts').select('id, kind, detail, assignee_user_id, due_date, created_at, notified_at, escalated_at').eq('tenant_id', tenantId).eq('status', 'open');
  const toNotify = (pending || []).filter((a) => !a.notified_at);
  const toEscalate = (pending || []).filter((a) => !a.escalated_at && now - Date.parse(a.created_at) > ESCALATE_HOURS * 3_600_000);
  // a company on scheduled updates (lib/email-schedule.ts) sees its alerts on My day only; they are marked as told, so
  // going back to daily emails does not send the backlog
  if (emailDays(tenant?.settings)) {
    const at = new Date().toISOString();
    if (toNotify.length) await sb.from('alerts').update({ notified_at: at }).in('id', toNotify.map((a) => a.id));
    if (toEscalate.length) await sb.from('alerts').update({ escalated_at: at }).in('id', toEscalate.map((a) => a.id));
    return out;
  }
  if (toNotify.length || toEscalate.length) {
    const { data: members } = await sb.from('memberships').select('user_id, role').eq('tenant_id', tenantId);
    const managers = (members || []).filter((m) => ['owner', 'manager'].includes(m.role)).map((m) => m.user_id);
    const emailOf = async (id: string) => (await sb.auth.admin.getUserById(id)).data?.user?.email || null;
    const link = `${APP}/app/${tenant?.slug}`;
    const byPerson = new Map<string, typeof toNotify>();
    for (const a of toNotify) for (const u of a.assignee_user_id ? [a.assignee_user_id] : managers) byPerson.set(u, [...(byPerson.get(u) || []), a]);
    for (const [u, list] of byPerson) {
      const to = await emailOf(u); if (!to) continue;
      const body = [intro(list), ...cap(list), HOW];
      await sendMail({ to, subject: `VIA Merch: ${subjectOf(list)} at ${tenant?.name}`, text: body.join('\n\n') + `\n\n${link}`, html: brandedHtml({ title: titleOf(list), paragraphs: body, cta: { label: 'Open My day', url: link } }) }).catch(() => null);
      out.notified += list.length;
    }
    await Promise.all(toNotify.map((a) => sb.from('alerts').update({ notified_at: new Date().toISOString() }).eq('id', a.id)));
    if (toEscalate.length) {
      for (const u of managers) {
        const to = await emailOf(u); if (!to) continue;
        const body = [`Nobody has acted on ${toEscalate.length === 1 ? 'this' : `these ${toEscalate.length}`} for more than a day. ${intro(toEscalate)}`, ...cap(toEscalate), HOW];
        await sendMail({ to, subject: `VIA Merch: still open after a day, ${subjectOf(toEscalate)} at ${tenant?.name}`, text: body.join('\n\n') + `\n\n${link}`, html: brandedHtml({ title: 'Still open after a day', paragraphs: body, cta: { label: 'Open My day', url: link } }) }).catch(() => null);
      }
      await Promise.all(toEscalate.map((a) => sb.from('alerts').update({ escalated_at: new Date().toISOString() }).eq('id', a.id)));
      out.escalated += toEscalate.length;
    }
  }
  return out;
}

type Line = { kind: string; detail: unknown; due_date: string | null };
const HOW = 'If you already heard on Zalo, WeChat, WhatsApp or by phone, forward the message to your VIA address or update the date on the order, and the alert clears. Otherwise open My day and press Chase: VIA drafts the reminder for you to approve.';

// most overdue first, twelve lines, then a count
export const cap = (list: Line[], T = today()) => [...[...list].sort((a, b) => (a.due_date || '9').localeCompare(b.due_date || '9')).slice(0, 12).map((a) => lineOf(a, T)), ...(list.length > 12 ? [`And ${list.length - 12} more on My day.`] : [])];

export function subjectOf(list: Line[]) {
  const silent = list.filter((a) => a.kind === 'silence').length, other = list.length - silent;
  const parts = [silent ? `${silent} date${silent > 1 ? 's' : ''} with no word from the supplier or customer` : '', other ? `${other} repl${other > 1 ? 'ies' : 'y'} not sent` : ''].filter(Boolean);
  return parts.join(', ');
}
const titleOf = (list: Line[]) => list.every((a) => a.kind === 'silence') ? 'Due soon or overdue, and nobody has told us' : 'Things to check today';
const intro = (list: Line[]) => list.some((a) => a.kind === 'silence')
  ? 'Each line is an order milestone that is overdue or due within 3 days, where the factory, mill or customer responsible has sent nothing for at least 5 days and nobody has updated the date.'
  : 'Each line is an approved reply that VIA could not send.';

const fmt = (iso: string) => new Date(iso.slice(0, 10) + 'T00:00:00Z').toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });
// "was due 30 Nov, 14 days ago" / "is due today" / "is due 16 Dec, in 2 days"
export function whenOf(iso: string, T = today()) {
  const n = dayOf(iso.slice(0, 10)) - T;
  if (n === 0) return 'is due today';
  if (n === 1) return `is due tomorrow, ${fmt(iso)}`;
  if (n > 1) return `is due ${fmt(iso)}, in ${n} days`;
  return `was due ${fmt(iso)}, ${-n} day${n === -1 ? '' : 's'} ago`;
}

export function lineOf(a: Line, T = today()) {
  const d = (a.detail || {}) as { po?: string; customer?: string | null; style?: string; party?: string; owner?: string; label?: string; days_silent?: number | null; title?: string; error?: string };
  const what = d.po ? `PO ${d.po}${d.customer ? ` for ${d.customer}` : ''}` : `Style ${d.style || '-'}`;
  if (a.kind === 'silence') {
    // the customer approves lab dips, fits and PP samples; everyone else delivers
    const label = d.owner === 'customer' ? `${d.label} approval from ${d.party}` : `${d.label} from ${d.party}`;
    const heard = d.days_silent != null ? `Last message from them ${d.days_silent} day${d.days_silent === 1 ? '' : 's'} ago.` : 'No message from them in the last 30 days.';
    return `${what}: ${label} ${a.due_date ? whenOf(a.due_date, T) : 'is due'}. ${heard}`;
  }
  if (a.kind === 'unsent') return `${what}: the approved reply to ${d.party || 'the party'} has not been sent yet.`;
  return `${what}: the reply to ${d.party || 'the party'} could not be sent${d.error ? ` (${d.error})` : ''}.`;
}

// Hourly, for every company, within the drain's time budget.
export async function runAllAlerts(sb: Client, deadline: number) {
  const { data: every } = await sb.from('tenants').select('id, settings');
  const tenants = (every || []).filter((t) => !(t.settings as { scenario?: boolean } | null)?.scenario); // not VIA's own test company
  const total = { raised: 0, resolved: 0, notified: 0, escalated: 0 };
  for (const t of tenants || []) {
    if (Date.now() > deadline - 6000) break;
    const r = await runAlerts(sb, t.id);
    for (const k of Object.keys(total) as (keyof typeof total)[]) total[k] += r[k];
  }
  return total;
}
