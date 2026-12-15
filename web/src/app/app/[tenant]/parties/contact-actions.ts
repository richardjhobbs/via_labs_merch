'use server';
import { ALL_STREAMS } from '@/lib/tracks';
// The people at a customer or supplier. A party holds any number of contacts; one is the main contact. Mail is let in
// from every contact's address, so an address may belong to one party only, and every change goes on the ledger.
import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { getTranslations } from 'next-intl/server';
import { z } from 'zod';
import { supabaseServer, supabaseAdmin } from '@/lib/supabase/server';
import { requireTenant } from '@/lib/tenant';

const WRITERS = ['owner', 'manager', 'merchandiser', 'qc', 'compliance', 'logistics'];
const Contact = z.object({
  name: z.string().trim().max(80).optional(), role: z.string().trim().max(60).optional(),
  email: z.string().trim().toLowerCase().max(120).optional().refine((v) => !v || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)),
  phone: z.string().trim().max(30).optional(), lang: z.string().trim().max(5).optional(),
  track_default: z.enum(['', 'production', 'development']).optional(),
});
// the subjects this person handles: new mail on one of them goes to them (lib/contact-route.ts)
const streamsOf = (form: FormData) => [...new Set(form.getAll('streams').map(String))].filter((x) => ALL_STREAMS.includes(x));
const fields = (form: FormData) => Contact.safeParse(Object.fromEntries(Object.keys(Contact.shape).map((k) => [k, (form.get(k) as string | null) ?? undefined])));

async function start(form: FormData) {
  const slug = String(form.get('tenant')), partyId = String(form.get('party_id'));
  const me = await requireTenant(slug);
  const back = `/app/${slug}/parties/${partyId}`;
  const t = await getTranslations('parties.contacts');
  if (!WRITERS.includes(me.membership.role) && me.membership.id !== 'admin') redirect(`${back}?error=${encodeURIComponent(t('errRole'))}#contacts`);
  const sb = await supabaseServer();
  const { data: party } = await sb.from('parties').select('id, name').eq('id', partyId).eq('tenant_id', me.tenant.id).maybeSingle();
  if (!party) redirect(`/app/${slug}/parties`);
  const fail = (msg: string): never => redirect(`${back}?error=${encodeURIComponent(msg)}#contacts`);
  const log = (what: string, ref: Record<string, unknown>) => sb.rpc('ledger_append', { p_tenant: me.tenant.id, p_channel: 'Console', p_actor: me.membership.display_name || me.user.email, p_actor_user: me.user.id, p_counterparty: party.name, p_stream: 'Setup', p_order: null, p_what: what, p_gate: 'Logged', p_gated: false, p_ref: ref });
  return { slug, partyId, party, back, t, sb, fail, log, me };
}

// An address that already belongs to a contact of another customer or supplier would send that party's mail here.
async function emailFree(sb: Awaited<ReturnType<typeof supabaseServer>>, tenantId: string, partyId: string, email: string | null, except?: string) {
  if (!email) return null;
  const { data } = await sb.from('contacts').select('id, party_id, parties(name)').eq('tenant_id', tenantId).ilike('email', email);
  const other = (data || []).find((c) => c.id !== except);
  return other ? { same: other.party_id === partyId, name: (other.parties as unknown as { name: string } | null)?.name || '' } : null;
}

export async function addContact(form: FormData) {
  const c = await start(form);
  const p = fields(form);
  if (!p.success) c.fail(c.t('errCheck'));
  const d = p.data!, name = d.name || d.email || d.phone || '';
  if (!name) c.fail(c.t('errEmpty'));
  const clash = await emailFree(c.sb, c.me.tenant.id, c.partyId, d.email || null);
  if (clash) c.fail(clash.same ? c.t('errSame') : c.t('errOther', { party: clash.name }));
  const { count } = await c.sb.from('contacts').select('id', { count: 'exact', head: true }).eq('tenant_id', c.me.tenant.id).eq('party_id', c.partyId);
  const { error } = await c.sb.from('contacts').insert({ tenant_id: c.me.tenant.id, party_id: c.partyId, name, role: d.role || null, email: d.email || null, phone: d.phone || null, lang: d.lang || null, track_default: d.track_default || null, streams: streamsOf(form), is_primary: !count });
  if (error) c.fail(c.t('errFailed'));
  await c.log(`Added contact ${name} at ${c.party.name}`, { contact: name });
  revalidatePath(c.back);
  redirect(`${c.back}?saved=contact#contacts`);
}

