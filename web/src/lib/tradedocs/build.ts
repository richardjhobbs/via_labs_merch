// A new document's first filling, from what is already on file: the PO (pieces per colour and size, price,
// terms, ports), the style, the company's own details and the customer's format. Everything is a starting
// point a person checks; nothing here is a figure the factory reported. Pure.
import { emptyDoc, emptyLine, type DocData, type DocLine } from './types';
import type { Format } from './format';
import type { ReadFactory } from './read';

export type Seller = { name: string; address: string; tax_id: string; bank: string; signatory: string };
export type PartyFacts = { name: string; address: string | null; city: string | null; country: string | null };
export type OrderSeed = { po: string; style: string | null; description: string | null; composition: string | null; qty: number | null; sizes: Record<string, number>; colours: string[]; fob: number | null; incoterm: string | null; pol: string | null; pod: string | null; destination: string | null; grid: Record<string, Record<string, number>> | null; gridSizes: string[]; origin: string | null; etd: string | null; eta: string | null };

const addr = (p: PartyFacts | null) => (p ? [p.address, [p.city, p.country].filter(Boolean).join(', ')].filter(Boolean).join('\n') : '');

function base(seller: Seller, buyer: PartyFacts | null, f: Format, supplier: boolean): DocData {
  const d = emptyDoc();
  d.title = supplier ? 'INVOICE' : f.invoice_title; d.packing_title = f.packing_title;
  d.seller = { name: seller.name, address: seller.address, tax_id: seller.tax_id };
  d.buyer = { name: buyer?.name || '', address: addr(buyer), tax_id: '' };
  d.bank = seller.bank; d.signatory = seller.signatory; d.declaration = f.declaration;
  d.extra = f.header.filter((h) => h.value).map((h) => ({ label: h.label, value: h.value }));
  return d;
}

export function fromOrder(o: OrderSeed, seller: Seller, buyer: PartyFacts | null, f: Format): DocData {
  const d = base(seller, buyer, f, false);
  d.po = o.po; d.incoterm = (o.incoterm || '').toUpperCase(); d.incoterm_place = (/^(EXW|FCA|FAS|FOB)$/.test(d.incoterm) ? o.pol : /^(CFR|CIF|CPT|CIP|DAP|DPU|DDP)$/.test(d.incoterm) ? o.pod || o.destination : '') || ''; d.pol = o.pol || ''; d.pod = o.pod || ''; d.destination = o.destination || ''; d.origin = o.origin || ''; d.etd = o.etd || ''; d.eta = o.eta || '';
  const line = (colour: string, sizes: Record<string, number>, qty: number): DocLine => ({ ...emptyLine(), po: o.po, style: o.style || '', description: o.description || '', composition: o.composition || '', origin: o.origin || '', colour, sizes, qty, price: o.fob || 0 });
  if (o.grid && o.gridSizes.length) {
    d.sizes = o.gridSizes;
    d.lines = Object.entries(o.grid).map(([c, row]) => { const sizes = Object.fromEntries(o.gridSizes.filter((s) => row[s]).map((s) => [s, row[s]])); return line(c, sizes, Object.values(sizes).reduce((a, b) => a + b, 0)); }).filter((l) => l.qty);
  } else {
    d.sizes = Object.keys(o.sizes || {});
    const one = o.colours.length <= 1;
    // per-size totals belong to the whole order: with several colours and no table, the split is not known
    d.lines = one ? [line(o.colours[0] || '', { ...o.sizes }, o.qty || Object.values(o.sizes || {}).reduce((a, b) => a + b, 0))] : o.colours.map((c) => line(c, {}, 0));
  }
  return d;
}

