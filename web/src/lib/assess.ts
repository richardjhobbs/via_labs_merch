// Assessment of a tech pack reading: what a factory would have to ask before it can make the first sample.
// The rules here are plain code over the extraction (complete, consistent, plausible); the model adds what only
// the document itself shows (a sketch that contradicts the text, an ambiguous instruction) in assessRecordJob.
// A finding is a point for a person to send, answer or dismiss; nothing here changes the tech pack. The plain
// question written here is the fallback: the model pass rewrites it as a proposal with a reason (assess-job.ts).
import type { TechPack } from './records';

export const FINDING_AREAS = ['header', 'bom', 'pom', 'colour', 'artwork', 'construction', 'other'] as const;
export type FindingArea = (typeof FINDING_AREAS)[number];
// blocker: a sample cannot be made without it. query: worth asking before sampling. note: stated nowhere, often fine.
export const FINDING_SEVERITIES = ['blocker', 'query', 'note'] as const;
export type FindingSeverity = (typeof FINDING_SEVERITIES)[number];
export type Finding = { code: string; area: FindingArea; severity: FindingSeverity; ref: string | null; detail: string; question: string };

const has = (v: string | number | null | undefined) => v != null && String(v).trim() !== '';
const list = (names: string[], max = 8) => (names.length > max ? `${names.slice(0, max).join(', ')} and ${names.length - max} more` : names.join(', '));
const pomName = (p: TechPack['poms'][number]) => (p.code ? `${p.code} ${p.name}` : p.name);

