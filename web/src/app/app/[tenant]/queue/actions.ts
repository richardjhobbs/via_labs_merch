'use server';
import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { requireTenant } from '@/lib/tenant';
import { decideDraft } from '@/lib/drafts';
import { getTranslations } from 'next-intl/server';
import { supabaseServer } from '@/lib/supabase/server';
import { validEmail, regreet } from '@/lib/contact-route';

// A person approves (optionally after editing) or rejects a draft. Both are signed ledger rows.
export async function approveDraft(form: FormData) { return decide(form, 'approved'); }
export async function rejectDraft(form: FormData) { return decide(form, 'rejected'); }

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
  const { data: d } = await sb.from('drafts').select('id, seq, party_id, order_id, style_id, stream, track, source_message_id, to_addr, contact_id, body, body_en, status').eq('tenant_id', me.tenant.id).eq('id', id).maybeSingle();
  const t = await getTranslations('queue.recipients');
  if (!d || !['queued', 'escalated'].includes(d.status as string) || !d.party_id) back('error=' + encodeURIComponent(t('errGone')));
  const { data: cs } = await sb.from('contacts').select('id, name, email').eq('tenant_id', me.tenant.id).eq('party_id', d!.party_id as string);
  const byMail = new Map((cs || []).filter((c) => validEmail(c.email)).map((c) => [String(c.email).trim().toLowerCase(), c]));
  const toIn = String(form.get('to') || '').trim().toLowerCase();
  // a reply keeps its addressee; new mail takes the chosen contact
  const fresh = !d!.source_message_id;
  const toC = fresh && toIn ? byMail.get(toIn) : undefined;
  if (fresh && toIn && !toC) back('error=' + encodeURIComponent(t('errNotContact')));
  const to = fresh ? (toC ? toIn : (d!.to_addr as string | null)) : null;
  const cc = [...new Set(form.getAll('cc').map((x) => String(x).trim().toLowerCase()).filter(Boolean))];
  if (cc.some((x) => !byMail.has(x))) back('error=' + encodeURIComponent(t('errNotContact')));
  const ccOk = cc.filter((x) => x !== to);
  const oldName = (cs || []).find((c) => c.id === d!.contact_id)?.name || null;
  const patch: Record<string, unknown> = { cc_addrs: ccOk };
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
