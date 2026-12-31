'use server';
import { shortName } from '@/lib/party-name';
import { redirect } from 'next/navigation';
import { getTranslations } from 'next-intl/server';
import { revalidatePath } from 'next/cache';
import * as XLSX from 'xlsx';
import { COLS, H, colours, num, price, toIso } from '@/lib/import-parse';
import { countryCode } from '@/lib/countries';
import { findParty } from '@/lib/documents';
import { supabaseServer, supabaseAdmin } from '@/lib/supabase/server';
import { pickedFile } from '@/lib/connectors/drive';
import { requireTenant, scopeOf } from '@/lib/tenant';
import { LABELS, MILESTONES, type MilestoneKey } from '@/lib/core/path';
import { draftPath, redraftPath, type FactoryProposal } from '@/lib/path-draft';
import type { PathMeta } from '@/lib/core/provisional-path';
import { queueBrief } from '@/lib/agents/order-agent';

// A person reports a revised or actual date. The forecast downstream is recomputed
// on read, and the change is a signed ledger row.
export async function setMilestone(form: FormData) {
  const slug = String(form.get('tenant')), orderId = String(form.get('order_id')), key = String(form.get('key')) as MilestoneKey, field = String(form.get('field')), date = String(form.get('date') || '');
  const { tenant, membership, user } = await requireTenant(slug);
  const sb = await supabaseServer();
  const { data: o } = await sb.from('orders').select('po, customer_id').eq('id', orderId).eq('tenant_id', tenant.id).maybeSingle();
  const scope = scopeOf(membership);
  // viewers report nothing, and a person kept to some customers reports only on theirs
  if (membership.role === 'viewer' || (o && scope && !scope.includes(o.customer_id as string))) redirect(`/app/${slug}/orders`);
  if (!o || !MILESTONES.includes(key) || !/^\d{4}-\d{2}-\d{2}$/.test(date)) redirect(`/app/${slug}/orders`);
  // a plan date can be changed only while the agent's path is provisional, as part of the merchandiser's review
  const { data: om } = await sb.from('orders').select('meta').eq('id', orderId).maybeSingle();
  const provisional = (om?.meta as { path?: PathMeta } | null)?.path?.status === 'provisional';
  if (field === 'plan' && !provisional) redirect(`/app/${slug}/orders/${orderId}`);
  const patch = field === 'actual' ? { actual_date: date } : field === 'plan' ? { plan_date: date } : { expected_date: date, actual_date: null };
  const { data: done, error } = await sb.from('milestones').update({ ...patch, updated_by: user.id }).eq('order_id', orderId).eq('key', key).select('id');
  if (error) redirect(`/app/${slug}/orders/${orderId}?error=${encodeURIComponent(error.message)}`);
  // nothing changed (no such milestone, or not this person's to change): no ledger row for a change that did not happen
  if (!done?.length) redirect(`/app/${slug}/orders/${orderId}`);
  await sb.rpc('ledger_append', { p_tenant: tenant.id, p_channel: 'Console', p_actor: membership.display_name || user.email, p_actor_user: user.id, p_counterparty: null, p_stream: 'Production status', p_order: orderId, p_what: `${LABELS[key]} ${field} date set to ${date}`, p_gate: 'Logged', p_gated: false, p_ref: { key, field, date } });
  await queueBrief(supabaseAdmin(), tenant.id, orderId, 'milestone');
  revalidatePath(`/app/${slug}/orders`);
  redirect(`/app/${slug}/orders/${orderId}?saved=1`);
}

