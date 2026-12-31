// The pack that goes to the people who make the style (founder's plan, step "disseminate"): the confirmed tech
// pack with the customer's confirmed answers set beside the section each one belongs to, and an extract for one
// supplier that holds only that supplier's materials and the answers about them. Pure functions: the page
// (app/[tenant]/styles/[id]/pack) renders it and pack-actions.ts turns it into one gated draft.
// The customer's tech pack is never rewritten: an answer is shown as a clarification with its date, beside the
// value as the customer wrote it. Never in a pack: the target price, costings, open or unconfirmed points.
import type { TechPack } from './records';

export type Clarification = { area: 'header' | 'bom' | 'pom' | 'colour' | 'artwork' | 'construction' | 'other'; ref: string | null; detail: string; answer: string; decided_at: string | null };
export type PackSection = 'general' | 'materials' | 'measurements' | 'construction';
export const SECTION_OF: Record<Clarification['area'], PackSection> = { header: 'general', other: 'general', bom: 'materials', colour: 'materials', artwork: 'materials', pom: 'measurements', construction: 'construction' };
// The parts of a material's specification, in order, without saying the same thing twice: a reading often
// repeats the construction or the composition inside the description ("2x2 rib" and "2x2 rib").
export function specParts(b: { description?: string | null; composition?: string | null; construction?: string | null; weight?: string | null }): string[] {
  const flat = (v: string) => v.toLowerCase().replace(/[^a-z0-9%]+/g, ' ').trim();
  const out: string[] = [];
  for (const v of [b.description, b.composition, b.construction, b.weight]) {
    const x = (v || '').trim(); if (!x) continue;
    const f = ` ${flat(x)} `; if (out.some((o) => ` ${flat(o)} `.includes(f))) continue;
    out.push(x);
  }
  return out;
}
export type MaterialLine = { kind: string; item: string; description: string | null; composition: string | null; construction: string | null; weight: string | null; colour: string | null; placement: string | null; qty: string | null; supplier?: string | null };
export type Pack = {
  extract: boolean; style: { code: string; name: string | null }; version: number | null; customer: string | null;
  head: { season: string | null; category: string | null; description: string | null; gender: string | null; sizes: string | null; fabric: string | null; label: string | null; date: string | null };
  colourways: TechPack['colourways']; printColours: NonNullable<TechPack['print_colours']>; bom: MaterialLine[]; poms: TechPack['poms'];
  construction: string[]; labelling: string | null; packaging: string | null; testing: string | null; notes: string | null;
  clar: Record<PackSection, Clarification[]>;
};

const bySection = (cs: Clarification[]) => { const out: Pack['clar'] = { general: [], materials: [], measurements: [], construction: [] }; for (const c of cs) out[SECTION_OF[c.area] || 'general'].push(c); return out; };

// The whole pack, for the factory that makes the garment.
export function buildPack(style: { code: string; name: string | null }, version: number | null, tp: TechPack, clarifications: Clarification[]): Pack {
  return {
    extract: false, style, version, customer: tp.customer,
    head: { season: tp.season, category: tp.category, description: tp.description, gender: tp.gender, sizes: tp.sizes, fabric: tp.fabric_summary, label: tp.version_label, date: tp.date },
    colourways: tp.colourways, printColours: tp.print_colours || [], bom: tp.bom, poms: tp.poms,
    construction: tp.construction, labelling: tp.labelling, packaging: tp.packaging, testing: tp.testing, notes: tp.notes,
    clar: bySection(clarifications),
  };
}

const words = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
// Does a clarification speak about this material? By the item's name in what the point is about.
export function mentions(c: Clarification, item: string) {
  const name = words(item);
  if (name.length < 3) return false;
  return ` ${words(`${c.ref || ''} ${c.detail}`)} `.includes(` ${name} `);
}

