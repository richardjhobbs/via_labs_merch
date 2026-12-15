// Export documents (founder, 14 Dec 2026; migration 0056): the invoice and packing list a merchandiser prepares
// at the end of production, and any other invoice they raise (a charged sample, a charge to a supplier). This
// file is the document itself: its shape, what the server accepts from the form, and the totals. Pure, so the
// editor in the browser, the server and the tests work out the same figures.

export const DOC_STREAM = 'Invoices and shipping documents';
export const DOC_FEATURE = 'export_docs';
export const DOC_KINDS = ['export', 'sample', 'other'] as const;
export type DocKind = (typeof DOC_KINDS)[number];
export type DocStatus = 'draft' | 'submitted' | 'approved' | 'void';

export type DocLine = { po: string; style: string; description: string; colour: string; composition: string; hs: string; origin: string; sizes: Record<string, number>; qty: number; unit: string; price: number };
// One run of cartons packed the same way: numbers from..to, pieces per carton by size, weights in kg per carton, size in cm.
export type Carton = { from: number; to: number; style: string; colour: string; sizes: Record<string, number>; pcs: number; nw: number | null; gw: number | null; l: number | null; w: number | null; h: number | null };
export type Charge = { label: string; amount: number };
export type DocData = {
  title: string; packing_title: string;
  seller: { name: string; address: string; tax_id: string };
  buyer: { name: string; address: string; tax_id: string };
  consignee: string; notify: string;
  po: string; ref: string; lc_no: string; payment_terms: string; incoterm: string; incoterm_place: string;
  origin: string; vessel: string; bl_no: string; container: string; pol: string; pod: string; destination: string; etd: string; eta: string; marks: string;
  sizes: string[];
  lines: DocLine[]; cartons: Carton[]; charges: Charge[];
  extra: { label: string; value: string }[];
  declaration: string; bank: string; notes: string; signatory: string;
  // an additional language (lib/tradedocs/second.ts): its code, and the translation kept with the document
  second_lang: string; second: { lang: string; map: Record<string, string> } | null;
};
export type Totals = { qty: number; goods: number; charges: number; total: number; cartons: number; packed: number; nw: number; gw: number; cbm: number };

export const emptyDoc = (): DocData => ({
  title: 'COMMERCIAL INVOICE', packing_title: 'PACKING LIST', seller: { name: '', address: '', tax_id: '' }, buyer: { name: '', address: '', tax_id: '' }, consignee: '', notify: '',
  po: '', ref: '', lc_no: '', payment_terms: '', incoterm: '', incoterm_place: '', origin: '', vessel: '', bl_no: '', container: '', pol: '', pod: '', destination: '', etd: '', eta: '', marks: '',
  sizes: [], lines: [], cartons: [], charges: [], extra: [], declaration: '', bank: '', notes: '', signatory: '', second_lang: '', second: null,
});
export const emptyLine = (): DocLine => ({ po: '', style: '', description: '', colour: '', composition: '', hs: '', origin: '', sizes: {}, qty: 0, unit: 'PCS', price: 0 });
export const emptyCarton = (from = 1): Carton => ({ from, to: from, style: '', colour: '', sizes: {}, pcs: 0, nw: null, gw: null, l: null, w: null, h: null });

// Money is rounded half up, to the currency's own places (0 for yen or dong, 3 for dinar, else 2). A line is
// a quantity (whole pieces, or metres and kilos to three places) times a price of up to four places, worked out in whole numbers so the amount is exactly what a buyer
// or an accounting system gets when it multiplies the printed figures.
const DP0 = ['JPY', 'KRW', 'VND', 'IDR', 'CLP', 'ISK', 'HUF', 'TWD', 'PYG', 'UGX', 'XAF', 'XOF', 'XPF', 'RWF', 'KMF', 'GNF', 'DJF', 'VUV'], DP3 = ['KWD', 'BHD', 'OMR', 'JOD', 'TND', 'LYD', 'IQD'];
export const dpOf = (currency: string | null | undefined) => { const c = (currency || '').toUpperCase(); return DP0.includes(c) ? 0 : DP3.includes(c) ? 3 : 2; };
export const rd = (n: number, dp = 2) => { const f = 10 ** dp, v = Number((n * f).toPrecision(15)); return (Math.sign(v) * Math.round(Math.abs(v))) / f; };
export const r2 = (n: number) => rd(n, 2);
export const r3 = (n: number) => rd(n, 3);
export const sumSizes = (s: Record<string, number>) => Object.values(s || {}).reduce((a, b) => a + (Number(b) || 0), 0);
export const cartonCount = (c: Carton) => (c.to >= c.from && c.from > 0 ? c.to - c.from + 1 : 0);
export function lineAmount(l: Pick<DocLine, 'qty' | 'price'>, dp = 2): number {
  const q = Math.round((l.qty || 0) * 1000), p4 = Math.round((l.price || 0) * 10000);
  if (!(q > 0) || !(p4 > 0)) return 0;
  const div = BigInt(10 ** (7 - dp));
  return Number((BigInt(q) * BigInt(p4) + div / BigInt(2)) / div) / 10 ** dp;
}
// one unit for the whole invoice, or none: pieces and days are not added together
export const oneUnit = (d: DocData) => { const u = [...new Set(d.lines.filter((l) => l.qty).map((l) => (l.unit || 'PCS').trim().toUpperCase()))]; return u.length === 1 ? u[0] : u.length ? null : 'PCS'; };

