// How a customer wants its documents set out (merch.doc_formats.spec): the titles, which columns in which order
// under which headings, extra header lines, the declaration, which files travel and where the company books it.
// `invoiceView` and `packingView` turn a document and a format into one table model that the PDF, the Excel file
// and the screen all draw from, so the three never disagree. Pure.
import { amountWords, cartonCount, cash, dpOf, lineAmount, oneUnit, priceText, r2, r3, totalsOf, type DocData } from './types';

export const INVOICE_FIELDS = ['po', 'style', 'description', 'colour', 'composition', 'hs', 'origin', 'sizes', 'qty', 'unit', 'price', 'amount'] as const;
export const PACKING_FIELDS = ['cartons', 'count', 'po', 'style', 'colour', 'sizes', 'pcs', 'total_pcs', 'nw', 'gw', 'total_nw', 'total_gw', 'dims', 'cbm'] as const;
export const HEADINGS: Record<string, string> = {
  po: 'PO No.', style: 'Style No.', description: 'Description of goods', colour: 'Colour', composition: 'Composition', hs: 'HS Code', origin: 'Origin', sizes: 'Sizes', qty: 'Quantity', unit: 'Unit', price: 'Unit price', amount: 'Amount',
  cartons: 'Carton No.', count: 'Cartons', pcs: 'Pcs / carton', total_pcs: 'Total pcs', nw: 'N.W. / carton (kg)', gw: 'G.W. / carton (kg)', total_nw: 'Total N.W. (kg)', total_gw: 'Total G.W. (kg)', dims: 'Carton size (cm)', cbm: 'CBM',
};
export const OUTPUTS = ['pdf', 'xlsx', 'json'] as const;
export type Output = (typeof OUTPUTS)[number];
export const ACCOUNTING = ['none', 'xero', 'zoho', 'quickbooks'] as const;
export type Accounting = (typeof ACCOUNTING)[number];
export type Col = { field: string; heading: string };
export type Format = { invoice_title: string; packing_title: string; invoice_cols: Col[]; packing_cols: Col[]; header: { label: string; value: string }[]; declaration: string; outputs: Output[]; accounting: Accounting; account_code: string; tax_code: string };

const cols = (fields: readonly string[]) => fields.map((f) => ({ field: f, heading: HEADINGS[f] }));
export const defaultFormat = (): Format => ({
  invoice_title: 'COMMERCIAL INVOICE', packing_title: 'PACKING LIST',
  invoice_cols: cols(['po', 'style', 'description', 'colour', 'composition', 'hs', 'sizes', 'qty', 'unit', 'price', 'amount']),
  packing_cols: cols(['cartons', 'count', 'style', 'colour', 'sizes', 'pcs', 'total_pcs', 'total_nw', 'total_gw', 'dims', 'cbm']),
  header: [], declaration: '', outputs: ['pdf', 'xlsx'], accounting: 'none', account_code: '', tax_code: '',
});

const txt = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
function cleanCols(v: unknown, allowed: readonly string[], fallback: Col[]): Col[] {
  const seen = new Set<string>();
  const out = (Array.isArray(v) ? v : []).map((x) => ({ field: txt((x as Col)?.field, 20), heading: txt((x as Col)?.heading, 60) }))
    .filter((c) => allowed.includes(c.field) && !seen.has(c.field) && !!seen.add(c.field)).map((c) => ({ field: c.field, heading: c.heading || HEADINGS[c.field] }));
  return out.length ? out : fallback;
}
export function cleanFormat(raw: unknown): Format {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>, d = defaultFormat();
  const outs = (Array.isArray(r.outputs) ? r.outputs : []).filter((o): o is Output => (OUTPUTS as readonly string[]).includes(String(o)));
  return {
    invoice_title: txt(r.invoice_title, 80) || d.invoice_title, packing_title: txt(r.packing_title, 80) || d.packing_title,
    invoice_cols: cleanCols(r.invoice_cols, INVOICE_FIELDS, d.invoice_cols), packing_cols: cleanCols(r.packing_cols, PACKING_FIELDS, d.packing_cols),
    header: (Array.isArray(r.header) ? r.header : []).slice(0, 12).map((h) => ({ label: txt((h as { label?: string })?.label, 60), value: txt((h as { value?: string })?.value, 200) })).filter((h) => h.label),
    declaration: txt(r.declaration, 1200), outputs: outs.length ? [...new Set(outs)] : d.outputs,
    accounting: (ACCOUNTING as readonly string[]).includes(String(r.accounting)) ? (r.accounting as Accounting) : 'none', account_code: txt(r.account_code, 40), tax_code: txt(r.tax_code, 40),
  };
}

