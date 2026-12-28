// A person's decision on a draft, shared by the approval queue and the assistant panel.
import { getTranslations } from 'next-intl/server';
import { hasLlm, recordUsage, translate } from '@/lib/llm';
import { supabaseServer, supabaseAdmin } from '@/lib/supabase/server';
import { queueBrief } from '@/lib/agents/order-agent';
import { recordDecision } from '@/lib/agents/desks';
import { queueLesson } from '@/lib/agents/learning';
import { viewerOf, type requireTenant } from '@/lib/tenant';
import { seesDraft, onBehalf, type Member } from '@/lib/draft-scope';
import { brandedHtml, sendMail } from '@/lib/mail';
import { recordOutbound } from '@/lib/threads';
import { docOfDraft, docDecided } from '@/lib/tradedocs/decide';
import { mayApprove } from '@/lib/tradedocs/load';

type Me = Awaited<ReturnType<typeof requireTenant>>;

// A draft in another language carries its English beside it, shown to the approver and sent below the message to a
// supplier. When a person edits the text that is sent, the English is written again from it, so the two never
// disagree; if that cannot be done now, the old English is dropped, never sent stale.
async function englishOf(tenantId: string, body: string, was: string | null, lang: string | null): Promise<string | null> {
  if (!was || !lang || lang === 'en') return was;
  if (!hasLlm()) return null;
  try { const r = await translate(body, 'en', lang); await recordUsage(tenantId, r.usage, 'query'); return r.text.trim() && r.text.trim() !== body ? r.text.trim() : null; }
  catch (e) { console.error('[drafts] english not rewritten:', e instanceof Error ? e.message : e); return null; }
}

export async function decideDraft(me: Me, id: string, status: 'approved' | 'rejected', opts: { body?: string; note?: string } = {}): Promise<{ ok: boolean; error?: string; seq?: number }> {
  const { tenant, membership, user } = me;
  const te = await getTranslations('queue.err');
  const sb = await supabaseServer();
  const { data: d } = await sb.from('drafts').select('id, seq, title, body, body_en, lang, stream, status, order_id, party_id, source_message_id, track, style_id, assignee_user_id, waiting_layer, edited, parties(name), orders(customer_id), styles(customer_id)').eq('tenant_id', tenant.id).eq('id', id).maybeSingle();
  if (!d) return { ok: false, error: te('notFound') };
  if (d.status !== 'queued' && d.status !== 'escalated') return { ok: false, error: te('already'), seq: d.seq };
  // a message that carries an invoice or packing list is decided by an owner, a manager or a named approver only
  const doc = await docOfDraft(sb, tenant.id, id);
  // a viewer decides nothing, except a document they are named to approve (the accountant may hold a viewer's login)
  if (membership.role === 'viewer' && !doc) return { ok: false, error: te('viewer') };
  // anyone else decides only a draft that is theirs to see (routed to them, or unrouted about their customers on
  // their subjects): a direct link to someone else's draft decides nothing
  if (!doc && !seesDraft(d, viewerOf(me))) return { ok: false, error: te('notYours'), seq: d.seq };
  if (doc && !(await mayApprove(sb, membership))) return { ok: false, error: te('docApprover'), seq: d.seq };
  if (doc && doc.status !== 'submitted') return { ok: false, error: te('docNotWaiting'), seq: d.seq };
  const body = (opts.body || '').replace(/\r\n/g, '\n').trim(), note = (opts.note || '').trim();
  // an owner or manager deciding a draft that waits for someone else does it on their behalf: a reason is required,
  // the ledger names the person, and that person is told (founder, 15 Dec 2026)
  const members = doc ? [] : (((await supabaseAdmin().from('memberships').select('user_id, display_name, role, scopes').eq('tenant_id', tenant.id)).data || []) as Member[]);
  const behalf = doc ? [] : onBehalf(d, members, user.id);
  if (behalf.length && !note) return { ok: false, error: te('reasonNeeded'), seq: d.seq };
  const forNames = behalf.map((u) => members.find((m) => m.user_id === u)?.display_name || 'a colleague').join(', ');
  const who = membership.display_name || user.email || 'member', partyName = (d.parties as unknown as { name: string } | null)?.name || null;
  // the document is decided first, and only by the one click that finds it waiting: two approvers pressing
  // together cannot send it twice, and a document the cross-check now stops is not sent at all
  if (doc) { const r = await docDecided(tenant, user, who, doc, status, note, partyName); if (!r.ok) return { ok: false, error: r.error, seq: d.seq }; }
  const edited = status === 'approved' && !!body && body !== d.body.trim();
  const bodyEn = edited ? await englishOf(tenant.id, body, d.body_en, d.lang) : d.body_en;
  // a person named as approver of documents (the accountant) may hold a role that cannot write drafts: the
  // document's own approval rule was checked above, so its message is written by the server
  const { data: won, error } = await (doc ? supabaseAdmin() : sb).from('drafts').update({ status, body: edited ? body : d.body, ...(edited ? { body_en: bodyEn } : {}), edited: edited || !!d.edited, decided_by: user.id, decided_at: new Date().toISOString(), decision_note: note || null, on_behalf_of: behalf.length ? behalf : null }).eq('tenant_id', tenant.id).eq('id', id).in('status', ['queued', 'escalated']).select('id');
  if (error) return { ok: false, error: te('failed') };
  if (!won?.length) return { ok: false, error: te('already'), seq: d.seq };
  const hh = new Date().toLocaleTimeString('en-GB', { timeZone: tenant.tz, hour: '2-digit', minute: '2-digit' });
  await (doc ? supabaseAdmin() : sb).rpc('ledger_append', { p_tenant: tenant.id, p_channel: 'Console', p_actor: who, p_actor_user: user.id, p_counterparty: (d.parties as unknown as { name: string } | null)?.name || null, p_stream: d.stream, p_order: d.order_id, p_what: `${status === 'approved' ? (edited ? 'Edited and approved' : 'Approved') : 'Rejected'} Q-${d.seq}${behalf.length ? ` on behalf of ${forNames}` : ''}: ${d.title}${note ? ` (${behalf.length ? 'reason: ' : ''}${note})` : ''}`, p_gate: `${status.toUpperCase()} ${hh} · ${who}${behalf.length ? ' · ON BEHALF' : ''}`, p_gated: true, p_ref: { draft_id: id }, p_track: d.track || 'production', p_style: d.style_id || null });
  if (status === 'approved') await recordOutbound(tenant.id, { id: d.id, body: edited ? body : d.body, body_en: bodyEn, lang: d.lang, stream: d.stream, party_id: d.party_id, order_id: d.order_id, source_message_id: d.source_message_id, track: d.track, style_id: d.style_id }, who);
  await recordDecision(tenant.id, d.id, status, user.id, who);
  // a person's correction is something to learn from: an agent proposes a lesson, a person confirms it
  if (status === 'approved' && edited) await queueLesson(supabaseAdmin(), { tenant_id: tenant.id, draft_id: d.id, decision: 'edited', before: d.body, after: body });
  if (status === 'rejected' && note) await queueLesson(supabaseAdmin(), { tenant_id: tenant.id, draft_id: d.id, decision: 'rejected', before: d.body, note });
  await queueBrief(supabaseAdmin(), tenant.id, d.order_id, `draft ${status}`);
  if (behalf.length) await tellBehalf(tenant, behalf, who, status, d.seq, d.title, note);
  return { ok: true, seq: d.seq };
}