export function totalsOf(d: DocData, dp = 2): Totals {
  const qty = r3(d.lines.reduce((a, l) => a + (l.qty || 0), 0));
  const goods = rd(d.lines.reduce((a, l) => a + lineAmount(l, dp), 0), dp);
  const charges = rd(d.charges.reduce((a, c) => a + rd(c.amount || 0, dp), 0), dp);
  let cartons = 0, packed = 0, nw = 0, gw = 0, cbm = 0;
  for (const c of d.cartons) {
    const n = cartonCount(c);
    cartons += n; packed += n * (c.pcs || 0); nw += n * (c.nw || 0); gw += n * (c.gw || 0);
    if (c.l && c.w && c.h) cbm += (n * c.l * c.w * c.h) / 1_000_000;
  }
  return { qty, goods, charges, total: rd(goods + charges, dp), cartons, packed, nw: r2(nw), gw: r2(gw), cbm: r3(cbm) };
}

// What the server accepts from the editor: plain text within limits, whole pieces, money to four places, and
// only the sizes the document names. Anything else is dropped, never guessed.
const txt = (v: unknown, max = 200) => (typeof v === 'string' ? v.replace(/\r/g, '').trim().slice(0, max) : '');
const num = (v: unknown, max = 1e9) => { const n = Number(typeof v === 'string' ? v.replace(/[, ]/g, '') : v); return Number.isFinite(n) ? Math.max(-max, Math.min(max, n)) : 0; };
const pos = (v: unknown, max = 1e9) => Math.max(0, num(v, max));
const whole = (v: unknown, max = 1e8) => Math.round(pos(v, max));
const orNull = (v: unknown, max: number) => (v === null || v === undefined || v === '' ? null : Math.round(pos(v, max) * 1000) / 1000);
const bySize = (v: unknown, sizes: string[]) => { const src = (v && typeof v === 'object' ? v : {}) as Record<string, unknown>; const out: Record<string, number> = {}; for (const s of sizes) { const n = whole(src[s]); if (n) out[s] = n; } return out; };
const arr = (v: unknown, max: number) => (Array.isArray(v) ? v.slice(0, max) : []);
const obj = (v: unknown) => (v && typeof v === 'object' ? v : {}) as Record<string, unknown>;