export async function updateContact(form: FormData) {
  const c = await start(form), id = String(form.get('id'));
  const p = fields(form);
  if (!p.success) c.fail(c.t('errCheck'));
  const d = p.data!, name = d.name || d.email || d.phone || '';
  if (!name) c.fail(c.t('errEmpty'));
  const { data: old } = await c.sb.from('contacts').select('id, name, role, email, phone, lang, track_default, streams').eq('id', id).eq('party_id', c.partyId).eq('tenant_id', c.me.tenant.id).maybeSingle();
  if (!old) c.fail(c.t('errGone'));
  const clash = await emailFree(c.sb, c.me.tenant.id, c.partyId, d.email || null, id);
  if (clash) c.fail(clash.same ? c.t('errSame') : c.t('errOther', { party: clash.name }));
  const next = { name, role: d.role || null, email: d.email || null, phone: d.phone || null, lang: d.lang || null, track_default: d.track_default || null, streams: streamsOf(form) };
  const same = (a: unknown, b: unknown) => Array.isArray(a) || Array.isArray(b) ? JSON.stringify([...((a as string[]) || [])].sort()) === JSON.stringify([...((b as string[]) || [])].sort()) : (a ?? null) === b;
  const changed = Object.entries(next).filter(([k, v]) => !same((old as Record<string, unknown>)[k], v)).map(([k]) => k === 'streams' ? 'subjects' : k);
  if (changed.length) {
    const { error } = await c.sb.from('contacts').update(next).eq('id', id).eq('tenant_id', c.me.tenant.id);
    if (error) c.fail(c.t('errFailed'));
    await c.log(`Edited contact ${name} at ${c.party.name}: ${changed.join(', ').replace(/_/g, ' ')}`, { contact: name, changed });
  }
  revalidatePath(c.back);
  redirect(`${c.back}?saved=contact#contacts`);
}

export async function makePrimary(form: FormData) {
  const c = await start(form), id = String(form.get('id'));
  const { data: row } = await c.sb.from('contacts').select('id, name').eq('id', id).eq('party_id', c.partyId).eq('tenant_id', c.me.tenant.id).maybeSingle();
  if (!row) c.fail(c.t('errGone'));
  await c.sb.from('contacts').update({ is_primary: false }).eq('party_id', c.partyId).eq('tenant_id', c.me.tenant.id).neq('id', id);
  await c.sb.from('contacts').update({ is_primary: true }).eq('id', id).eq('tenant_id', c.me.tenant.id);
  await c.log(`${row!.name} is now the main contact at ${c.party.name}`, { contact: row!.name });
  revalidatePath(c.back);
  redirect(`${c.back}?saved=contact#contacts`);
}

// Removing a contact keeps the conversations: messages and drafts stay with the customer or supplier, without the
// person. Mail from the address is no longer let in, and a waiting draft to it will not send.
export async function removeContact(form: FormData) {
  const c = await start(form), id = String(form.get('id'));
  const { data: row } = await c.sb.from('contacts').select('id, name, is_primary').eq('id', id).eq('party_id', c.partyId).eq('tenant_id', c.me.tenant.id).maybeSingle();
  if (!row) c.fail(c.t('errGone'));
  const admin = supabaseAdmin();
  await admin.from('messages').update({ contact_id: null }).eq('tenant_id', c.me.tenant.id).eq('contact_id', id);
  await admin.from('drafts').update({ contact_id: null }).eq('tenant_id', c.me.tenant.id).eq('contact_id', id);
  const { error } = await admin.from('contacts').delete().eq('id', id).eq('tenant_id', c.me.tenant.id);
  if (error) c.fail(c.t('errFailed'));
  if (row!.is_primary) {
    const { data: next } = await admin.from('contacts').select('id').eq('tenant_id', c.me.tenant.id).eq('party_id', c.partyId).order('created_at').limit(1).maybeSingle();
    if (next) await admin.from('contacts').update({ is_primary: true }).eq('id', next.id);
  }
  await c.log(`Removed contact ${row!.name} at ${c.party.name}`, { contact: row!.name });
  revalidatePath(c.back);
  redirect(`${c.back}?saved=contact#contacts`);
}