// ---- the table model
export type Table = { head: string[]; fields: string[]; right: boolean[]; weight: number[]; rows: string[][]; foot: string[] | null };
// the words the document prints around the figures, so a translated copy can carry its own
export type Ui = { no: string; unnumbered: string; date: string; onBehalf: string; signature: string };
export const UI_EN: Ui = { no: 'No.', unnumbered: '(not numbered)', date: 'Date', onBehalf: 'For and on behalf of', signature: 'Authorised signature' };
export type DocView = {
  title: string; number: string; date: string;
  parties: { label: string; text: string }[];
  facts: [string, string][];
  table: Table;
  sums: [string, string][];
  words: string;
  notes: { label: string; text: string }[];
  seller: string; signatory: string;
  ui: Ui; lang: string; notice: string;
};
export type DocMeta = { number: string | null; issue_date: string | null; due_date: string | null; currency: string; data: DocData };

const W: Record<string, number> = { po: 9, style: 9, description: 22, colour: 10, composition: 14, hs: 10, origin: 8, qty: 9, unit: 5, price: 8, amount: 10, cartons: 9, count: 6, pcs: 6, total_pcs: 7, nw: 7, gw: 7, total_nw: 8, total_gw: 8, dims: 11, cbm: 7 };
const RIGHT = new Set(['qty', 'price', 'amount', 'count', 'pcs', 'total_pcs', 'nw', 'gw', 'total_nw', 'total_gw', 'cbm']);
const q = (v: number) => v.toLocaleString('en-US', { maximumFractionDigits: 3 });
const n = (v: number | null | undefined, dp = 0) => (v == null ? '' : v.toLocaleString('en-US', { minimumFractionDigits: dp, maximumFractionDigits: dp }));
const day = (iso: string | null | undefined) => (iso && /^\d{4}-\d{2}-\d{2}/.test(iso) ? new Date(iso.slice(0, 10) + 'T00:00:00Z').toLocaleDateString('en-GB', { timeZone: 'UTC', day: '2-digit', month: 'short', year: 'numeric' }) : '');

function expand(colsIn: Col[], sizes: string[]) {
  const out: { field: string; heading: string; size?: string }[] = [];
  for (const c of colsIn) { if (c.field === 'sizes') { for (const s of sizes) out.push({ field: 'size', heading: s, size: s }); } else out.push(c); }
  return out;
}
const parties = (d: DocData) => [
  { label: 'Seller', text: [d.seller.name, d.seller.address, d.seller.tax_id && `Tax No. ${d.seller.tax_id}`].filter(Boolean).join('\n') },
  { label: 'Buyer', text: [d.buyer.name, d.buyer.address, d.buyer.tax_id && `Tax No. ${d.buyer.tax_id}`].filter(Boolean).join('\n') },
  ...(d.consignee ? [{ label: 'Consignee', text: d.consignee }] : []),
  ...(d.notify ? [{ label: 'Notify party', text: d.notify }] : []),
];
const shipment = (d: DocData): [string, string][] => ([
  ['PO No.', d.po], ['Reference', d.ref], ['L/C No.', d.lc_no],
  ['Delivery term', [d.incoterm, d.incoterm_place].filter(Boolean).join(' ')], ['Country of origin', d.origin],
  ['Vessel / flight', d.vessel], ['B/L or AWB No.', d.bl_no], ['Container / seal', d.container],
  ['Port of loading', d.pol], ['Port of discharge', d.pod], ['Final destination', d.destination], ['ETD', day(d.etd)], ['ETA', day(d.eta)],
] as [string, string][]).filter(([, v]) => v);

export function invoiceView(m: DocMeta, f: Format): DocView {
  const d = m.data, dp = dpOf(m.currency), t = totalsOf(d, dp), cs = expand(f.invoice_cols, d.sizes), $ = (v: number) => cash(v, m.currency);
  const cell = (c: (typeof cs)[number], l: DocData['lines'][number]) => c.field === 'size' ? (l.sizes[c.size!] ? n(l.sizes[c.size!]) : '') : c.field === 'qty' ? q(l.qty) : c.field === 'price' ? priceText(l.price, m.currency) : c.field === 'amount' ? $(lineAmount(l, dp)) : c.field === 'origin' ? l.origin || d.origin : String((l as unknown as Record<string, unknown>)[c.field] ?? '');
  const size = (s: string) => d.lines.reduce((a, l) => a + (l.sizes[s] || 0), 0), unit = oneUnit(d);
  const foot = cs.map((c, i) => c.field === 'qty' ? (unit ? q(t.qty) : '') : c.field === 'unit' ? unit || '' : c.field === 'amount' ? $(t.goods) : c.field === 'size' ? (size(c.size!) ? n(size(c.size!)) : '') : i === 0 ? 'TOTAL' : '');
  const packed: [string, string][] = d.cartons.length ? [['Total cartons', n(t.cartons)], ...(t.nw || t.gw ? [['Net / gross weight (kg)', `${n(t.nw, 2)} / ${n(t.gw, 2)}`] as [string, string]] : []), ...(t.cbm ? [['Volume (CBM)', n(t.cbm, 3)] as [string, string]] : [])] : [];
  return {
    // a title the person typed stays; one still at our default follows the format chosen now
    title: d.title && d.title !== 'COMMERCIAL INVOICE' ? d.title : f.invoice_title, number: m.number || '', date: day(m.issue_date), parties: parties(d),
    facts: [...shipment(d), ...packed, ...(d.payment_terms ? [['Payment terms', d.payment_terms] as [string, string]] : []), ...(m.due_date ? [['Due date', day(m.due_date)] as [string, string]] : []), ...d.extra.map((e) => [e.label, e.value] as [string, string])],
    table: { head: cs.map((c) => c.heading), fields: cs.map((c) => c.field), right: cs.map((c) => c.field === 'size' || RIGHT.has(c.field)), weight: cs.map((c) => (c.field === 'size' ? 5 : W[c.field] || 8)), rows: d.lines.map((l) => cs.map((c) => cell(c, l))), foot },
    sums: [...(d.charges.length ? [[`Goods (${m.currency})`, $(t.goods)] as [string, string]] : []), ...d.charges.map((c) => [c.label, $(c.amount)] as [string, string]), [`TOTAL ${m.currency}${d.incoterm ? ` ${d.incoterm}` : ''}`, $(t.total)]],
    words: amountWords(t.total, m.currency),
    notes: [...(d.marks ? [{ label: 'Shipping marks', text: d.marks }] : []), ...((d.declaration || f.declaration) ? [{ label: 'Declaration', text: d.declaration || f.declaration }] : []), ...(d.bank ? [{ label: 'Payment instructions', text: d.bank }] : []), ...(d.notes ? [{ label: 'Notes', text: d.notes }] : [])],
    seller: d.seller.name, signatory: d.signatory, ui: UI_EN, lang: 'en', notice: '',
  };
}

