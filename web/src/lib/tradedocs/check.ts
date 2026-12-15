// The cross-check of an export document, in plain code (no model): the document against itself (pieces, cartons,
// arithmetic), against the PO (quantity by colour and size, price, currency, terms, ports), against the style
// file (style code) and against the confirmed quote. A `stop` must be put right before the document can be sent
// for approval; a `check` is a difference a person has to look at and may accept. It states only what it can
// point to: no tolerance is assumed, so every difference from the PO is shown with its figures.
import { cartonCount, sumSizes, type DocData, type DocKind, type Totals } from './types';

export type Check = { level: 'stop' | 'check'; code: string; p: Record<string, string | number> };
export type OrderFacts = { po: string; style: string | null; qty: number | null; fob: number | null; currency: string | null; incoterm: string | null; pol: string | null; pod: string | null; sizes: string[]; grid: Record<string, Record<string, number>> | null; colours: string[] };
export type QuoteFacts = { price: number | null; currency: string | null; incoterm: string | null; version: number | null };
export type CheckInput = { kind: DocKind; direction: 'customer' | 'supplier'; number: string | null; issue_date: string | null; due_date: string | null; currency: string; data: DocData; totals: Totals; order: OrderFacts | null; quote: QuoteFacts | null; styleCode: string | null; sellerBank?: string | null; shippedBefore?: number };

const same = (a: string | null | undefined, b: string | null | undefined) => (a || '').trim().toLowerCase() === (b || '').trim().toLowerCase();
const pct = (a: number, b: number) => Math.round(((a - b) / b) * 1000) / 10;

