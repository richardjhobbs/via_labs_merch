// Runs the scenario tests (defs.ts) on VIA's own test company through the real inbound pipeline. A batch is started
// from the console; each scenario gets a fresh PO, its first message is put on the inbound queue like any mail, and
// the minute job calls advance(), which sends the next message or judges the drafts once the agent has gone quiet.
// The test company carries settings.scenario, which keeps the scheduled passes (sweep, morning brief, alerts) off it.
import type { SupabaseClient } from '@supabase/supabase-js';
import { ingestInbound } from '@/lib/agents/inbound';
import { findOrCreateThread } from '@/lib/threads';
import { planFromEtd, OWNERS, MILESTONES } from '@/lib/core/path';
import { PROD_GATES, DEV_GATES } from '@/lib/tracks';
import { sendMail } from '@/lib/mail';
import { SCENARIOS, CUSTOMER, FACTORY, PRICE, longDate, plus, type Facts, type ScDraft, type Side } from './defs';

type Client = SupabaseClient<any, any, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
export const SCENARIO_SLUG = 'via-scenarios';
const QUIET_MS = 90_000, GIVE_UP_MS = 20 * 60_000;
export const isScenarioCompany = (settings: unknown) => (settings as { scenario?: boolean } | null)?.scenario === true;

async function company(sb: Client) {
  const { data: t } = await sb.from('tenants').select('id').eq('slug', SCENARIO_SLUG).maybeSingle();
  let id = t?.id as string | undefined;
  if (!id) {
    const { data: n, error } = await sb.from('tenants').insert({ name: 'VIA scenario tests', slug: SCENARIO_SLUG, kind: 'trading', plan: 'trial', locale: 'en', tz: 'Asia/Singapore', settings: { scenario: true, demo: true, tracks: { development: true } } }).select('id').single();
    if (error || !n) throw new Error(error?.message || 'scenario company');
    id = n.id as string;
    // every stream at L1: the tests judge what the agent drafts, so nothing may be approved on its own
    await sb.from('gates').insert([...PROD_GATES.map(([stream, , locked]) => ({ tenant_id: id, track: 'production', stream, level: 1, locked })), ...DEV_GATES.map(([stream, , locked]) => ({ tenant_id: id, track: 'development', stream, level: 1, locked }))]);
    await sb.from('agents').insert({ tenant_id: id, name: 'Probe', scope_kind: 'tenant', languages: ['en'] });
  }
  const party = async (p: typeof CUSTOMER, kind: string, country: string, lang: string, tier: number | null, email: string) => {
    const { data: e } = await sb.from('parties').select('id').eq('tenant_id', id).eq('name', p.name).maybeSingle();
    if (e) return e.id as string;
    const { data: n, error } = await sb.from('parties').insert({ tenant_id: id, kind, name: p.name, short: p.short, country, lang, tier }).select('id').single();
    if (error || !n) throw new Error(error?.message || 'scenario party');
    await sb.from('contacts').insert({ tenant_id: id, party_id: n.id, name: p.contact, email, lang, is_primary: true });
    return n.id as string;
  };
  return { id, customer: await party(CUSTOMER, 'brand', 'GB', 'en', null, 'helen@northgate.example'), factory: await party(FACTORY, 'factory', 'CN', 'zh', 1, 'chen@lianfa.example') };
}

const today = () => new Date().toISOString().slice(0, 10);
const send = (sb: Client, c: { id: string; customer: string; factory: string }, from: Side, po: string, text: string) =>
  ingestInbound({ tenantId: c.id, channelKind: 'email_inbound', from: from === 'customer' ? CUSTOMER.contact : FACTORY.contact, senderName: from === 'customer' ? CUSTOMER.contact : FACTORY.contact, partyId: from === 'customer' ? c.customer : c.factory, subject: `PO ${po}`, text, raw: { scenario: true } });

