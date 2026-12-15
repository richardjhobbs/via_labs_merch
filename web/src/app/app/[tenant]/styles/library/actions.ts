'use server';
// The materials library (docs/costing.md, Stage C): rows and prices a person adds or corrects by hand. Owners,
// managers and merchandisers. A row is read first with the person's own client, so their customer scope decides
// whether they may touch a brand's row; the write then runs under the service role. Ledger rows carry no price.
import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { getTranslations } from 'next-intl/server';
import { requireTenant, scopeOf } from '@/lib/tenant';
import { supabaseServer, supabaseAdmin } from '@/lib/supabase/server';
import { num } from '@/lib/records';
import { COSTING_ROLES } from '@/lib/costing/load';
import { LIB_GROUPS, libKey } from '@/lib/costing/library';

const clean = (v: FormDataEntryValue | null, max = 200) => String(v || '').trim().slice(0, max) || null;
const uuid = (v: FormDataEntryValue | null) => (/^[0-9a-f-]{36}$/i.test(String(v || '')) ? String(v) : null);
const cur = (v: FormDataEntryValue | null) => { const c = String(v || '').trim().toUpperCase(); return /^[A-Z]{3}$/.test(c) ? c : null; };

async function guard(form: FormData) {
  const slug = String(form.get('tenant')), base = `/app/${slug}/styles/library`;
  const me = await requireTenant(slug), t = await getTranslations('costing');
  if (!COSTING_ROLES.includes(me.membership.role) || me.membership.id === 'admin') redirect(`/app/${slug}/styles?${new URLSearchParams({ error: t('noAccess') })}`);
  const sb = await supabaseServer(), T = me.tenant.id, who = me.membership.display_name || me.user.email || 'member';
  const go = (path: string, q: Record<string, string>): never => redirect(`${path}?${new URLSearchParams(q)}`);
  const log = (what: string, ref: Record<string, unknown>, party: string | null = null) => sb.rpc('ledger_append', { p_tenant: T, p_channel: 'Console', p_actor: who, p_actor_user: me.user.id, p_counterparty: party, p_stream: 'Costing and quotes', p_order: null, p_what: what, p_gate: 'PERSON', p_gated: true, p_ref: ref, p_track: 'development', p_style: null });
  // the row as this person may read it (role and customer scope by row level security)
  const row = async (id: string | null) => { const { data } = id ? await sb.from('cost_library').select('id, item, grp, unit, customer_id, points, customer:parties!cost_library_customer_id_fkey(name)').eq('tenant_id', T).eq('id', id).maybeSingle() : { data: null }; return data as { id: string; item: string; grp: string; unit: string | null; customer_id: string | null; points: number; customer: { name: string } | null } | null; };
  const partyOf = async (id: string | null) => { const { data } = id ? await sb.from('parties').select('id, name').eq('tenant_id', T).eq('id', id).is('archived_at', null).maybeSingle() : { data: null }; return data as { id: string; name: string } | null; };
  return { slug, base, me, t, sb, admin: supabaseAdmin(), T, who, go, log, row, partyOf };
}
type G = Awaited<ReturnType<typeof guard>>;
async function recordPrice(g: G, r: { id: string; unit: string | null; points: number }, form: FormData) {
  const price = num(String(form.get('price') ?? '')), currency = cur(form.get('currency'));
  if (price == null || price <= 0 || !currency) return false;
  const party = await g.partyOf(uuid(form.get('from'))), name = party?.name || clean(form.get('from_name'), 120), unit = clean(form.get('unit'), 12) || r.unit;
  const { error } = await g.admin.from('cost_library_prices').insert({ tenant_id: g.T, library_id: r.id, price, currency, unit, party_id: party?.id || null, party_name: name, source: 'manual', note: clean(form.get('price_note'), 300), created_by_name: g.who });
  if (error) return false;
  await g.admin.from('cost_library').update({ price, currency, unit, price_at: new Date().toISOString(), price_party: name, points: r.points + 1 }).eq('id', r.id);
  return true;
}