// One supplier's part of the pack: the lines they supply and only the answers about those lines. A mill or a
// trim, print or embroidery supplier does not get the measurements, the make, the other suppliers' lines or the
// customer's name.
export function extractFor(pack: Pack, items: { kind: string; item: string }[]): Pack {
  const mine = (b: { kind: string; item: string }) => items.some((x) => words(x.item) === words(b.item) && (x.kind === b.kind || !x.kind));
  const bom = pack.bom.filter(mine);
  const artwork = bom.some((b) => /print|embroid|artwork|logo|badge|patch|transfer|label/i.test(`${b.item} ${b.description || ''}`));
  const fabric = bom.some((b) => b.kind === 'fabric');
  return {
    ...pack, extract: true, customer: null, bom,
    head: { ...pack.head, description: null, fabric: fabric ? pack.head.fabric : null },
    colourways: pack.colourways, printColours: artwork ? pack.printColours : [],
    poms: [], construction: [], labelling: null, packaging: null, notes: null, testing: pack.testing,
    clar: { general: [], measurements: [], construction: [], materials: pack.clar.materials.filter((c) => bom.some((b) => mentions(c, b.item))) },
  };
}

export const packCount = (p: Pack) => p.clar.general.length + p.clar.materials.length + p.clar.measurements.length + p.clar.construction.length;

// The pack as plain text, for the draft that sends it (English; the caller translates). The channel decides the
// final formatting, so no tables: one line per material and per point of measure.
// With `marks` the lines carry what the PDF needs to set them (`# ` title, `## ` section, `### ` the heading of
// confirmed answers, `> ` a confirmed answer); `unmark` gives the plain message back, also after translation.
export function packText(p: Pack, sender: string | null, marks = false) {
  const H = marks ? '## ' : '', H3 = marks ? '### ' : '', Q = marks ? '> ' : '  ';
  const day = (d: string | null) => (d ? ` (confirmed ${d.slice(0, 10)})` : '');
  const cl = (title: string, cs: Clarification[]) => (cs.length ? `\n${title}\n${cs.map((c) => `- ${c.detail.replace(/\s+/g, ' ').slice(0, 300)}\n${Q}Confirmed by the customer: ${c.answer}${day(c.decided_at)}`).join('\n')}` : '');
  const h = p.head;
  const out: string[] = [];
  out.push(`${marks ? '# ' : ''}Style ${p.style.code}${p.style.name ? ` ${p.style.name}` : ''}${p.version ? `, tech pack version ${p.version}` : ''}${h.label ? ` (${h.label})` : ''}`);
  out.push(p.extract ? 'This is the part of the tech pack that concerns the materials you supply, with what the customer has since confirmed about them.' : 'This is the confirmed tech pack for the sample, with what the customer has since confirmed set beside each section. Where a confirmation and the tech pack differ, the confirmation is the later instruction.');
  const head = [p.customer && `Customer: ${p.customer}`, h.season && `Season: ${h.season}`, h.category && `Product: ${h.category}`, h.gender && `Gender: ${h.gender}`, h.sizes && `Sizes: ${h.sizes}`, h.fabric && `Main fabric: ${h.fabric}`, h.description && `Description: ${h.description}`].filter(Boolean);
  if (head.length) out.push(head.join('\n'));
  if (p.clar.general.length) out.push(cl(`${H}CONFIRMED BY THE CUSTOMER, GENERAL`, p.clar.general).trim());
  if (p.colourways.length) out.push(`${H}COLOURWAYS\n${p.colourways.map((c) => `- ${[c.name, c.code, c.standard].filter(Boolean).join(', ')}`).join('\n')}`);
  if (p.printColours.length) out.push(`${H}PRINT COLOURS\n${p.printColours.map((c) => `- ${[c.name, c.code, c.standard].filter(Boolean).join(', ')}`).join('\n')}`);
  if (p.bom.length || p.clar.materials.length) out.push(`${H}MATERIALS\n${p.bom.map((b) => `- ${b.item}: ${[...specParts(b), b.colour && `colour ${b.colour}`, b.placement && `at ${b.placement}`, b.qty && `qty ${b.qty}`, !p.extract && b.supplier && `supplier ${b.supplier}`].filter(Boolean).join('; ') || 'as per tech pack'}`).join('\n')}${cl(`${H3}Confirmed by the customer:`, p.clar.materials)}`);
  if (p.poms.length || p.clar.measurements.length) out.push(`${H}MEASUREMENTS\n${p.poms.map((m) => `- ${[m.code, m.name].filter(Boolean).join(' ')}: ${m.base_value != null ? `${m.base_value}${m.unit ? ` ${m.unit}` : ''}` : 'not stated'}${m.base_size ? ` in ${m.base_size}` : ''}${m.tol_minus != null || m.tol_plus != null ? `, tolerance -${m.tol_minus ?? '?'} / +${m.tol_plus ?? '?'}` : ''}${m.by_size ? `; ${m.by_size}` : ''}`).join('\n')}${cl(`${H3}Confirmed by the customer:`, p.clar.measurements)}`);
  if (p.construction.length || p.clar.construction.length) out.push(`${H}CONSTRUCTION\n${p.construction.map((l, i) => `${i + 1}. ${l}`).join('\n')}${cl(`${H3}Confirmed by the customer:`, p.clar.construction)}`);
  const tail = [p.labelling && `Labelling: ${p.labelling}`, p.packaging && `Packaging: ${p.packaging}`, p.testing && `Testing: ${p.testing}`, p.notes && `Notes: ${p.notes}`].filter(Boolean);
  if (tail.length) out.push(tail.join('\n'));
  out.push(`Please confirm you have received this and tell us at once if anything is unclear or cannot be made as written.${sender ? `\n\n${sender}` : ''}`);
  return out.join('\n\n');
}

