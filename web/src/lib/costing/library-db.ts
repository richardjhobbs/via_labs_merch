// The library's reads and its server-side writes (docs/costing.md, Stage C). Writes run under the service role
// after the calling action has checked the person's role; every query carries the company.
import { categoryKey, learnCm, libGroup, libKey, libraryPrices, type LibRow, type QRow } from './library';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Client = any;
const ROW = 'id, customer_id, linked_id, grp, key, aliases, item, unit, currency, price, price_at, price_party, quality, quality_source, quality_by_name, quality_at';

export type Point = { group: string; item: string; price: number; currency: string; unit?: string | null; party_id?: string | null; party_name?: string | null; source: 'material' | 'factory_quote' | 'manual'; style_id?: string | null; sheet_id?: string | null; note?: string | null };

/** Record prices on the library: on the brand's row when that brand has one for the material, else on the company
 *  row (made when there is none). The same price from the same party on the same style is not written twice. */
export async function feedLibrary(admin: Client, tenantId: string, customerId: string | null, points: Point[], by: string): Promise<number> {
  const clean = points.map((p) => ({ ...p, grp: libGroup(p.group), key: libKey(p.item), currency: (p.currency || '').toUpperCase() })).filter((p) => p.grp && p.key && p.price > 0 && /^[A-Z]{3}$/.test(p.currency));
  if (!clean.length) return 0;
  // every live row of the company, so a material priced under one of its other names lands on the same row
  const { data } = await admin.from('cost_library').select(ROW).eq('tenant_id', tenantId).is('archived_at', null).limit(5000);
  const rows = (data || []) as LibRow[], is = (r: LibRow, k: string) => r.key === k || (r.aliases || []).includes(k);
  let n = 0;
  for (const p of clean) {
    let row = (customerId ? rows.find((r) => r.customer_id === customerId && r.grp === p.grp && is(r, p.key)) : null) || rows.find((r) => !r.customer_id && r.grp === p.grp && is(r, p.key)) || null;
    if (!row) {
      const { data: made } = await admin.from('cost_library').insert({ tenant_id: tenantId, grp: p.grp, key: p.key, item: p.item.slice(0, 200), unit: p.unit || null, created_by_name: by }).select(ROW).single();
      if (!made) continue;
      row = made as LibRow; rows.push(row);
    }
    const { data: last } = await admin.from('cost_library_prices').select('price, currency, party_id, party_name, style_id').eq('tenant_id', tenantId).eq('library_id', row.id).order('created_at', { ascending: false }).limit(12);
    if (((last || []) as { price: number; currency: string; party_id: string | null; style_id: string | null }[]).some((l) => Number(l.price) === p.price && l.currency === p.currency && (l.party_id || null) === (p.party_id || null) && (l.style_id || null) === (p.style_id || null))) continue;
    const { error } = await admin.from('cost_library_prices').insert({ tenant_id: tenantId, library_id: row.id, price: p.price, currency: p.currency, unit: p.unit || row.unit || null, party_id: p.party_id || null, party_name: p.party_name || null, source: p.source, style_id: p.style_id || null, sheet_id: p.sheet_id || null, note: p.note ? p.note.slice(0, 300) : null, created_by_name: by });
    if (error) { console.error('[library] price not kept', error.message); continue; }
    const now = new Date().toISOString();
    await admin.from('cost_library').update({ price: p.price, currency: p.currency, unit: p.unit || row.unit || null, price_at: now, price_party: p.party_name || null, points: (last || []).length + 1 }).eq('id', row.id);
    Object.assign(row, { price: p.price, currency: p.currency, price_at: now, price_party: p.party_name || null });
    n++;
  }
  return n;
}

/** The library prices that apply to a style of this customer, by `${group}:${key}`. Read as the person. */
export async function pricesFor(sb: Client, tenantId: string, customerId: string | null) {
  let q = sb.from('cost_library').select(ROW).eq('tenant_id', tenantId).is('archived_at', null);
  q = customerId ? q.or(`customer_id.is.null,customer_id.eq.${customerId}`) : q.is('customer_id', null);
  const { data } = await q.limit(2000);
  return libraryPrices((data || []) as LibRow[], customerId);
}