// A charged sample: one line for the sample, the price typed by the person.
export function fromSample(s: { code: string; name: string | null; type: string; round: number; size: string | null; colourway: string | null }, seller: Seller, buyer: PartyFacts | null, f: Format, supplier: boolean): DocData {
  const d = base(seller, buyer, f, supplier);
  d.title = supplier ? 'DEBIT NOTE' : 'SAMPLE INVOICE';
  d.sizes = s.size ? [s.size] : [];
  d.lines = [{ ...emptyLine(), style: s.code, description: `${s.type.replace(/_/g, ' ')} sample, round ${s.round}${s.name ? `, ${s.name}` : ''}`, colour: s.colourway || '', sizes: s.size ? { [s.size]: 1 } : {}, qty: 1 }];
  return d;
}

export const blank = (seller: Seller, buyer: PartyFacts | null, f: Format, supplier: boolean) => base(seller, buyer, f, supplier);

// Copy the factory's figures into the document (the button on the document page): the factory's cartons replace
// the packing list, and each invoice line takes the factory's pieces for its colour. The price, the buyer and
// the terms are never taken from the factory's paper. Returns what could not be matched, for the person.
export function fillFromFactory(d: DocData, r: ReadFactory): { data: DocData; filled: number; unmatched: string[]; newSizes: string[] } {
  const key = (s: string) => s.trim().toLowerCase();
  const sizes = [...d.sizes], newSizes: string[] = [];
  const see = (s: string) => { if (s && !sizes.some((x) => key(x) === key(s))) { sizes.push(s); newSizes.push(s); } return sizes.find((x) => key(x) === key(s)) || s; };
  const named = (m: Record<string, number>) => Object.fromEntries(Object.entries(m).filter(([, n]) => n > 0).map(([s, n]) => [see(s), n]));
  const cartons = r.cartons.map((c) => { const sz = named(c.sizes); return { from: c.from, to: Math.max(c.from, c.to), style: '', colour: c.colour, sizes: sz, pcs: Object.values(sz).reduce((a, b) => a + b, 0) || c.pcs, nw: c.nw, gw: c.gw, l: c.l, w: c.w, h: c.h }; }).filter((c) => c.from > 0);
  // pieces per colour and size as the factory lists them: its invoice lines first, else what its cartons hold
  const by: Record<string, Record<string, number>> = {}, total: Record<string, number> = {};
  if (r.lines.some((l) => l.qty)) for (const l of r.lines) { const c = key(l.colour); by[c] = by[c] || {}; for (const [s, n] of Object.entries(named(l.sizes))) by[c][s] = (by[c][s] || 0) + n; total[c] = (total[c] || 0) + l.qty; }
  else for (const c of cartons) { const k = key(c.colour), n = Math.max(0, c.to - c.from + 1); by[k] = by[k] || {}; for (const [s, q] of Object.entries(c.sizes)) by[k][s] = (by[k][s] || 0) + q * n; total[k] = (total[k] || 0) + c.pcs * n; }
  const shown: Record<string, string> = {};
  for (const x of [...r.lines, ...r.cartons]) if (x.colour && !shown[key(x.colour)]) shown[key(x.colour)] = x.colour.trim();
  const used = new Set<string>(); let filled = 0;
  const lines = d.lines.map((l) => {
    const k = key(l.colour), hit = by[k] ? k : Object.keys(by).length === 1 && d.lines.length === 1 ? Object.keys(by)[0] : null;
    if (hit == null || used.has(hit)) return l;
    used.add(hit); filled++;
    const sz = by[hit], q = Object.values(sz).reduce((a, b) => a + b, 0) || total[hit] || 0;
    return { ...l, colour: l.colour || shown[hit] || '', sizes: sz, qty: q };
  });
  const unmatched = Object.keys(by).filter((k) => !used.has(k)).map((k) => `${k || '(no colour)'}: ${total[k] || 0}`);
  return { data: { ...d, sizes, lines, cartons: cartons.length ? cartons : d.cartons, vessel: d.vessel || r.vessel, bl_no: d.bl_no || r.bl_no, container: d.container || r.container }, filled, unmatched, newSizes };
}
