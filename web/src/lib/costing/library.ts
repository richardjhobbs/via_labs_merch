// What a company learns from its own costings (docs/costing.md, Stage C). Plain code, no model: a library row is a
// material the company has priced, its history is the prices people entered or factories quoted, and a learned CM
// is the median of the CM in the quotes a factory has given for one category. Nothing here crosses a company, and
// a brand's row is read only for that brand's styles.
export const LIB_GROUPS = ['fabric', 'trim', 'packing', 'other'] as const;
export type LibGroup = (typeof LIB_GROUPS)[number];
const r4 = (n: number) => Math.round(n * 10000) / 10000;

/** How a material is recognised again: its name without case, punctuation or spacing differences. */
export const libKey = (item: string) => item.toLowerCase().normalize('NFKC').replace(/[^\p{L}\p{N}%]+/gu, ' ').trim().slice(0, 120);
export const categoryKey = (c: string | null | undefined) => (c || '').toLowerCase().replace(/\s+/g, ' ').trim().slice(0, 60);
export const libGroup = (g: string): LibGroup | null => (g === 'fabric' || g === 'trim' || g === 'packing' ? g : g === 'other' ? 'other' : null);

export type LibRow = { id: string; customer_id: string | null; linked_id: string | null; grp: string; key: string; item: string; unit: string | null; currency: string | null; price: number | null; price_at: string | null; price_party: string | null };
export type LibPrice = { price: number; currency: string; unit: string | null; party: string | null; at: string | null; brand: boolean };
/** The price to start from for each material key: the brand's own row first, a brand row with no price of its own
 *  reads the company row it is linked to, else the company row. */
export function libraryPrices(rows: LibRow[], customerId: string | null): Map<string, LibPrice> {
  const byId = new Map(rows.map((r) => [r.id, r])), out = new Map<string, LibPrice>();
  const price = (r: LibRow | undefined, brand: boolean): LibPrice | null => (r && r.price != null && r.currency ? { price: Number(r.price), currency: r.currency, unit: r.unit, party: r.price_party, at: r.price_at, brand } : null);
  for (const r of rows.filter((x) => !x.customer_id)) { const p = price(r, false); if (p) out.set(`${r.grp}:${r.key}`, p); }
  if (customerId) for (const r of rows.filter((x) => x.customer_id === customerId)) {
    const p = price(r, true) || price(r.linked_id ? byId.get(r.linked_id) : undefined, true);
    if (p) out.set(`${r.grp}:${r.key}`, p);
  }
  return out;
}

export const CM_MIN = 2; // a CM is proposed once this many styles carry a quote from the factory in the category
/** The CM a factory has quoted for a category: the median over the styles on file, with the range. */
export function learnCm(values: number[]): { cm: number; low: number; high: number; samples: number } | null {
  const v = values.filter((x) => Number.isFinite(x) && x > 0).sort((a, b) => a - b);
  if (v.length < CM_MIN) return null;
  const mid = v.length >> 1, cm = v.length % 2 ? v[mid] : (v[mid - 1] + v[mid]) / 2;
  return { cm: r4(cm), low: v[0], high: v[v.length - 1], samples: v.length };
}

/** How the newest price of a row sits against the ones before it. */
export function trend(prices: { price: number; currency: string }[]): { last: number; prev: number | null; change_pct: number | null; low: number; high: number } | null {
  if (!prices.length) return null;
  const cur = prices[0].currency, same = prices.filter((p) => p.currency === cur).map((p) => Number(p.price));
  const prev = same.length > 1 ? same[1] : null;
  return { last: same[0], prev, change_pct: prev ? Math.round((same[0] - prev) / prev * 1000) / 10 : null, low: Math.min(...same), high: Math.max(...same) };
}