// The merchandiser has reviewed the agent's provisional critical path: it becomes the plan. Owners, managers and
// merchandisers only; a ledger row records who confirmed it.
export async function confirmPath(form: FormData) {
  const slug = String(form.get('tenant')), orderId = String(form.get('order_id'));
  const { tenant, membership, user } = await requireTenant(slug);
  const back = `/app/${slug}/orders/${orderId}`;
  if (!['owner', 'manager', 'merchandiser'].includes(membership.role) || membership.id === 'admin') redirect(back);
  const sb = await supabaseServer();
  const { data: o } = await sb.from('orders').select('po, meta').eq('id', orderId).eq('tenant_id', tenant.id).maybeSingle();
  const meta = (o?.meta as Record<string, unknown> & { path?: PathMeta }) || {};
  if (!o || meta.path?.status !== 'provisional') redirect(back);
  const who = membership.display_name || user.email || 'member';
  await sb.from('orders').update({ meta: { ...meta, path: { ...meta.path, status: 'confirmed', confirmed_by: who, confirmed_at: new Date().toISOString() } } }).eq('id', orderId).eq('tenant_id', tenant.id);
  await sb.rpc('ledger_append', { p_tenant: tenant.id, p_channel: 'Console', p_actor: who, p_actor_user: user.id, p_counterparty: null, p_stream: 'Production status', p_order: orderId, p_what: `Critical path for PO ${o.po} reviewed and confirmed (drafted by ${meta.path.by})`, p_gate: 'PERSON', p_gated: true, p_ref: { path: 'confirmed' } });
  await queueBrief(supabaseAdmin(), tenant.id, orderId, 'path confirmed');
  revalidatePath(back);
  redirect(`${back}?saved=1`);
}

// A person places a PO that has no factory with one (usually the agent's proposal, or another factory on file).
// A provisional critical path is redrawn with that factory's closures; the ledger says whether it was the proposal.
export async function placeWithFactory(form: FormData) {
  const slug = String(form.get('tenant')), orderId = String(form.get('order_id')), partyId = String(form.get('factory_id') || '');
  const { tenant, membership, user } = await requireTenant(slug);
  const back = `/app/${slug}/orders/${orderId}`;
  if (!['owner', 'manager', 'merchandiser'].includes(membership.role) || membership.id === 'admin' || !partyId) redirect(back);
  const sb = await supabaseServer();
  const [{ data: o }, { data: f }] = await Promise.all([
    sb.from('orders').select('po, factory_id, meta').eq('id', orderId).eq('tenant_id', tenant.id).maybeSingle(),
    sb.from('parties').select('id, name').eq('id', partyId).eq('tenant_id', tenant.id).eq('kind', 'factory').is('archived_at', null).maybeSingle(),
  ]);
  if (!o || !f || o.factory_id) redirect(back);
  const who = membership.display_name || user.email || 'member';
  const meta = (o.meta as Record<string, unknown> & { factory_proposal?: FactoryProposal }) || {};
  const prop = meta.factory_proposal;
  const placed = { party_id: f.id, name: f.name, by: who, at: new Date().toISOString() };
  const { error } = await sb.from('orders').update({ factory_id: f.id, meta: { ...meta, ...(prop ? { factory_proposal: { ...prop, placed } } : {}) } }).eq('id', orderId).eq('tenant_id', tenant.id).is('factory_id', null);
  if (error) redirect(`${back}?error=${encodeURIComponent(error.message)}`);
  const p = await redraftPath(sb, { tenantId: tenant.id, orderId, factoryId: f.id });
  const how = !prop ? 'chosen by hand' : prop.party_id === f.id ? `as proposed by ${prop.by}` : prop.name ? `instead of ${prop.by}'s proposal (${prop.name})` : 'chosen by hand';
  await sb.rpc('ledger_append', { p_tenant: tenant.id, p_channel: 'Console', p_actor: who, p_actor_user: user.id, p_counterparty: f.name, p_stream: 'Production status', p_order: orderId, p_what: `PO ${o.po} placed with ${f.name}, ${how}${p ? '. Provisional critical path redrawn with the factory\'s closures' : ''}`, p_gate: 'PERSON', p_gated: true, p_ref: { factory: f.id } });
  await queueBrief(supabaseAdmin(), tenant.id, orderId, 'factory placed');
  revalidatePath(back); revalidatePath(`/app/${slug}/orders`);
  redirect(`${back}?saved=1`);
}

// Import orders from a spreadsheet. Expected headers (case-insensitive):
// PO, Customer, Factory, Style, Description, Qty, FOB, ETD (date), and optionally
// Mill, Fibre, Category, Composition, Currency, Incoterm, POL, POD, Destination (country code), In-store, Season.