export function packingView(m: DocMeta, f: Format): DocView {
  const d = m.data, t = totalsOf(d, dpOf(m.currency)), cs = expand(f.packing_cols, d.sizes);
  const key = (x: string) => x.trim().toLowerCase(), poOf = (st: string) => [...new Set(d.lines.filter((l) => key(l.style) === key(st)).map((l) => l.po).filter(Boolean))].join(', ');
  const po = d.po || [...new Set(d.lines.map((l) => l.po).filter(Boolean))].join(', '), style = [...new Set(d.lines.map((l) => l.style).filter(Boolean))].join(', ');
  const cell = (c: (typeof cs)[number], k: DocData['cartons'][number]) => {
    const cnt = cartonCount(k);
    switch (c.field) {
      case 'size': return k.sizes[c.size!] ? n(k.sizes[c.size!]) : '';
      case 'cartons': return k.from === k.to ? String(k.from) : `${k.from} - ${k.to}`;
      case 'count': return n(cnt); case 'po': return (k.style && poOf(k.style)) || po; case 'style': return k.style || style; case 'colour': return k.colour;
      case 'pcs': return n(k.pcs); case 'total_pcs': return n(cnt * k.pcs);
      case 'nw': return n(k.nw, 2); case 'gw': return n(k.gw, 2);
      case 'total_nw': return k.nw == null ? '' : n(r2(cnt * k.nw), 2); case 'total_gw': return k.gw == null ? '' : n(r2(cnt * k.gw), 2);
      case 'dims': return k.l && k.w && k.h ? `${k.l} x ${k.w} x ${k.h}` : '';
      case 'cbm': return k.l && k.w && k.h ? n(r3((cnt * k.l * k.w * k.h) / 1_000_000), 3) : '';
      default: return '';
    }
  };
  const psize = (s: string) => d.cartons.reduce((a, k) => a + (k.sizes[s] || 0) * cartonCount(k), 0);
  const foot = cs.map((c, i) => c.field === 'count' ? n(t.cartons) : c.field === 'total_pcs' ? n(t.packed) : c.field === 'total_nw' ? n(t.nw, 2) : c.field === 'total_gw' ? n(t.gw, 2) : c.field === 'cbm' ? n(t.cbm, 3) : c.field === 'size' ? (psize(c.size!) ? n(psize(c.size!)) : '') : i === 0 ? 'TOTAL' : '');
  return {
    title: d.packing_title && d.packing_title !== 'PACKING LIST' ? d.packing_title : f.packing_title, number: m.number || '', date: day(m.issue_date), parties: parties(d),
    facts: [...shipment(d), ...d.extra.map((e) => [e.label, e.value] as [string, string])],
    table: { head: cs.map((c) => c.heading), fields: cs.map((c) => c.field), right: cs.map((c) => c.field === 'size' || RIGHT.has(c.field)), weight: cs.map((c) => (c.field === 'size' ? 5 : W[c.field] || 8)), rows: d.cartons.map((k) => cs.map((c) => cell(c, k))), foot },
    sums: [['Total cartons', n(t.cartons)], ['Total pieces', n(t.packed)], ['Total net weight (kg)', n(t.nw, 2)], ['Total gross weight (kg)', n(t.gw, 2)], ['Total volume (CBM)', n(t.cbm, 3)]],
    words: '',
    notes: d.marks ? [{ label: 'Shipping marks', text: d.marks }] : [],
    seller: d.seller.name, signatory: d.signatory, ui: UI_EN, lang: 'en', notice: '',
  };
}

export const safeName = (s: string) => s.replace(/[^A-Za-z0-9._-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60) || 'document';
