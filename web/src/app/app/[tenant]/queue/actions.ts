'use server';
import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { requireTenant, viewerOf } from '@/lib/tenant';
import { seesDraft } from '@/lib/draft-scope';
import { decideDraft, saveDraftText } from '@/lib/drafts';
import { getTranslations } from 'next-intl/server';
import { supabaseServer, supabaseAdmin } from '@/lib/supabase/server';
import { ccAllowed, teamMail } from '@/lib/cc-suggest';
import { seesTeam, tenantSettings } from '@/lib/private-members';
import { validEmail, regreet } from '@/lib/contact-route';
import type { GoogleAsk } from '@/lib/connectors/outbound';

// A person approves (optionally after editing) or rejects a draft. Both are signed ledger rows.
export async function approveDraft(form: FormData) { return decide(form, 'approved'); }
export async function rejectDraft(form: FormData) { return decide(form, 'rejected'); }

// Keep a correction without deciding: the draft stays in the queue with the new text.
export async function saveDraft(form: FormData) {
  const slug = String(form.get('tenant')), id = String(form.get('id'));
  const me = await requireTenant(slug);
  const r = await saveDraftText(me, id, String(form.get('body') || ''));
  revalidatePath(`/app/${slug}/queue`);
  redirect(`/app/${slug}/queue?${r.ok ? `saved=text` : `error=${encodeURIComponent(r.error || 'failed')}`}#q-${r.seq || ''}`);
}

async function decide(form: FormData, status: 'approved' | 'rejected') {
  const slug = String(form.get('tenant')), id = String(form.get('id')), body = String(form.get('body') || ''), note = String(form.get('note') || '').trim();
  const back = String(form.get('back') || '');
  const me = await requireTenant(slug);
  const r = await decideDraft(me, id, status, { body, note });
  revalidatePath(`/app/${slug}/queue`); revalidatePath(`/app/${slug}`);
  const dest = back.startsWith(`/app/${slug}`) ? back : `/app/${slug}/queue`;
  redirect(dest + (dest.includes('?') ? '&' : '?') + (r.ok ? 'saved=' + status : 'error=' + encodeURIComponent(r.error || 'failed')));
}


// Who a waiting email goes to (founder, 15 Dec 2026: one company, several people). New mail may go to any contact of
// the draft's party; a reply stays with the person who wrote, and anyone else at that company can be copied.
// Only contacts of the same party, before approval, by someone who may decide drafts; a ledger row.
export async function setRecipients(form: FormData) {
  const slug = String(form.get('tenant')), id = String(form.get('id'));
  const me = await requireTenant(slug);
  const back = (q: string) => redirect(`/app/${slug}/queue?${q}#q-${String(form.get('seq') || '')}`);
  if (['viewer', 'partner'].includes(me.membership.role)) back('error=' + encodeURIComponent((await getTranslations('queue.recipients'))('errRole')));
  const sb = await supabaseServer();
  const { data: d } = await sb.from('drafts').select('id, seq, party_id, order_id, style_id, stream, track, source_message_id, to_addr, contact_id, body, body_en, status, cc_why, assignee_user_id, orders(customer_id), styles(customer_id)').eq('tenant_id', me.tenant.id).eq('id', id).maybeSingle();
  const t = await getTranslations('queue.recipients');
  if (!d || !['queued', 'escalated'].includes(d.status as string) || !d.party_id) back('error=' + encodeURIComponent(t('errGone')));
  if (!seesDraft(d!, viewerOf(me))) back('error=' + encodeURIComponent((await getTranslations('queue.err'))('notYours')));
  const { data: cs } = await sb.from('contacts').select('id, name, email').eq('tenant_id', me.tenant.id).eq('party_id', d!.party_id as string);
  const byMail = new Map((cs || []).filter((c) => validEmail(c.email)).map((c) => [String(c.email).trim().toLowerCase(), c]));
  const toIn = String(form.get('to') || '').trim().toLowerCase();
  // a reply keeps its addressee; new mail takes the chosen contact
  const fresh = !d!.source_message_id;
  const toC = fresh && toIn ? byMail.get(toIn) : undefined;
  if (fresh && toIn && !toC) back('error=' + encodeURIComponent(t('errNotContact')));
  const to = fresh ? (toC ? toIn : (d!.to_addr as string | null)) : null;
  // copies: people at that company and colleagues in ours; with a private member list, only yourself among colleagues
  const cc = [...new Set(form.getAll('cc').map((x) => String(x).trim().toLowerCase()).filter(Boolean))];
  const allow = await ccAllowed(supabaseAdmin(), me.tenant.id, d!.party_id as string);
  const mine = seesTeam(me.membership.role, await tenantSettings(me.tenant.id), me.membership.id) ? null : new Set((await teamMail(supabaseAdmin(), me.tenant.id)).filter((m) => m.userId === me.user.id).map((m) => m.email));
  const prev = (d!.cc_why || {}) as Record<string, { why: string; name: string | null; team?: boolean }>;
  if (cc.some((x) => !allow.has(x) || (mine && allow.get(x)!.team && !mine.has(x) && !prev[x]))) back('error=' + encodeURIComponent(t('errNotContact')));
  const ccOk = cc.filter((x) => x !== to);
  const why = Object.fromEntries(ccOk.map((x) => [x, prev[x] || { why: 'person', name: allow.get(x)!.name, team: allow.get(x)!.team }]));
  const oldName = (cs || []).find((c) => c.id === d!.contact_id)?.name || null;
  const patch: Record<string, unknown> = { cc_addrs: ccOk, cc_why: why };
  if (toC) {
    patch.to_addr = toIn; patch.contact_id = toC.id;
    patch.body = regreet(d!.body as string, oldName, toC.name);
    if (d!.body_en) patch.body_en = regreet(d!.body_en as string, oldName, toC.name);
  }
  const { data: won } = await sb.from('drafts').update(patch).eq('tenant_id', me.tenant.id).eq('id', id).in('status', ['queued', 'escalated']).select('id');
  if (!won?.length) back('error=' + encodeURIComponent(t('errGone')));
  const { data: p } = await sb.from('parties').select('name').eq('id', d!.party_id as string).maybeSingle();
  await sb.rpc('ledger_append', { p_tenant: me.tenant.id, p_channel: 'Draft', p_actor: me.membership.display_name || me.user.email || 'member', p_actor_user: me.user.id, p_counterparty: p?.name || null, p_stream: d!.stream, p_order: d!.order_id || null, p_what: `Draft Q-${d!.seq}: ${toC ? `to ${toC.name || toIn}` : 'recipients'}${ccOk.length ? `, copy to ${ccOk.length}` : ', no copies'}`, p_gate: 'PERSON', p_gated: true, p_ref: { draft_id: id }, p_track: d!.track, p_style: d!.style_id || null });
  revalidatePath(`/app/${slug}/queue`); revalidatePath(`/app/${slug}`);
  back('saved=recipients');
}

