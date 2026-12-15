// Machine-readable copies of what we send (founder, 10 Dec 2026: "agents to agents won't necessarily need PDF;
// a JSON file and attached images will work, so let's be prepared"). Each document a person sends as a PDF can
// also travel as one JSON file in a stable, versioned shape, so a receiving system or agent reads it without a
// PDF parser. The JSON holds exactly what the PDF and the message hold, never more: no target price, costing,
// open or unconfirmed point, and for a supplier's extract no customer name. Files that travel with it are listed
// by name so the receiver can pair them. Pure, so the build can test it.
import type { Pack } from './pack';
import type { FormRow } from './sample-form-pdf';
import { cartonCount, dpOf, lineAmount, totalsOf, type DocData } from './tradedocs/types';

export const EXCHANGE_VERSION = 1;
const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const text = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim() : null);

type Envelope = { from: string; to: string; generated_at: string; files?: { filename: string; role: string }[] };
const envelope = (format: string, e: Envelope) => ({
  format, format_version: EXCHANGE_VERSION, generated_by: 'VIA Merch', generated_at: e.generated_at,
  from: { company: e.from }, to: { company: e.to },
  note: 'Data for the receiving system. Values are as written in the confirmed tech pack; clarifications are the customer\'s later confirmed instructions and take precedence where they differ.',
  files: e.files || [],
});

// The pack for the factory or one supplier: the confirmed tech pack with the customer's confirmed answers.
export function packJson(p: Pack, e: Envelope) {
  return {
    ...envelope(p.extract ? 'via.merch.materials_extract' : 'via.merch.tech_pack', e),
    style: { code: p.style.code, name: text(p.style.name), season: text(p.head.season), category: text(p.head.category), gender: text(p.head.gender), customer: p.extract ? null : text(p.customer) },
    tech_pack: { version: p.version, label: text(p.head.label), date: text(p.head.date), description: text(p.head.description), sizes: text(p.head.sizes), fabric_summary: text(p.head.fabric) },
    colourways: (p.colourways || []).map((c) => ({ code: text(c.code), name: text(c.name), standard: text(c.standard) })),
    print_colours: p.printColours || [],
    bill_of_materials: p.bom.map((b) => ({ kind: b.kind, item: b.item, description: text(b.description), composition: text(b.composition), construction: text(b.construction), weight: text(b.weight), colour: text(b.colour), placement: text(b.placement), quantity: text(b.qty), supplier: text(b.supplier) })),
    points_of_measure: (p.poms || []).map((m) => ({ code: text(m.code), name: m.name, unit: text(m.unit), base_size: text(m.base_size), base_value: num(m.base_value), tolerance_minus: num(m.tol_minus), tolerance_plus: num(m.tol_plus), by_size: gradeOf(m.by_size) })),
    construction: p.construction,
    labelling: text(p.labelling), packaging: text(p.packaging), testing: text(p.testing), notes: text(p.notes),
    clarifications: (['general', 'materials', 'measurements', 'construction'] as const).flatMap((section) => p.clar[section].map((c) => ({ section, about: c.ref || null, point: c.detail, instruction: c.answer, confirmed_at: c.decided_at }))),
  };
}

// "S:54, L:60" → { S: 54, L: 60 }; anything unreadable is kept as written
export function gradeOf(s: string | null | undefined): Record<string, number | string> | null {
  if (!s) return null;
  const out: Record<string, number | string> = {};
  for (const part of s.split(/[,;]\s*/)) { const [k, v] = part.split(':').map((x) => x.trim()); if (!k || v == null) continue; const n = Number(v); out[k] = Number.isFinite(n) && v !== '' ? n : v; }
  return Object.keys(out).length ? out : null;
}

// The sample review sent to the customer: our measurements and comments, and the decision that is theirs to give.
export function sampleReviewJson(d: { code: string; name: string | null; season: string | null; sample: { type: string; round: number; size: string | null; colourway: string | null; maker: string | null; made_to_version: number | null; dispatch: string | null }; rows: FormRow[]; comments: string | null; preparedBy: string }, e: Envelope) {
  return {
    ...envelope('via.merch.sample_review', e),
    style: { code: d.code, name: text(d.name), season: text(d.season) },
    sample: { ...d.sample },
    measurements: d.rows.map((r) => ({ code: text(r.code), name: r.name, unit: text(r.unit), spec: num(r.spec), tolerance_minus: num(r.tolm), tolerance_plus: num(r.tolp), measured: num(r.measured), difference: r.spec != null && r.measured != null ? Math.round((r.measured - r.spec) * 100) / 100 : null, within_tolerance: r.pass, comment: text(r.comment) })),
    comments: text(d.comments), prepared_by: d.preparedBy,
    decision: { by: e.to, required: true, options: ['approved', 'approved_with_comments', 'rejected'], given: null, how_to_answer: 'Reply to the message this file came with, stating one option and any comments.' },
  };
}