// "S:50, M:52, L:54" (also "S=50; M=52" or "S 50 / M 52") as ordered size and value pairs.
export function gradedValues(by: string | null | undefined): { size: string; value: number }[] {
  const out: { size: string; value: number }[] = [];
  // a comma separates sizes only when a "size:" follows it, so a decimal comma (68,5) stays in its value
  for (const part of String(by || '').split(/[;/|]+|,(?=\s*[^,;:=]+[:=])|,\s+/)) {
    const m = part.trim().match(/^(.+?)\s*[:=]\s*(-?\d+(?:[.,]\d+)?)\s*(?:cm|in|")?$/i) || part.trim().match(/^(\S+)\s+(-?\d+(?:[.,]\d+)?)$/);
    if (!m) continue;
    const value = Number(m[2].replace(',', '.'));
    if (isFinite(value)) out.push({ size: m[1].trim(), value });
  }
  return out;
}
// More than one size in a range such as "XS-XL", "34-44", "S, M, L" or "6 to 16"; "One size" and "OS" are one.
export function isSizeRange(sizes: string | null | undefined) {
  const s = String(sizes || '').trim();
  if (!s || /^(one\s*size|os|osfa|free\s*size|uni(que)?)$/i.test(s)) return false;
  return /[-–,/]|\bto\b/i.test(s) || s.split(/\s+/).length > 1;
}
const ARTWORK = /print|artwork|embroider|logo|graphic|patch|badge|appliqu|transfer|sublimat/i;
const PLACED = /plac|position|locat|cent(re|er)|from\b|below|above|\d\s*(cm|mm|in|")/i;

// Which rules apply: a spec sheet carries no BOM, a BOM no measurements, and a brief or reference is not assessed.
export function assessable(tp: TechPack | null | undefined): tp is TechPack {
  return !!tp && (tp.kind === 'tech_pack' || tp.kind === 'spec' || tp.kind === 'bom');
}

export function assessTechPack(tp: TechPack): Finding[] {
  if (!assessable(tp)) return [];
  const out: Finding[] = [];
  const add = (code: string, area: FindingArea, severity: FindingSeverity, ref: string | null, detail: string, question: string) => out.push({ code, area, severity, ref, detail, question });
  const wantBom = tp.kind !== 'spec', wantPom = tp.kind !== 'bom', full = tp.kind === 'tech_pack';

  // ---- header
  if (!has(tp.style_code)) add('no_style_code', 'header', 'query', null, 'No style code or number is shown.', 'Which style code or number should we use for this style?');
  if (full && !has(tp.sizes)) add('no_sizes', 'header', 'query', null, 'The size range is not stated.', 'Which sizes is this style offered in, and which is the sample size?');

  // ---- colour
  if (full && !tp.colourways.length) add('no_colourways', 'colour', 'query', null, 'No colourway is named.', 'Which colourways is this style offered in, with the colour standard for each (Pantone, lab dip or swatch)?');
  const bare = tp.colourways.filter((c) => !has(c.code) && !has(c.standard)).map((c) => c.name);
  if (bare.length) add('colour_no_standard', 'colour', 'query', list(bare), `No colour standard or code for: ${list(bare)}.`, `Please give the colour standard (Pantone, lab dip or swatch reference) for: ${list(bare)}.`);

  // ---- BOM
  if (wantBom) {
    const fabrics = tp.bom.filter((b) => b.kind === 'fabric');
    if (!tp.bom.length) add('bom_empty', 'bom', full ? 'blocker' : 'query', null, 'No bill of materials: no fabric, trim, label or packaging line was found.', 'Please send the bill of materials: fabrics, trims, labels and packaging with their specifications.');
    else if (!fabrics.length && !has(tp.fabric_summary)) add('no_fabric', 'bom', 'blocker', null, 'No fabric is specified.', 'Which fabric is this style made in (quality, composition, weight and finish)?');
    const noComp = fabrics.filter((b) => !has(b.composition) && !/\d\s*%/.test(`${b.description || ''} ${tp.fabric_summary || ''}`)).map((b) => b.item);
    if (noComp.length) add('fabric_no_composition', 'bom', 'query', list(noComp), `No fibre composition for: ${list(noComp)}.`, `What is the fibre composition of: ${list(noComp)}?`);
    const noWeight = fabrics.filter((b) => !has(b.weight) && !/\d\s*(gsm|g\/m|oz)/i.test(`${b.description || ''} ${b.construction || ''} ${tp.fabric_summary || ''}`)).map((b) => b.item);
    if (noWeight.length) add('fabric_no_weight', 'bom', 'query', list(noWeight), `No fabric weight for: ${list(noWeight)}.`, `What is the weight (gsm or oz) of: ${list(noWeight)}?`);
    const vague = tp.bom.filter((b) => (b.kind === 'trim' || b.kind === 'label') && !has(b.description) && !has(b.supplier) && !has(b.composition)).map((b) => b.item);
    if (vague.length) add('trim_unspecified', 'bom', 'query', list(vague), `Named but not specified (no description, size or supplier): ${list(vague)}.`, `Please give the specification or nominated supplier for: ${list(vague)}.`);
  }

  // ---- points of measure
  if (wantPom) {
    if (!tp.poms.length) add('pom_empty', 'pom', full ? 'blocker' : 'query', null, 'No measurement chart: no point of measure was found.', 'Please send the measurement chart with tolerances for the sample size.');
    const noBase = tp.poms.filter((p) => p.base_value == null && !gradedValues(p.by_size).length && !/\d/.test(p.by_size || '')).map(pomName);
    if (noBase.length) add('pom_no_value', 'pom', 'blocker', list(noBase), `No measurement given for: ${list(noBase)}.`, `Please give the measurement for: ${list(noBase)}.`);
    const noTol = tp.poms.filter((p) => p.tol_minus == null && p.tol_plus == null).map(pomName);
    if (noTol.length && noTol.length === tp.poms.length) add('pom_no_tolerance', 'pom', 'query', null, 'No tolerance is given for any point of measure.', 'Which measurement tolerances apply to this style?');
    else if (noTol.length) add('pom_no_tolerance', 'pom', 'query', list(noTol), `No tolerance for: ${list(noTol)}.`, `Which tolerance applies to: ${list(noTol)}?`);
    if (tp.poms.length && isSizeRange(tp.sizes)) {
      const ungraded = tp.poms.filter((p) => p.base_value != null && !gradedValues(p.by_size).length).map(pomName);
      if (ungraded.length === tp.poms.filter((p) => p.base_value != null).length && ungraded.length) add('pom_no_grading', 'pom', 'query', null, `Sizes ${tp.sizes} are offered but only the base size is measured: no graded measurements.`, `Please send the graded measurements for all sizes (${tp.sizes}), or the grade rules.`);
      else if (ungraded.length) add('pom_no_grading', 'pom', 'query', list(ungraded), `No graded measurements for: ${list(ungraded)}.`, `Please give the measurements in all sizes for: ${list(ungraded)}.`);
    }
    const units = new Set(tp.poms.map((p) => (p.unit || '').toLowerCase().replace(/inch(es)?|"/, 'in')).filter(Boolean));
    if (units.has('cm') && units.has('in')) add('pom_units_mixed', 'pom', 'query', null, 'The measurement chart mixes centimetres and inches.', 'The measurement chart mixes centimetres and inches. Which unit applies, and are all values as intended?');
    const seen = new Map<string, TechPack['poms'][number]>();
    for (const p of tp.poms) {
      const key = (p.code || p.name).toLowerCase().replace(/\s+/g, ' ').trim();
      const o = seen.get(key);
      if (o && o.base_value != null && p.base_value != null && o.base_value !== p.base_value) add('pom_duplicate', 'pom', 'query', pomName(p), `${pomName(p)} appears twice with different values (${o.base_value} and ${p.base_value}).`, `${pomName(p)} is listed twice, as ${o.base_value} and ${p.base_value}. Which is correct?`);
      else if (!o) seen.set(key, p);
      // a tolerance wider than 15% of the measurement is usually a typing slip (0.5 written as 5)
      const tol = Math.max(p.tol_minus ?? 0, p.tol_plus ?? 0);
      if (p.base_value != null && p.base_value >= 10 && tol > p.base_value * 0.15) add('pom_tolerance_wide', 'pom', 'query', pomName(p), `${pomName(p)}: tolerance ${tol} on a measurement of ${p.base_value} is unusually wide.`, `${pomName(p)}: the tolerance reads ${tol} on ${p.base_value}${p.unit ? ` ${p.unit}` : ''}. Is that intended?`);
      // grading that goes up then down, or one step several times the others, is usually a wrong cell
      const g = gradedValues(p.by_size);
      if (g.length >= 3) {
        const steps = g.slice(1).map((x, i) => x.value - g[i].value);
        const up = steps.some((s) => s > 0), down = steps.some((s) => s < 0);
        const sizes = g.map((x) => `${x.size} ${x.value}`).join(', ');
        if (up && down) add('pom_grade_reverses', 'pom', 'query', pomName(p), `${pomName(p)}: the graded values go up and down across sizes (${sizes}).`, `${pomName(p)}: the graded values do not run in one direction (${sizes}). Please check.`);
        else if (g.length >= 4) {
          const mags = steps.map(Math.abs).filter((s) => s > 0).sort((a, b) => a - b);
          const median = mags.length ? mags[Math.floor((mags.length - 1) / 2)] : 0;
          const i = steps.findIndex((s) => median > 0 && Math.abs(s) > median * 3);
          if (i >= 0) add('pom_grade_jump', 'pom', 'query', pomName(p), `${pomName(p)}: the step from ${g[i].size} to ${g[i + 1].size} (${g[i].value} to ${g[i + 1].value}) is much larger than the other grade steps.`, `${pomName(p)}: the grade from ${g[i].size} (${g[i].value}) to ${g[i + 1].size} (${g[i + 1].value}) is much larger than between the other sizes. Please check.`);
        }
      }
    }
  }

  // ---- artwork, construction and what is simply not stated
  if (full) {
    const artworkLines = tp.bom.filter((b) => ARTWORK.test(`${b.item} ${b.description || ''}`));
    const text = [...tp.construction, tp.notes || '', ...tp.bom.map((b) => `${b.item} ${b.placement || ''} ${b.description || ''}`)].filter((l) => ARTWORK.test(l)).join(' ');
    if ((tp.print_colours?.length || artworkLines.length) && !PLACED.test(text)) add('artwork_no_placement', 'artwork', 'query', null, 'A print or artwork is shown but its placement and size are not stated.', 'Please confirm the placement and size of each print, embroidery or artwork (position from a seam or edge, width and height), and send the artwork files.');
    if (!tp.construction.length) add('no_construction', 'construction', 'query', null, 'No construction or make details: seams, stitching and finishing are not described.', 'Please send the construction details: seam types, stitching, hems and finishing.');
    const silent = [!has(tp.labelling) && !tp.bom.some((b) => b.kind === 'label') ? 'labelling' : '', !has(tp.packaging) && !tp.bom.some((b) => b.kind === 'packaging') ? 'packaging' : '', !has(tp.testing) ? 'testing' : ''].filter(Boolean);
    if (silent.length) add('not_stated', 'other', 'note', silent.join(', '), `Not stated in this document: ${silent.join(', ')}.`, `Please confirm your requirements for: ${silent.join(', ')}.`);
  }
  return out;
}

// One line for the ledger and the review page: how many findings of each severity.
export function findingCounts(fs: { severity: string; status?: string }[]) {
  const open = fs.filter((f) => !f.status || f.status === 'open');
  return { blocker: open.filter((f) => f.severity === 'blocker').length, query: open.filter((f) => f.severity === 'query').length, note: open.filter((f) => f.severity === 'note').length, open: open.length, total: fs.length };
}

// The points a person chose, each a proposal with its reason where one could be made (assess-job.ts), as one plain
// message to the customer (English; translated by the caller). Advice from a supply partner, not a questionnaire.
export type SheetLine = string | { text: string; blocker?: boolean };
// The message that puts the open points to the customer. What the sample cannot start without goes first, under
// its own heading; the rest follows, numbered on. Plain text: the channel decides the final formatting.
export function querySheet(style: { code: string; name: string | null }, doc: string | null, questions: SheetLine[], proposed: TechPack | null = null) {
  const head = `Style ${style.code}${style.name ? ` ${style.name}` : ''}${doc ? `, ${doc}` : ''}`;
  const lines = questions.map((q) => (typeof q === 'string' ? { text: q.trim(), blocker: false } : { text: q.text.trim(), blocker: !!q.blocker }));
  const first = lines.filter((l) => l.blocker), rest = lines.filter((l) => !l.blocker);
  const num = (ls: typeof lines, from: number) => ls.map((l, i) => `${from + i + 1}. ${l.text}`).join('\n\n');
  const points = first.length
    ? `NEEDED BEFORE WE CAN START THE SAMPLE\n\n${num(first, 0)}${rest.length ? `\n\nOTHER POINTS TO CONFIRM\n\n${num(rest, first.length)}` : ''}`
    : num(rest, 0);
  if (proposed) return `${head}\n\nThank you for the brief. To move it to a first sample we have developed it into a proposed tech pack, so that you and the factory work from one reference.${first.length ? ` ${first.length === 1 ? 'One point is' : `${first.length} points are`} needed before we can start; ${first.length === 1 ? 'it is' : 'they are'} listed first.` : ''} In short:\n\n${proposalSummary(proposed)}\n\nEverything you gave us is kept as you wrote it. These are the points we filled in or need from you; please confirm each one or correct us:\n\n${points}\n\nOnce you confirm we will update the tech pack and start the sample. We are glad to talk any of this through.`;
  return `${head}\n\nThank you for the tech pack. We have been through it and, to keep the sample moving, this is how we suggest handling the points that are open.${first.length ? ` ${first.length === 1 ? 'One point is' : `${first.length} points are`} needed before we can start; ${first.length === 1 ? 'it is' : 'they are'} listed first.` : ''} Please confirm each one or correct us:\n\n${points}\n\nWe will start the sample as soon as you confirm, and we are glad to talk any of these through.`;
}

// A proposed tech pack in a dozen plain lines, for the message that puts it to the customer.
export function proposalSummary(tp: TechPack) {
  const fabrics = tp.bom.filter((b) => b.kind === 'fabric').map((b) => [b.item, b.composition, b.construction, b.weight].filter(Boolean).join(', '));
  const trims = tp.bom.filter((b) => b.kind !== 'fabric').map((b) => b.item);
  const poms = tp.poms.filter((p) => p.base_value != null).slice(0, 8).map((p) => `${p.name} ${p.base_value}${p.unit ? ` ${p.unit}` : ''}`);
  return [
    tp.category || tp.description ? `Product: ${[tp.category, tp.description].filter(Boolean).join('. ').slice(0, 240)}` : '',
    fabrics.length ? `Fabric: ${fabrics.join('; ')}` : tp.fabric_summary ? `Fabric: ${tp.fabric_summary}` : '',
    tp.colourways.length ? `Colourways: ${tp.colourways.map((c) => c.name).join(', ')}` : '',
    tp.sizes ? `Sizes: ${tp.sizes}${tp.poms[0]?.base_size ? ` (sample size ${tp.poms[0].base_size})` : ''}` : '',
    poms.length ? `Key measurements${tp.poms[0]?.base_size ? ` in ${tp.poms[0].base_size}` : ''}: ${poms.join(', ')}` : '',
    trims.length ? `Trims, labels and packing: ${list(trims, 12)}` : '',
    tp.construction.length ? `Make: ${tp.construction.slice(0, 4).join('; ').slice(0, 400)}` : '',
    tp.testing ? `Testing: ${tp.testing}` : '',
  ].filter(Boolean).map((l) => `- ${l}`).join('\n');
}