// Google's MCP server asked the owner of a mailbox to allow an approved message (lib/connectors/outbound.ts).
// Only that owner answers, with one of the choices Google offered; the answer goes back to Google on the next
// pass with Google's own state. Not allowing it stops the message here. Each answer is a ledger row.
export async function answerGoogle(form: FormData) {
  const slug = String(form.get('tenant')), id = String(form.get('id')), choice = String(form.get('choice') || '');
  const me = await requireTenant(slug);
  const t = await getTranslations('queue.google');
  const back = (q: string): never => { revalidatePath(`/app/${slug}/queue`); redirect(`/app/${slug}/queue?${q}`); };
  const admin = supabaseAdmin();
  const { data: m } = await admin.from('messages').select('id, tenant_id, channel_id, stream, order_id, raw').eq('tenant_id', me.tenant.id).eq('id', id).eq('direction', 'out').is('sent_at', null).eq('raw->>google_wait', '1').maybeSingle();
  const raw = (m?.raw || {}) as { google?: GoogleAsk; reply?: { to?: string }; draft_id?: string };
  const { data: ch } = m?.channel_id ? await admin.from('channels').select('id, account, owner_user_id').eq('tenant_id', me.tenant.id).eq('id', m.channel_id).maybeSingle() : { data: null };
  const picked = raw.google?.choices.find((c) => c.id === choice);
  if (!m || !ch || ch.owner_user_id !== me.user.id || me.membership.id === 'admin' || !picked) return back('error=' + encodeURIComponent(t('errGone')));
  const allow = !/^DENY/.test(picked.id);
  const next = allow ? { ...raw, google: { ...raw.google!, answer: picked.id }, google_wait: undefined } : { ...raw, google: undefined, google_wait: undefined, send: 'failed', send_error: 'not allowed at Google\'s confirmation by the owner of the mailbox' };
  const { data: won } = await admin.from('messages').update({ raw: next }).eq('id', m.id).is('sent_at', null).eq('raw->>google_wait', '1').select('id');
  if (!won?.length) return back('error=' + encodeURIComponent(t('errGone')));
  await admin.rpc('ledger_append', { p_tenant: me.tenant.id, p_channel: 'Email', p_actor: me.membership.display_name || me.user.email || 'member', p_actor_user: me.user.id, p_counterparty: raw.reply?.to || null, p_stream: m.stream, p_order: m.order_id, p_what: allow ? `Allowed at Google's confirmation for ${ch.account}: ${picked.label}` : `Send stopped: not allowed at Google's confirmation for ${ch.account}`, p_gate: allow ? 'PERSON' : 'NOT SENT', p_gated: true, p_ref: { message_id: m.id, draft_id: raw.draft_id || null } });
  return back(`saved=${allow ? 'gallowed' : 'gdenied'}`);
}