/** Every live library row this person may read (their role and customer scope decide), with its quality decision. */
export async function libraryRows(sb: Client, tenantId: string): Promise<QRow[]> {
  const { data } = await sb.from('cost_library').select(ROW).eq('tenant_id', tenantId).is('archived_at', null).limit(5000);
  return (data || []) as QRow[];
}

export type CmRow = { id: string; party_id: string; category: string; currency: string; cm: number; low: number | null; high: number | null; samples: number; status: string; decided_by_name: string | null; decided_at: string | null; created_at: string; party: { id: string; name: string } | null };
export async function listCm(sb: Client, tenantId: string, opts: { category?: string | null; status?: string[] } = {}): Promise<CmRow[]> {
  let q = sb.from('cost_cm').select('id, party_id, category, currency, cm, low, high, samples, status, decided_by_name, decided_at, created_at, party:parties!cost_cm_party_id_fkey(id, name)').eq('tenant_id', tenantId).in('status', opts.status || ['proposed', 'accepted']);
  if (opts.category != null) q = q.eq('category', categoryKey(opts.category));
  const { data } = await q.order('category').order('created_at', { ascending: false });
  return ((data || []) as unknown as CmRow[]).map((r) => ({ ...r, cm: Number(r.cm), low: r.low != null ? Number(r.low) : null, high: r.high != null ? Number(r.high) : null }));
}

/** After a factory's quote is set beside ours: work out the CM that factory has quoted per category from every
 *  style on file and PROPOSE it (never accept it). The newest quote of each style counts once. */
export async function proposeCm(admin: Client, tenantId: string, partyId: string): Promise<number> {
  const { data: sheets } = await admin.from('cost_sheets').select('id, style_id, version, currency, style:styles!cost_sheets_style_id_fkey(category)').eq('tenant_id', tenantId).eq('kind', 'factory_quote').eq('party_id', partyId).neq('status', 'draft').order('version', { ascending: false });
  const newest = new Map<string, { id: string; currency: string; category: string }>();
  for (const s of (sheets || []) as unknown as { id: string; style_id: string; currency: string; style: { category: string | null } | null }[]) {
    const c = categoryKey(s.style?.category);
    if (c && !newest.has(s.style_id)) newest.set(s.style_id, { id: s.id, currency: s.currency, category: c });
  }
  if (newest.size < 2) return 0;
  const { data: lines } = await admin.from('cost_lines').select('sheet_id, amount').eq('tenant_id', tenantId).eq('grp', 'labour').in('sheet_id', [...newest.values()].map((x) => x.id));
  const cm = new Map<string, number>();
  for (const l of lines || []) if (l.amount != null) cm.set(l.sheet_id, (cm.get(l.sheet_id) || 0) + Number(l.amount));
  const groups = new Map<string, { category: string; currency: string; values: number[]; basis: string[] }>();
  for (const s of newest.values()) { const v = cm.get(s.id); if (!v) continue; const k = `${s.category}|${s.currency}`; const g = groups.get(k) || { category: s.category, currency: s.currency, values: [], basis: [] }; g.values.push(v); g.basis.push(s.id); groups.set(k, g); }
  const { data: have } = await admin.from('cost_cm').select('id, category, currency, cm, samples, status').eq('tenant_id', tenantId).eq('party_id', partyId).in('status', ['proposed', 'accepted', 'dismissed']).order('created_at', { ascending: false });
  const had = (have || []) as { id: string; category: string; currency: string; cm: number; samples: number; status: string }[];
  let n = 0;
  for (const g of groups.values()) {
    const L = learnCm(g.values);
    if (!L) continue;
    const mine = had.filter((h) => h.category === g.category && h.currency === g.currency);
    // nothing new to say when the accepted or the last dismissed figure already rests on the same quotes
    if (mine.some((h) => h.status !== 'proposed' && Number(h.cm) === L.cm && h.samples === L.samples)) continue;
    const open = mine.find((h) => h.status === 'proposed');
    const row = { cm: L.cm, low: L.low, high: L.high, samples: L.samples, basis: g.basis };
    const { error } = open ? await admin.from('cost_cm').update(row).eq('id', open.id) : await admin.from('cost_cm').insert({ tenant_id: tenantId, party_id: partyId, category: g.category, currency: g.currency, ...row });
    if (error) console.error('[cm] not proposed', error.message); else n++;
  }
  return n;
}