export async function addEntry(form: FormData) {
  const g = await guard(form);
  const grp = String(form.get('grp')), item = clean(form.get('item'), 200), key = item ? libKey(item) : '';
  if (!(LIB_GROUPS as readonly string[]).includes(grp) || !item || !key) g.go(g.base, { error: g.t('lib.needItem') });
  const customer = await g.partyOf(uuid(form.get('customer'))), scope = scopeOf(g.me.membership);
  if (customer && scope && !scope.includes(customer.id)) g.go(g.base, { error: g.t('noAccess') });
  const { data: made, error } = await g.admin.from('cost_library').insert({ tenant_id: g.T, customer_id: customer?.id || null, grp, key, item, unit: clean(form.get('unit'), 12), description: clean(form.get('description'), 400), note: clean(form.get('note'), 400), created_by_name: g.who }).select('id, unit, points').single();
  if (error || !made) return g.go(g.base, { error: error?.code === '23505' ? g.t('lib.exists') : error?.message || 'failed' });
  const priced = await recordPrice(g, made, form);
  await g.log(`materials library: ${item} added${customer ? ` to the ${customer.name} library` : ''}${priced ? ' with a price' : ''}`, { cost_library_id: made.id }, customer?.name || null);
  revalidatePath(g.base);
  redirect(`${g.base}/${made.id}?added=1`);
}

export async function saveEntry(form: FormData) {
  const g = await guard(form), r = await g.row(uuid(form.get('id')));
  if (!r) return g.go(g.base, { error: 'not found' });
  const { error } = await g.admin.from('cost_library').update({ unit: clean(form.get('unit'), 12), description: clean(form.get('description'), 400), note: clean(form.get('note'), 400) }).eq('id', r.id);
  if (error) g.go(`${g.base}/${r.id}`, { error: error.message });
  revalidatePath(`${g.base}/${r.id}`);
  g.go(`${g.base}/${r.id}`, { saved: '1' });
}

export async function addPrice(form: FormData) {
  const g = await guard(form), r = await g.row(uuid(form.get('id')));
  if (!r) return g.go(g.base, { error: 'not found' });
  if (!(await recordPrice(g, r, form))) g.go(`${g.base}/${r.id}`, { error: g.t('lib.needPrice') });
  await g.log(`materials library: price recorded for ${r.item}`, { cost_library_id: r.id }, r.customer?.name || null);
  revalidatePath(`${g.base}/${r.id}`);
  g.go(`${g.base}/${r.id}`, { priced: '1' });
}

/** A brand's material linked to the company's: it reads the company's history; nothing is copied either way. */
export async function linkEntry(form: FormData) {
  const g = await guard(form), r = await g.row(uuid(form.get('id')));
  if (!r || !r.customer_id) return g.go(g.base, { error: 'not found' });
  const to = await g.row(uuid(form.get('linked')));
  if (to && (to.customer_id || to.grp !== r.grp)) g.go(`${g.base}/${r.id}`, { error: 'not found' });
  const { error } = await g.admin.from('cost_library').update({ linked_id: to?.id || null }).eq('id', r.id);
  if (error) g.go(`${g.base}/${r.id}`, { error: error.message });
  await g.log(`materials library: ${r.item} (${r.customer?.name || 'brand'}) ${to ? `linked to the company's ${to.item}` : 'unlinked from the company library'}`, { cost_library_id: r.id }, r.customer?.name || null);
  revalidatePath(`${g.base}/${r.id}`);
  g.go(`${g.base}/${r.id}`, { saved: '1' });
}

export async function archiveEntry(form: FormData) {
  const g = await guard(form), r = await g.row(uuid(form.get('id')));
  if (!r) return g.go(g.base, { error: 'not found' });
  const restore = form.get('restore') === '1';
  const { error } = await g.admin.from('cost_library').update({ archived_at: restore ? null : new Date().toISOString() }).eq('id', r.id);
  if (error) g.go(`${g.base}/${r.id}`, { error: error.message });
  await g.log(`materials library: ${r.item} ${restore ? 'restored' : 'archived'}`, { cost_library_id: r.id }, r.customer?.name || null);
  revalidatePath(g.base);
  g.go(restore ? `${g.base}/${r.id}` : g.base, { saved: '1' });
}