export function runChecks(i: CheckInput): Check[] {
  const out: Check[] = [], d = i.data, t = i.totals;
  const stop = (code: string, p: Check['p'] = {}) => out.push({ level: 'stop', code, p });
  const check = (code: string, p: Check['p'] = {}) => out.push({ level: 'check', code, p });

  // ---- the document itself
  if (!i.number) stop('no_number');
  if (!i.issue_date) stop('no_date');
  if (!d.buyer.name) stop('no_buyer');
  if (!d.seller.name) stop('no_seller');
  // a debit note or a charge may be charges alone; goods need lines
  if ((!d.lines.length || !t.qty) && !(i.kind !== 'export' && d.charges.length)) stop('no_lines');
  if (t.total < 0) stop('negative_total', { total: t.total });
  if (i.issue_date && i.due_date && i.due_date < i.issue_date) stop('due_before_date', { due: i.due_date, date: i.issue_date });
  d.lines.forEach((l, n) => {
    if (l.qty && !l.price) check('no_price', { line: n + 1, what: l.colour || l.description || l.style });
    const s = sumSizes(l.sizes);
    if (s && s !== l.qty) stop('line_sizes', { line: n + 1, sizes: s, qty: l.qty });
  });
  if (d.cartons.length) {
    if (t.packed !== t.qty) stop('packed_differs', { packed: t.packed, qty: t.qty });
    const runs = d.cartons.map((c) => [c.from, c.to] as const).sort((a, b) => a[0] - b[0]);
    for (let k = 1; k < runs.length; k++) if (runs[k][0] <= runs[k - 1][1]) { stop('carton_overlap', { a: `${runs[k - 1][0]}-${runs[k - 1][1]}`, b: `${runs[k][0]}-${runs[k][1]}` }); break; }
    d.cartons.forEach((c) => {
      const s = sumSizes(c.sizes), name = `${c.from}-${c.to}`;
      if (s && s !== c.pcs) stop('carton_sizes', { cartons: name, sizes: s, pcs: c.pcs });
      if (c.nw != null && c.gw != null && c.gw < c.nw) check('gross_under_net', { cartons: name, nw: c.nw, gw: c.gw });
    });
    // pieces packed per colour and size against pieces invoiced
    // by style as well once every carton names its style, so two styles in one colour are not added together
    const byStyle = d.cartons.every((c) => c.style), lk = (st: string, col: string) => `${byStyle ? `${st.trim()} ` : ''}${col.trim()}`.trim().toLowerCase();
    const inv: Record<string, number> = {}, pk: Record<string, number> = {};
    for (const l of d.lines) for (const [s, n] of Object.entries(l.sizes)) inv[`${lk(l.style, l.colour)}|${s}`] = (inv[`${lk(l.style, l.colour)}|${s}`] || 0) + n;
    for (const c of d.cartons) for (const [s, n] of Object.entries(c.sizes)) pk[`${lk(c.style, c.colour)}|${s}`] = (pk[`${lk(c.style, c.colour)}|${s}`] || 0) + n * cartonCount(c);
    // with no colour named on one side there is only the size to compare
    if (d.lines.every((l) => !l.colour.trim()) !== d.cartons.every((c) => !c.colour.trim())) for (const m of [inv, pk]) for (const k of Object.keys(m)) { const s = k.slice(k.lastIndexOf('|')); const v = m[k]; delete m[k]; m[s] = (m[s] || 0) + v; }
    if (Object.keys(inv).length && Object.keys(pk).length) {
      const off = [...new Set([...Object.keys(inv), ...Object.keys(pk)])].filter((k) => (inv[k] || 0) !== (pk[k] || 0));
      if (off.length) stop('packed_split', { n: off.length, list: off.slice(0, 5).map((k) => { const [c, s] = k.split('|'); return `${c || '-'} ${s}: ${pk[k] || 0} / ${inv[k] || 0}`; }).join('; ') });
    }
    if (d.cartons.some((c) => c.nw == null || c.gw == null)) check('no_weights');
  } else if (i.kind === 'export') check('no_cartons');
  if (i.direction === 'customer' && !d.bank) check('no_bank');
  // payment instructions that are not the company's own saved text are the classic invoice fraud: always shown
  const flat = (x: string | null | undefined) => (x || '').replace(/\s+/g, ' ').trim();
  if (d.bank && i.sellerBank != null && flat(d.bank) !== flat(i.sellerBank)) check('bank_differs');
  if (!d.payment_terms) check('no_terms');
  if (i.kind === 'export' && !d.incoterm) check('no_incoterm');
  if (i.kind === 'export' && !d.origin) check('no_origin');
  if (i.kind === 'export' && d.lines.some((l) => l.qty && !l.hs)) check('no_hs');

  // ---- against the PO
  const o = i.order;
  if (o) {
    if (o.currency && !same(o.currency, i.currency)) check('currency_differs', { doc: i.currency, po: o.currency });
    if (o.incoterm && d.incoterm && !same(o.incoterm, d.incoterm)) check('incoterm_differs', { doc: d.incoterm, po: o.incoterm });
    if (o.pol && d.pol && !same(o.pol, d.pol)) check('pol_differs', { doc: d.pol, po: o.pol });
    if (o.pod && d.pod && !same(o.pod, d.pod)) check('pod_differs', { doc: d.pod, po: o.pod });
    if (o.fob != null) { const off = d.lines.filter((l) => l.qty && l.price && Math.abs(l.price - o.fob!) > 0.00005); if (off.length) check('price_differs', { n: off.length, doc: [...new Set(off.map((l) => l.price))].slice(0, 4).join(', '), po: o.fob }); }
    const before = i.shippedBefore || 0;
    if (o.qty && before && t.qty + before > o.qty) check('po_total_over', { doc: t.qty, before, po: o.qty });
    else if (o.qty && t.qty && t.qty !== o.qty && !before) check(t.qty > o.qty ? 'qty_over' : 'qty_short', { doc: t.qty, po: o.qty, pct: Math.abs(pct(t.qty, o.qty)) });
    if (o.style) { const other = [...new Set(d.lines.map((l) => l.style).filter((s) => s && !same(s, o.style)))]; if (other.length) check('style_differs', { doc: other.slice(0, 3).join(', '), po: o.style }); }
    if (o.grid) {
      const key = (s: string) => s.trim().toLowerCase(), grid: Record<string, Record<string, number>> = {};
      for (const [c, row] of Object.entries(o.grid)) grid[key(c)] = row;
      const notOn = [...new Set(d.lines.filter((l) => l.colour && !grid[key(l.colour)]).map((l) => l.colour))];
      if (notOn.length) check('colour_not_on_po', { list: notOn.slice(0, 5).join(', ') });
      const shipped: Record<string, Record<string, number>> = {};
      const loose = new Set<string>(), whole: Record<string, number> = {};
      for (const l of d.lines) { const c = key(l.colour); if (!grid[c]) continue; shipped[c] = shipped[c] || {}; whole[c] = (whole[c] || 0) + l.qty; if (l.qty && !Object.keys(l.sizes).length) loose.add(c); for (const [s, n] of Object.entries(l.sizes)) shipped[c][s] = (shipped[c][s] || 0) + n; }
      const diffs: string[] = [];
      // a colour invoiced without its sizes is held against the colour's total, not listed size by size
      for (const c of loose) { const b = Object.values(grid[c]).reduce((x, y) => x + y, 0); if (whole[c] !== b) diffs.push(`${c}: ${whole[c]} / ${b}`); delete shipped[c]; }
      for (const [c, row] of Object.entries(shipped)) for (const s of new Set([...Object.keys(row), ...Object.keys(grid[c])])) { const a = row[s] || 0, b = grid[c][s] || 0; if (a !== b) diffs.push(`${c} ${s}: ${a} / ${b}`); }
      if (diffs.length) check('split_differs', { n: diffs.length, list: diffs.slice(0, 6).join('; ') });
    }
  }
  // ---- against the style file and the confirmed quote
  if (!o && i.styleCode) { const other = [...new Set(d.lines.map((l) => l.style).filter((s) => s && !same(s, i.styleCode)))]; if (other.length) check('style_differs', { doc: other.slice(0, 3).join(', '), po: i.styleCode }); }
  const q = i.quote;
  if (q?.price != null && i.kind === 'export') {
    if (q.currency && !same(q.currency, i.currency)) check('quote_currency', { doc: i.currency, quote: q.currency });
    else { const off = d.lines.filter((l) => l.qty && l.price && Math.abs(l.price - q.price!) > 0.00005); if (off.length) check('quote_differs', { doc: [...new Set(off.map((l) => l.price))].slice(0, 4).join(', '), quote: q.price, version: q.version ?? '' }); }
  }
  return out;
}