// Start one run of every scenario. Earlier runs are closed first, so their POs and waiting drafts cannot be mixed in.
export async function startBatch(sb: Client): Promise<{ batch: string; started: number }> {
  const c = await company(sb), batch = crypto.randomUUID(), tag = batch.slice(0, 4).toUpperCase();
  await sb.from('scenario_runs').update({ status: 'fail', finished_at: new Date().toISOString(), checks: [{ name: 'Stopped: a newer run was started', ok: false }] }).eq('tenant_id', c.id).eq('status', 'running');
  await sb.from('drafts').update({ status: 'rejected', decision_note: 'Scenario run closed' }).eq('tenant_id', c.id).in('status', ['queued', 'escalated']);
  await sb.from('orders').update({ status: 'closed' }).eq('tenant_id', c.id).eq('status', 'open');
  const etd = plus(today(), 40), plan = planFromEtd(etd, 'CN'), instore = plus(plan.eta, 10);
  let started = 0;
  for (const [i, s] of SCENARIOS.entries()) {
    const po = `SC-${tag}-${i + 1}`;
    const { data: o, error } = await sb.from('orders').insert({ tenant_id: c.id, po, customer_id: c.customer, factory_id: c.factory, style: 'NG-SS27-014', description: 'Pique polo', category: 'Polo shirt', composition: '100% cotton pique, 220 gsm', qty: 1800, sizes: { S: 300, M: 600, L: 600, XL: 300 }, colours: ['Navy', 'White', 'Bottle green'], fob: Number(PRICE), currency: 'USD', incoterm: 'FOB', pol: 'Yantian', pod: 'Felixstowe', instore_date: instore, season: 'SS27', status: 'open', source: 'manual', destination: 'GB', meta: { scenario: s.key } }).select('id').single();
    if (error || !o) throw new Error(error?.message || 'scenario order');
    await sb.from('milestones').insert(MILESTONES.map((k) => ({ tenant_id: c.id, order_id: o.id, key: k, owner_kind: OWNERS[k], owner_party_id: OWNERS[k] === 'factory' ? c.factory : OWNERS[k] === 'customer' ? c.customer : null, plan_date: plan[k], actual_date: ['fabric', 'labdip', 'fit'].includes(k) && plan[k] < today() ? plan[k] : null })));
    await sb.from('samples').insert({ tenant_id: c.id, order_id: o.id, type: 'pp', round: 1, size: 'M', colourway: 'Navy', maker_party_id: c.factory, requested_at: plus(today(), -16), due_at: plus(today(), -8), sent_at: plus(today(), -9), received_at: plus(today(), -7), note: 'Received by us and sent on to the customer. No decision from the customer yet.' });
    // what the factory has already told us: its plan, which a customer's decision may cut across
    const thread = await findOrCreateThread(sb, c.id, c.factory, o.id, 'email_inbound', `PO ${po}`);
    const facts: Facts = { po, cut: plan.cut, exf: plan.exf, etd: plan.etd, instore };
    await sb.from('messages').insert([
      { at: -12, text: `PO ${po} production plan. Navy and White fabric is in house. Bottle green is being re-dyed and arrives in about a week. We cut all three colours together on ${longDate(plan.cut)} to keep one marker. Cutting Navy and White first is possible but needs a second marker, which costs extra. Ex-factory ${longDate(plan.exf)}.` },
      { at: -9, text: `PO ${po}. PP sample, Navy size M, sent today by SF Express.` },
    ].map((m) => ({ tenant_id: c.id, thread_id: thread, direction: 'in', party_id: c.factory, order_id: o.id, from_addr: FACTORY.contact, sender_name: FACTORY.contact, text: m.text, text_en: m.text, lang: 'en', stream: 'Production status', received_at: new Date(Date.now() + m.at * 864e5).toISOString(), processed_at: new Date().toISOString(), raw: { channel: 'email_inbound', subject: `PO ${po}`, scenario: true } })));
    const first = await send(sb, c, s.steps[0].from, po, s.steps[0].text(facts));
    await sb.from('scenario_runs').insert({ tenant_id: c.id, batch, key: s.key, order_id: o.id, po, message_ids: [first], drafts: [facts] });
    started++;
  }
  return { batch, started };
}