// The message that carries the pack when the pack travels as files (founder, 10 Dec 2026: the full tech pack
// repeated in the message is unnecessary). It names what is attached and gives only what is new since the
// customer's tech pack: the confirmed answers, each with its section. Greeting and signature are set by the caller.
export function packCover(p: Pack, files: string[], inPdf: boolean) {
  const what = p.extract ? 'the materials extract' : 'the confirmed tech pack';
  const out: string[] = [`Please find attached ${what} for style ${p.style.code}${p.style.name ? ` ${p.style.name}` : ''}${p.version ? `, version ${p.version}` : ''}.`];
  if (files.length) out.push(`Attached:\n${files.map((f) => `- ${f}`).join('\n')}`);
  const all = (['general', 'materials', 'measurements', 'construction'] as PackSection[]).flatMap((k) => p.clar[k].map((c) => ({ k, c })));
  out.push(all.length
    ? `Added since the tech pack, confirmed by the customer${inPdf ? ' (also in the attached pack)' : ''}:\n${all.map(({ k, c }) => `- ${k[0].toUpperCase()}${k.slice(1)}: ${c.detail.replace(/\s+/g, ' ').slice(0, 200)}\n  ${c.answer}`).join('\n')}`
    : 'Nothing has been added to the tech pack since the customer confirmed it.');
  out.push('Please confirm you have received this and tell us at once if anything is unclear or cannot be made as written.');
  return out.join('\n\n');
}

export const unmark = (text: string) => text.split('\n').map((l) => l.replace(/^\s*#{1,3}\s+/, '').replace(/^\s*>\s?/, '  ')).join('\n');

// Files a person may put on the pack's draft, from the style's records. Never a costing, a brief, a fit comment
// or an inspection report; of the tech packs only the confirmed version the pack is built from; a spec, BOM or
// measurement sheet only once confirmed. A supplier's extract is offered reference files only: the tech pack's
// original carries the measurements, the make, every other supplier and the customer's name.
export const EXTRACT_FILE_KINDS = ['colourway', 'photo', 'reference', 'test_report', 'model_3d', 'other'];
const NEVER_FILE = ['costing', 'brief', 'fit_comment', 'inspection_report'];
export type PackFile = { id: string; kind: string; filename: string; bytes: number; ticked: boolean };
export function packFiles(records: { id: string; kind: string; storage_path: string | null; filename: string | null; bytes: number | null; confirmed_at: string | null; source: string }[], own: boolean, packRecordId: string | null): PackFile[] {
  return records.filter((r) => {
    if (!r.storage_path || !r.filename || NEVER_FILE.includes(r.kind) || r.source === 'portal') return false;
    if (own) return EXTRACT_FILE_KINDS.includes(r.kind);
    if (r.kind === 'tech_pack') return r.id === packRecordId;
    if (['spec', 'bom', 'measurement_sheet'].includes(r.kind)) return !!r.confirmed_at;
    return true;
  }).map((r) => ({ id: r.id, kind: r.kind, filename: r.filename as string, bytes: r.bytes || 0, ticked: !own && r.id === packRecordId }));
}