export const blocked = (cs: Check[]) => cs.some((c) => c.level === 'stop');

// The same findings in English, for the approver's impact line and the ledger. The screen uses the message files.
const EN: Record<string, string> = {
  no_number: 'No invoice number.', no_date: 'No invoice date.', no_buyer: 'Nobody is named as the buyer.', no_seller: 'Nobody is named as the seller.', no_lines: 'There is nothing on the invoice. Add a line with a quantity.', negative_total: 'The total is below zero ({total}). A credit is not raised as an invoice.', bank_differs: 'The payment instructions on this invoice are not the ones saved under Formats. Check them outside this document before approving.',
  due_before_date: 'The due date {due} is before the invoice date {date}.', no_price: 'Line {line} ({what}) has no price.', line_sizes: 'Line {line}: the sizes add up to {sizes}, the quantity says {qty}.',
  packed_differs: 'The packing list holds {packed} pieces, the invoice {qty}.', carton_overlap: 'Carton numbers {a} and {b} overlap.', carton_sizes: 'Cartons {cartons}: the sizes add up to {sizes} per carton, the carton says {pcs}.',
  gross_under_net: 'Cartons {cartons}: gross weight {gw} is under net weight {nw}.', packed_split: 'Packed and invoiced pieces differ in {n} places (colour and size, packed / invoiced): {list}.',
  no_weights: 'Some cartons have no weight.', no_cartons: 'There is no packing list.', no_bank: 'No payment instructions on the invoice.', no_terms: 'No payment terms.', no_incoterm: 'No delivery term.', no_origin: 'No country of origin.', no_hs: 'A line has no HS code.',
  currency_differs: 'The invoice is in {doc}, the PO in {po}.', incoterm_differs: 'The invoice says {doc}, the PO {po}.', pol_differs: 'Port of loading {doc}, the PO says {po}.', pod_differs: 'Port of discharge {doc}, the PO says {po}.',
  price_differs: 'Price {doc} on {n} of the lines; the PO price is {po}.', qty_over: 'Shipping {doc} pieces against {po} on the PO: {pct}% over.', qty_short: 'Shipping {doc} pieces against {po} on the PO: {pct}% short.', po_total_over: 'This invoice has {doc} pieces and other invoices on this PO already have {before}: together more than the {po} ordered.',
  style_differs: 'Style {doc} on the invoice, {po} on file.', colour_not_on_po: 'Not on the PO: {list}.', split_differs: 'Pieces differ from the PO in {n} places (colour and size, shipping / ordered): {list}.',
  quote_currency: 'The invoice is in {doc}, the confirmed quote in {quote}.', quote_differs: 'Invoice price {doc}, the confirmed quote says {quote}.',
};
export const checkText = (c: Check) => (EN[c.code] || c.code).replace(/\{(\w+)\}/g, (_, k) => String(c.p[k] ?? ''));
export const CHECK_CODES = Object.keys(EN);