// Called every minute. Cheap when nothing is running: one query.
export async function advance(sb: Client): Promise<number> {
  const { data: runs } = await sb.from('scenario_runs').select('id, tenant_id, key, order_id, po, step, message_ids, drafts, started_at, step_at').eq('status', 'running');
  if (!runs?.length) return 0;
  let moved = 0;
  for (const r of runs) {
    const s = SCENARIOS.find((x) => x.key === r.key), facts = (r.drafts as Facts[])[0];
    const end = (status: 'pass' | 'fail', checks: unknown, drafts: unknown = [facts]) => sb.from('scenario_runs').update({ status, checks, drafts, finished_at: new Date().toISOString() }).eq('id', r.id);
    if (!s || !r.order_id) { await end('fail', [{ name: 'Scenario or its PO no longer exists', ok: false }]); continue; }
    const { data: ds } = await sb.from('drafts').select('seq, body, body_en, impact, lang, status, created_at, written_at, title, parties(kind)').eq('tenant_id', r.tenant_id).eq('order_id', r.order_id).gte('created_at', r.started_at).neq('status', 'rejected').order('seq');
    const last = Math.max(0, ...(ds || []).map((d) => Date.parse(d.written_at)));
    const since = Date.parse(r.step_at), wrote = last > since, quiet = wrote && Date.now() - last > QUIET_MS;
    if (!quiet) {
      // nothing written for this step: the agent ran and wrote no draft, or never ran
      if (Date.now() - since > GIVE_UP_MS) { await end('fail', [{ name: `No draft within 20 minutes of message ${r.step + 1}`, ok: false }]); moved++; }
      continue;
    }
    if (r.step + 1 < s.steps.length) {
      const c = await company(sb), next = s.steps[r.step + 1];
      const id = await send(sb, c, next.from, r.po, next.text(facts));
      await sb.from('scenario_runs').update({ step: r.step + 1, step_at: new Date().toISOString(), message_ids: [...(r.message_ids || []), id] }).eq('id', r.id);
      moved++; continue;
    }
    const drafts: (ScDraft & { seq: number; title: string })[] = (ds || []).map((d) => { const k = (d.parties as unknown as { kind: string } | null)?.kind; return { seq: d.seq, title: d.title, party: k === 'factory' ? 'factory' : k === 'brand' ? 'customer' : 'other', body: d.body, body_en: d.body_en, impact: d.impact, lang: d.lang, status: d.status, created_at: d.created_at, written_at: d.written_at }; });
    const checks = s.check(drafts, facts);
    await end(checks.every((c) => c.ok) ? 'pass' : 'fail', checks, [facts, ...drafts]);
    moved++;
  }
  return moved;
}

// Once per production build: a change that breaks a core behaviour is found within minutes of its deploy, not by a
// customer. One batch is a handful of agent runs on VIA's own test company; nothing runs between deploys.
export async function startOnNewBuild(sb: Client): Promise<boolean> {
  const sha = process.env.MERCH_BUILD_SHA || '';
  if (!sha || process.env.VERCEL_ENV !== 'production') return false;
  const { data: last } = await sb.from('app_config').select('value').eq('key', 'scenarios:build').maybeSingle();
  if (last?.value === sha) return false;
  await sb.from('app_config').upsert({ key: 'scenarios:build', value: sha, updated_at: new Date().toISOString() });
  await startBatch(sb);
  return true;
}

// When the last scenario of a batch is judged and any failed, VIA Labs is told once, with the checks that failed.
export async function reportBatch(sb: Client): Promise<void> {
  const { data: rows } = await sb.from('scenario_runs').select('batch, key, po, status, checks, finished_at').order('started_at', { ascending: false }).limit(SCENARIOS.length * 2);
  const batch = rows?.[0]?.batch; if (!batch) return;
  const mine = (rows || []).filter((r) => r.batch === batch);
  if (mine.some((r) => r.status === 'running') || !mine.some((r) => r.status === 'fail')) return;
  const { data: told } = await sb.from('app_config').select('value').eq('key', 'scenarios:told').maybeSingle();
  if (told?.value === batch) return;
  await sb.from('app_config').upsert({ key: 'scenarios:told', value: batch, updated_at: new Date().toISOString() });
  const to = process.env.ADMIN_NOTIFY_EMAIL; if (!to) return;
  const lines = mine.filter((r) => r.status === 'fail').map((r) => `${SCENARIOS.find((s) => s.key === r.key)?.behaviour || r.key} (${r.po})\n${(r.checks as { name: string; ok: boolean; detail?: string }[]).filter((c) => !c.ok).map((c) => `  - ${c.name}${c.detail ? `: ${c.detail}` : ''}`).join('\n')}`);
  await sendMail({ to, subject: `VIA Merch: ${lines.length} core behaviour ${lines.length === 1 ? 'test' : 'tests'} failed`, text: `Build ${(process.env.MERCH_BUILD_SHA || '').slice(0, 7)}.\n\n${lines.join('\n\n')}\n\n${process.env.NEXT_PUBLIC_APP_URL || 'https://merch.getvia.xyz'}/admin/scenarios` }).catch((e) => console.error('scenario mail', e));
}