// the languages of lib/tradedocs/second.ts (kept here so this file stays free of imports)
const SECOND = ['zh', 'ja', 'vi', 'bn', 'hi', 'ta', 'tr', 'de', 'fr', 'es', 'it', 'pt'];
const secondOf = (v: unknown): DocData['second'] => { const o = obj(v), m = obj(o.map); if (!SECOND.includes(String(o.lang))) return null; const map: Record<string, string> = {}; for (const [k, x] of Object.entries(m).slice(0, 800)) if (typeof x === 'string' && k.length <= 1300) map[k] = x.slice(0, 2600); return { lang: String(o.lang), map }; };
export function cleanDoc(raw: unknown): DocData {
  const r = obj(raw), s = obj(r.seller), b = obj(r.buyer);
  const sizes = [...new Set(arr(r.sizes, 30).map((x) => txt(x, 20)).filter(Boolean))];
  return {
    title: txt(r.title, 80) || 'COMMERCIAL INVOICE', packing_title: txt(r.packing_title, 80) || 'PACKING LIST',
    seller: { name: txt(s.name), address: txt(s.address, 600), tax_id: txt(s.tax_id, 80) },
    buyer: { name: txt(b.name), address: txt(b.address, 600), tax_id: txt(b.tax_id, 80) },
    consignee: txt(r.consignee, 600), notify: txt(r.notify, 600),
    po: txt(r.po, 80), ref: txt(r.ref, 80), lc_no: txt(r.lc_no, 80), payment_terms: txt(r.payment_terms, 200), incoterm: txt(r.incoterm, 12).toUpperCase(), incoterm_place: txt(r.incoterm_place, 80),
    origin: txt(r.origin, 80), vessel: txt(r.vessel, 120), bl_no: txt(r.bl_no, 80), container: txt(r.container, 120), pol: txt(r.pol, 80), pod: txt(r.pod, 80), destination: txt(r.destination, 80),
    etd: /^\d{4}-\d{2}-\d{2}$/.test(txt(r.etd)) ? txt(r.etd) : '', eta: /^\d{4}-\d{2}-\d{2}$/.test(txt(r.eta)) ? txt(r.eta) : '', marks: txt(r.marks, 600),
    sizes,
    lines: arr(r.lines, 200).map((x) => { const l = obj(x); const sz = bySize(l.sizes, sizes); const q = sumSizes(sz) || r3(pos(l.qty, 1e8)); return { po: txt(l.po, 80), style: txt(l.style, 80), description: txt(l.description, 300), colour: txt(l.colour, 80), composition: txt(l.composition, 200), hs: txt(l.hs, 20), origin: txt(l.origin, 80), sizes: sz, qty: q, unit: txt(l.unit, 12) || 'PCS', price: Math.round(pos(l.price, 1e7) * 10000) / 10000 }; }).filter((l) => l.description || l.qty || l.style || l.colour),
    cartons: arr(r.cartons, 400).map((x) => { const c = obj(x); const sz = bySize(c.sizes, sizes); const from = whole(c.from, 1e6), to = Math.max(from, whole(c.to, 1e6)); return { from, to, style: txt(c.style, 80), colour: txt(c.colour, 80), sizes: sz, pcs: sumSizes(sz) || whole(c.pcs, 1e5), nw: orNull(c.nw, 1e4), gw: orNull(c.gw, 1e4), l: orNull(c.l, 1e3), w: orNull(c.w, 1e3), h: orNull(c.h, 1e3) }; }).filter((c) => c.from > 0),
    charges: arr(r.charges, 12).map((x) => { const c = obj(x); return { label: txt(c.label, 80), amount: r3(num(c.amount, 1e9)) }; }).filter((c) => c.amount).map((c) => ({ ...c, label: c.label || 'Other charge' })),
    extra: arr(r.extra, 12).map((x) => { const e = obj(x); return { label: txt(e.label, 60), value: txt(e.value, 200) }; }).filter((e) => e.label && e.value),
    declaration: txt(r.declaration, 1200), bank: txt(r.bank, 1200), notes: txt(r.notes, 1200), signatory: txt(r.signatory, 120),
    second_lang: SECOND.includes(String(r.second_lang)) ? String(r.second_lang) : '', second: secondOf(r.second),
  };
}

// "USD 12,450.50" in words, as a bank or customs form asks for it. English only: these documents are in English.
const ONES = ['', 'ONE', 'TWO', 'THREE', 'FOUR', 'FIVE', 'SIX', 'SEVEN', 'EIGHT', 'NINE', 'TEN', 'ELEVEN', 'TWELVE', 'THIRTEEN', 'FOURTEEN', 'FIFTEEN', 'SIXTEEN', 'SEVENTEEN', 'EIGHTEEN', 'NINETEEN'];
const TENS = ['', '', 'TWENTY', 'THIRTY', 'FORTY', 'FIFTY', 'SIXTY', 'SEVENTY', 'EIGHTY', 'NINETY'];
const under1000 = (n: number): string => [n >= 100 ? `${ONES[Math.floor(n / 100)]} HUNDRED` : '', n % 100 >= 20 ? `${TENS[Math.floor((n % 100) / 10)]}${n % 10 ? `-${ONES[n % 10]}` : ''}` : ONES[n % 100]].filter(Boolean).join(' AND ');
export function amountWords(amount: number, currency: string): string {
  if (!(amount >= 0) || amount >= 1e12) return '';
  const dp = dpOf(currency), f = 10 ** dp, minor = Math.round(rd(amount, dp) * f), units = Math.floor(minor / f), c = minor % f;
  const parts: string[] = [];
  const groups: [number, string][] = [[1e9, 'BILLION'], [1e6, 'MILLION'], [1e3, 'THOUSAND'], [1, '']];
  let left = units;
  for (const [size, name] of groups) { const g = Math.floor(left / size); left %= size; if (g) parts.push(`${!name && g < 100 && parts.length ? 'AND ' : ''}${under1000(g)}${name ? ` ${name}` : ''}`); }
  const tail = !c ? '' : dp === 2 ? ` AND CENTS ${under1000(c)}` : ` AND ${c}/${f}`;
  return `SAY ${currency.toUpperCase()} ${parts.join(' ') || 'ZERO'}${tail} ONLY`;
}

export const money = (n: number, dp = 2) => n.toLocaleString('en-US', { minimumFractionDigits: dp, maximumFractionDigits: dp });
// an amount in its currency's places, and a unit price as typed: never fewer places than the currency, up to four
export const cash = (n: number, currency: string | null | undefined) => money(n, dpOf(currency));
export const priceText = (n: number, currency?: string | null) => n.toLocaleString('en-US', { minimumFractionDigits: dpOf(currency), maximumFractionDigits: 4 });