// The invoice with its packing list (lib/tradedocs): what the PDF and the Excel file hold, as figures. Written
// only for a document a person has sent for approval; `approved` says whether it has been approved yet.
export function tradeDocJson(d: { kind: string; number: string | null; issue_date: string | null; due_date: string | null; currency: string; approved: boolean; data: DocData }, e: Envelope) {
  const x = d.data, dp = dpOf(d.currency), t = totalsOf(x, dp), none = (s: string) => text(s);
  return {
    ...envelope('via.merch.commercial_invoice', e),
    format_version: 2, // 2: references.other is a list, buyer.tax_id, a carton's style
    note: 'Data for the receiving system. Figures are as on the invoice and packing list this file travels with.',
    document: { kind: d.kind, title: x.title, number: d.number, issue_date: d.issue_date, due_date: d.due_date, currency: d.currency, approved: d.approved },
    seller: { name: x.seller.name, address: none(x.seller.address), tax_id: none(x.seller.tax_id) },
    buyer: { name: x.buyer.name, address: none(x.buyer.address), tax_id: none(x.buyer.tax_id) }, consignee: none(x.consignee), notify_party: none(x.notify),
    references: { po: none(x.po), reference: none(x.ref), lc_no: none(x.lc_no), other: x.extra.map((h) => ({ label: h.label, value: h.value })) },
    terms: { payment: none(x.payment_terms), incoterm: none(x.incoterm), incoterm_place: none(x.incoterm_place) },
    shipment: { country_of_origin: none(x.origin), vessel: none(x.vessel), bl_no: none(x.bl_no), container: none(x.container), port_of_loading: none(x.pol), port_of_discharge: none(x.pod), final_destination: none(x.destination), etd: none(x.etd), eta: none(x.eta), marks: none(x.marks) },
    lines: x.lines.map((l, i) => ({ line: i + 1, po: none(l.po), style: none(l.style), description: l.description, colour: none(l.colour), composition: none(l.composition), hs_code: none(l.hs), origin: none(l.origin), quantity_by_size: l.sizes, quantity: l.qty, unit: l.unit, unit_price: l.price, amount: lineAmount(l, dp) })),
    charges: x.charges,
    totals: { quantity: t.qty, goods: t.goods, charges: t.charges, total: t.total },
    packing_list: x.cartons.length ? { title: x.packing_title, cartons: x.cartons.map((c) => ({ from: c.from, to: c.to, count: cartonCount(c), style: none(c.style), colour: none(c.colour), pieces_per_carton_by_size: c.sizes, pieces_per_carton: c.pcs, net_weight_kg: c.nw, gross_weight_kg: c.gw, length_cm: c.l, width_cm: c.w, height_cm: c.h })), totals: { cartons: t.cartons, pieces: t.packed, net_weight_kg: t.nw, gross_weight_kg: t.gw, volume_cbm: t.cbm } } : null,
    declaration: none(x.declaration), payment_instructions: none(x.bank), notes: none(x.notes),
  };
}

// A price quote to the customer: exactly what the PDF and the message state. Never a cost line, a margin or a
// factory's name: the customer gets the price and its terms.
export function quoteJson(d: { code: string; name: string | null; season: string | null; quote_ref: string; date: string; currency: string; price: number; quantity: number | null; incoterm: string | null; lead_time: string | null; valid_until: string | null; payment: string | null; notes: string | null; preparedBy: string }, e: Envelope) {
  return { ...envelope('via.merch.quote', e), note: 'Data for the receiving system. A price quote per piece on the stated terms; it is an offer until an order is confirmed in writing.',
    style: { code: d.code, name: text(d.name), season: text(d.season) },
    quote: { ref: d.quote_ref, date: d.date, currency: d.currency, price_per_piece: num(d.price), quantity: num(d.quantity), terms: text(d.incoterm), lead_time: text(d.lead_time), valid_until: text(d.valid_until), payment: text(d.payment), notes: text(d.notes), prepared_by: d.preparedBy } };
}
export const jsonBytes = (o: unknown) => Buffer.from(JSON.stringify(o, null, 2) + '\n', 'utf8');