export type ImportState = { ok: boolean; message: string; tone?: 'ok' | 'warn' | 'crit'; existing?: string[] };
export async function importOrders(_prev: ImportState, form: FormData): Promise<ImportState> {
  const slug = String(form.get('tenant'));
  const { tenant, membership, user } = await requireTenant(slug);
  const t = await getTranslations('orders');
  if (membership.role === 'viewer') return { ok: false, message: t('importViewer') };
  // a Google Sheet chosen in Drive is exported as .xlsx and imported exactly like an upload
  let file = form.get('file') as File | null;
  const driveId = String(form.get('drive_file_id') || '');
  if ((!file || !file.size) && driveId) {
    const r = await pickedFile(supabaseAdmin(), tenant.id, user.id, driveId);
    if ('error' in r) return { ok: false, message: (await getTranslations('drive'))(r.error) };
    file = r.file;
  }
  if (!file || !file.size) return { ok: false, message: t('importNoFile') };
  if (file.size > 4_000_000) return { ok: false, message: t('importTooBig') };
  // a CSV is read as text, so decimal commas and day-first dates are interpreted by the rules above, not guessed
  const isCsv = /\.csv$/i.test(file.name) || file.type === 'text/csv';
  const wb = XLSX.read(Buffer.from(await file.arrayBuffer()), { type: 'buffer', cellDates: false, raw: isCsv });
  const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(wb.Sheets[wb.SheetNames[0]], { defval: '' });
  if (!rows.length) return { ok: false, message: `${t('importEmpty')} ${t('importUnchanged')}` };
  // when the PO or ETD column is not there at all, say so and show the columns the file has
  const heads = Object.keys(rows[0]).map((h) => h.replace(/^\ufeff/, '').trim()).filter(Boolean);
  const missing = [!rows.some((r) => H(r, ...COLS.po)) && 'PO', !rows.some((r) => H(r, ...COLS.etd)) && 'ETD'].filter(Boolean) as string[];
  if (missing.length) return { ok: false, message: `${t('importMissingCols', { missing: missing.join(', '), found: heads.slice(0, 20).join(', ') || '—' })} ${t('importUnchanged')}` };
  const sb = await supabaseServer();
  const { data: existing } = await sb.from('parties').select('id, name, kind, country').eq('tenant_id', tenant.id);
  // a company on file under its full name ("Dong Nam Garment Joint Stock Company") is the one the order book calls
  // "Dong Nam Garment JSC": the same name without its legal form is the same company, never a second row
  const list = [...(existing || [])];
  const party = async (name: unknown, kind: string, country?: unknown) => {
    const n = String(name || '').trim(); if (!n) return null;
    const exact = list.find((p) => p.name.trim().toLowerCase() === n.toLowerCase()); if (exact) return exact;
    const same = findParty(list, n); if (same) return list.find((p) => p.id === same)!;
    const { data } = await sb.from('parties').insert({ tenant_id: tenant.id, kind, name: n, short: shortName(n), country: countryCode(country), meta: { source: 'import' } }).select('id, name, kind, country').single();
    if (data) list.push(data); return data;
  };
  let created = 0, skipped = 0; const problems: string[] = []; const dups: string[] = [];
  for (const [i, r] of rows.entries()) {
    const po = String(H(r, ...COLS.po) || '').trim();
    const etd = toIso(H(r, ...COLS.etd));
    if (!po || !etd) { problems.push(t('rowNeeds', { row: i + 2 })); skipped++; continue; }
    const customer = await party(H(r, ...COLS.customer), 'brand', H(r, 'Customer country'));
    const factory = await party(H(r, ...COLS.factory), 'factory', H(r, 'Factory country', 'Country'));
    const mill = await party(H(r, 'Mill', 'Fabric mill'), 'mill'); const fibre = await party(H(r, 'Fibre', 'Fiber', 'Yarn'), 'fibre');
    // "Destination" is the country the goods go to when it names one ("United Kingdom", "GB"), else a port
    const destRaw = H(r, 'Destination', 'Destination country', 'Ship to country', 'Country of destination');
    const destCode = countryCode(destRaw);
    const destination = destCode || (customer as { country?: string | null } | null)?.country?.toUpperCase() || null;
    const p = price(r);
    const qty = num(H(r, ...COLS.qty)), fob = num(p.value);
    const { data: o, error } = await sb.from('orders').insert({ tenant_id: tenant.id, po, destination, customer_id: customer?.id || null, factory_id: factory?.id || null, mill_id: mill?.id || null, fibre_id: fibre?.id || null, owner_user_id: user.id, style: String(H(r, ...COLS.style) || '') || null, description: String(H(r, ...COLS.description) || '') || null, category: String(H(r, 'Category') || '') || null, composition: String(H(r, 'Composition', 'Fabric') || '') || null, qty, fob, currency: String(H(r, 'Currency') || p.currency || 'USD').toUpperCase().slice(0, 3), colours: colours(H(r, 'Colour', 'Colours', 'Color', 'Colors', 'Colourway', 'Colorway')), incoterm: String(H(r, 'Incoterm') || 'FOB'), pol: String(H(r, 'POL', 'Port of loading') || '') || null, pod: String(H(r, 'POD', 'Port of discharge', 'Discharge port') || (destCode ? '' : destRaw) || '') || null, instore_date: toIso(H(r, 'In-store', 'Instore', 'In store')), season: String(H(r, 'Season') || '') || null, source: 'import' }).select('id').single();
    if (error || !o) { const dup = !!error?.message.includes('duplicate'); if (dup) dups.push(po); problems.push(dup ? t('rowDup', { row: i + 2, po }) : `${i + 2} (${po}): ${error?.message}`); skipped++; continue; }
    // dates the file gives are kept as stated; the agent drafts the rest from the ETD and the factory's closures
    const stated = Object.fromEntries(MILESTONES.map((k) => [k, toIso(H(r, LABELS[k], k))]).filter(([, v]) => v)) as Partial<Record<MilestoneKey, string>>;
    await draftPath(sb, { tenantId: tenant.id, orderId: o.id, po, etd, factoryId: factory?.id || null, stated, source: file.name });
    created++;
  }
  await sb.rpc('ledger_append', { p_tenant: tenant.id, p_channel: 'Console', p_actor: membership.display_name || user.email, p_actor_user: user.id, p_counterparty: null, p_stream: 'Setup', p_order: null, p_what: `Imported ${created} POs from ${file.name}${driveId ? ' (Google Drive)' : ''}${skipped ? ` (${skipped} skipped)` : ''}`, p_gate: 'Logged', p_gated: false, p_ref: { file: file.name, created, skipped } });
  revalidatePath(`/app/${slug}/orders`);
  const why = skipped ? ` ${t('importSkipped', { n: skipped, why: problems.slice(0, 5).join('; ') })}` : '';
  // every skipped row is a PO already here (a file uploaded twice): nothing is wrong, so say so calmly and link to them
  if (!created && skipped && dups.length === skipped) return { ok: false, tone: 'warn', existing: dups.slice(0, 10), message: t('importAllExist', { n: dups.length }) };
  return { ok: created > 0, tone: created ? (skipped ? 'warn' : 'ok') : 'crit', existing: dups.slice(0, 10), message: created ? `${t('importDone', { n: created })}${why}` : `${t('importNone')}${why} ${t('importUnchanged')}` };
}

// Where the goods go (ISO country code): market compliance rules follow it.
export async function setDestination(form: FormData) {
  const slug = String(form.get('tenant')), id = String(form.get('order_id'));
  const { tenant, membership, user } = await requireTenant(slug);
  const back = `/app/${slug}/orders/${id}`;
  const code = String(form.get('destination') || '').trim().toUpperCase();
  if (membership.role === 'viewer' || (code && !/^[A-Z]{2}$/.test(code))) redirect(`${back}?error=${encodeURIComponent('Use a two-letter country code, e.g. DE or US.')}`);
  const sb = await supabaseServer();
  const { error } = await sb.from('orders').update({ destination: code || null }).eq('id', id).eq('tenant_id', tenant.id);
  if (error) redirect(`${back}?error=${encodeURIComponent(error.message)}`);
  await sb.rpc('ledger_append', { p_tenant: tenant.id, p_channel: 'Console', p_actor: membership.display_name || user.email, p_actor_user: user.id, p_counterparty: null, p_stream: 'Setup', p_order: id, p_what: `Destination set to ${code || 'none'}`, p_gate: 'Logged', p_gated: false, p_ref: {} });
  revalidatePath(back);
  redirect(`${back}?saved=1`);
}
