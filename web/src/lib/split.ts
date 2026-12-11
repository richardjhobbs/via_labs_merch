// Colour and size split for a PO (founder, 11 Dec 2026): the merchandiser types the colours, the sizes, the
// size ratio and the pieces per colour, as a customer gives an order ("300 per colour, S M L XL 1:2:2:1"),
// and the table of pieces per colour and size is worked out here. Every cell can be changed by hand.

export type Split = { colours: string[]; sizes: string[]; ratio: number[]; grid: Record<string, Record<string, number>> };

const ALPHA = ['XXXS', 'XXS', 'XS', 'S', 'M', 'L', 'XL', 'XXL', 'XXXL', '4XL', '5XL'];
const norm = (s: string) => s.toUpperCase().replace(/^2XL$/, 'XXL').replace(/^3XL$/, 'XXXL').replace(/^2XS$/, 'XXS');

export const list = (s: string) => s.split(/[,;/\n]+/).map((x) => x.trim()).filter(Boolean).slice(0, 30);

// "S-XL" or "XS to XXL" becomes the letter sizes in between; a list stays a list; anything else gives nothing.
export function sizesFrom(text: string | null | undefined): string[] {
  const s = String(text || '').trim();
  if (!s) return [];
  const r = s.match(/^([0-9]?X*[SML]|X{0,3}L|\dXL)\s*(?:-|–|to)\s*([0-9]?X*[SML]|X{0,3}L|\dXL)$/i);
  if (r) {
    const a = ALPHA.indexOf(norm(r[1])), b = ALPHA.indexOf(norm(r[2]));
    if (a >= 0 && b > a) return ALPHA.slice(a, b + 1);
  }
  const L = list(s);
  return L.length > 1 ? L : [];
}

export function parseRatio(s: string): number[] {
  const parts = String(s || '').split(/[:\s,/-]+/).filter(Boolean);
  const n = parts.map(Number);
  return n.length && n.every((x) => Number.isFinite(x) && x >= 0) && n.some((x) => x > 0) ? n : [];
}

// Pieces of one colour across the sizes by the ratio, whole pieces only, adding up to exactly the quantity.
export function spread(qty: number, ratio: number[]): number[] {
  const sum = ratio.reduce((a, b) => a + b, 0);
  if (!(qty > 0) || !sum) return ratio.map(() => 0);
  const exact = ratio.map((r) => (qty * r) / sum), base = exact.map(Math.floor);
  let left = Math.round(qty) - base.reduce((a, b) => a + b, 0);
  const order = exact.map((x, i) => [x - Math.floor(x), i] as const).sort((a, b) => b[0] - a[0]);
  for (const [, i] of order) { if (left <= 0) break; base[i]++; left--; }
  return base;
}

export function fill(colours: string[], sizes: string[], ratio: number[], perColour: number): Split['grid'] {
  const q = ratio.length === sizes.length ? spread(perColour, ratio) : sizes.map(() => 0);
  return Object.fromEntries(colours.map((c) => [c, Object.fromEntries(sizes.map((s, i) => [s, q[i]]))]));
}

export const totalOf = (g: Split['grid']) => Object.values(g).reduce((a, row) => a + Object.values(row).reduce((x, y) => x + y, 0), 0);

export function sizeTotals(sizes: string[], g: Split['grid']) {
  return Object.fromEntries(sizes.map((s) => [s, Object.values(g).reduce((a, row) => a + (row[s] || 0), 0)]));
}

// What the server accepts from the form: plain names, whole non-negative numbers, only the named colours and sizes.
export function cleanSplit(raw: unknown): Split | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const names = (v: unknown) => (Array.isArray(v) ? [...new Set(v.map((x) => String(x).trim().slice(0, 40)).filter(Boolean))].slice(0, 30) : []);
  const colours = names(r.colours), sizes = names(r.sizes);
  if (!colours.length || !sizes.length) return null;
  const src = (r.grid && typeof r.grid === 'object' ? r.grid : {}) as Record<string, Record<string, unknown>>;
  const grid = Object.fromEntries(colours.map((c) => [c, Object.fromEntries(sizes.map((s) => { const n = Math.round(Number(src[c]?.[s])); return [s, Number.isFinite(n) && n > 0 ? Math.min(n, 10_000_000) : 0]; }))]));
  if (!totalOf(grid)) return null;
  const ratio = Array.isArray(r.ratio) ? r.ratio.map(Number).filter((x) => Number.isFinite(x) && x >= 0).slice(0, 30) : [];
  return { colours, sizes, ratio: ratio.length === sizes.length ? ratio : [], grid };
}

// The table stored on an order by the handover (orders.meta.breakdown), or null.
export function splitOf(meta: unknown): { sizes: string[]; grid: Split['grid']; ratio: string | null } | null {
  const b = (meta as { breakdown?: { by_colour?: Split['grid']; sizes?: string[]; ratio?: string | null } } | null)?.breakdown;
  if (!b?.by_colour || !Array.isArray(b.sizes) || !b.sizes.length) return null;
  return { sizes: b.sizes, grid: b.by_colour, ratio: b.ratio || null };
}