// A person's correction to a waiting draft, saved without approving or rejecting it. Same people as may decide it;
// a draft carrying a trade document is changed only at approval, under the document's own rule.
export async function saveDraftText(me: Me, id: string, text: string): Promise<{ ok: boolean; error?: string; seq?: number }> {
  const { tenant, membership, user } = me;
  const te = await getTranslations('queue.err');
  const sb = await supabaseServer();
  const { data: d } = await sb.from('drafts').select('id, seq, title, body, body_en, lang, stream, status, order_id, party_id, track, style_id, assignee_user_id, parties(name), orders(customer_id), styles(customer_id)').eq('tenant_id', tenant.id).eq('id', id).maybeSingle();
  if (!d) return { ok: false, error: te('notFound') };
  if (d.status !== 'queued' && d.status !== 'escalated') return { ok: false, error: te('already'), seq: d.seq };
  if (membership.role === 'viewer') return { ok: false, error: te('viewer'), seq: d.seq };
  if (!seesDraft(d, viewerOf(me))) return { ok: false, error: te('notYours'), seq: d.seq };
  if (await docOfDraft(sb, tenant.id, id)) return { ok: false, error: te('docApprover'), seq: d.seq };
  // the browser sends CRLF line ends; the stored text has LF
  const body = text.replace(/\r\n/g, '\n').trim();
  if (!body || body === d.body.trim()) return { ok: true, seq: d.seq };
  const { data: won, error } = await sb.from('drafts').update({ body, body_en: await englishOf(tenant.id, body, d.body_en, d.lang), edited: true }).eq('tenant_id', tenant.id).eq('id', id).in('status', ['queued', 'escalated']).select('id');
  if (error) return { ok: false, error: te('failed'), seq: d.seq };
  if (!won?.length) return { ok: false, error: te('already'), seq: d.seq };
  const who = membership.display_name || user.email || 'member';
  await sb.rpc('ledger_append', { p_tenant: tenant.id, p_channel: 'Console', p_actor: who, p_actor_user: user.id, p_counterparty: (d.parties as unknown as { name: string } | null)?.name || null, p_stream: d.stream, p_order: d.order_id, p_what: `Edited Q-${d.seq}, still waiting: ${d.title}`, p_gate: 'PERSON', p_gated: true, p_ref: { draft_id: id }, p_track: d.track || 'production', p_style: d.style_id || null });
  await queueLesson(supabaseAdmin(), { tenant_id: tenant.id, draft_id: d.id, decision: 'edited', before: d.body, after: body });
  return { ok: true, seq: d.seq };
}

// the person whose decision it was hears that someone else made it, and why; My day shows it too
async function tellBehalf(tenant: { name: string; slug: string }, ids: string[], who: string, status: 'approved' | 'rejected', seq: number, title: string, note: string) {
  const app = process.env.NEXT_PUBLIC_APP_URL || 'https://merch.getvia.xyz', link = `${app}/app/${tenant.slug}`;
  const verb = status === 'approved' ? 'approved' : 'rejected';
  const body = [`${who} ${verb} draft Q-${seq} on your behalf: ${title}.`, `Reason given: ${note}`, 'It is on your My day under "Decided for you" and on the ledger.'];
  for (const id of ids) {
    const to = (await supabaseAdmin().auth.admin.getUserById(id)).data?.user?.email; if (!to) continue;
    await sendMail({ to, subject: `VIA Merch: Q-${seq} ${verb} on your behalf at ${tenant.name}`, text: body.join('\n\n') + `\n\n${link}`, html: brandedHtml({ title: `Q-${seq} ${verb} on your behalf`, paragraphs: body, cta: { label: 'Open My day', url: link } }) }).catch(() => null);
  }
}
