// Assessment of a tech pack reading: what a factory would have to ask before it can make the first sample.
// The rules here are plain code over the extraction (complete, consistent, plausible); the model adds what only
// the document itself shows (a sketch that contradicts the text, an ambiguous instruction) in assessRecordJob.
// A finding is a point for a person to send, answer or dismiss; nothing here changes the tech pack. The plain
// question written here is the fallback: the model pass rewrites it as a proposal with a reason (assess-job.ts).
import type { TechPack } from './records';

export const FINDING_AREAS = ['header', 'bom', 'pom', 'colour', 'artwork', 'construction', 'other'] as const;
export type FindingArea = (typeof FINDING_AREAS)[number];
// blocker: a sample cannot be made without it. query: worth asking before sampling. note: stated nowhere, often fine.
// How a point is put to the customer (founder, 10 Dec 2026): a point is either something we NEED from them or
// something we have DECIDED and tell them about. One text, used by the assessment, the brief developer, the agent
// prompt and both hand-over messages, so the wording cannot drift apart again.
export const POINT_RULES = `Every point to the customer is one of two kinds, and the wording differs.
NEEDED (severity blocker): we cannot act on that item until the customer answers, because only they can choose or supply it. Two places in the document give a different value for something we must buy, cut or sew and nothing you can name settles which (fabric weight or composition, a measurement at the sample size, a trim); a colourway or colour named with no reference or swatch; artwork that is missing for a print, embroidery or other decoration on the garment itself; a measurement missing at the sample size. NEEDED means the proto cannot be cut or sewn without it: labels and their artwork, care wording, hangtags, packaging, testing and the customer's supplier guide never hold up a proto (it carries a blank or stock label), so they are DECIDED as "we will make the proto with a blank label" and asked for as needed before the salesman sample or bulk, never as holding up the sample. Say what it is, quote both places where they disagree, ask for the answer plainly and say what is waiting on it (the proto, or that colourway's sample and bulk). Never soften it, and never say in the same breath that it holds nothing up.
DECIDED (severity query): everything we can settle ourselves from the document, from this customer's confirmed tech packs or from normal trade practice: tolerances, the grading of other sizes, stitch and seam types, label and packing conventions, a contradiction that something nameable settles. State what we will do, with real values and the reason in a clause, then leave the door open: "We will use plus or minus 1 cm on sleeve length, as is usual for a knit tee. Tell us if it should be different." Never "please confirm", "we suggest ... please confirm" or "tell us the value you use": we are telling them how we will proceed, not asking permission.
A point that asks the customer to choose between values or to send something is NEEDED, whatever else is true. What we will do is still our working decision, never a fact about what the customer wants, and never a promise on price, delivery or approval.
The opening line of a message must agree with its points: with any NEEDED point it says how many answers we need before we can start; only with none may it say that nothing stops us starting.`;
// A reply to the customer's answers (founder, 10 Dec 2026): where the sample stands first, their newest word over
// everything earlier, and things still to come kept apart from what stops the sample. Used by the agent prompt
// (run.ts) and the inbound brief, so the two cannot drift apart.
export const REPLY_RULES = `When a customer or supplier answers or agrees points we raised, reply with a short note, never a second review, in this order:
1. The opening line says where the sample stands. When nothing they left open stops the proto from being cut and sewn, say plainly that we are going ahead with the proto now (no date promised). Only when something truly stops it, say what and that the proto waits on it.
2. NEEDED BEFORE WE CAN START THE SAMPLE (translated), only for what truly stops the proto, as the NEEDED rule says.
3. TO FOLLOW (translated): what they said will follow or what we still need later, each with what it is for and when (for example "main label artwork: needed before we order labels for the salesman samples"); it holds nothing up and the wording must never suggest it does. Answer any question they asked about one of these in its line.
4. NOTED (translated): each of their answers in a few words as what we will now do.
5. One line with the next step.
Their message is the newest word and overrides every earlier value, ours included: before you queue the draft, check every line of it against each instruction they gave, and remove or change any line that still states an earlier value. If they ask for something to be graded, no line may say it stays the same on every size; if they change a value, no line may carry the old one. Never repeat our earlier reasoning or restate a fact already stated in an earlier message of the conversation, reopen or re-ask a point they settled, or question an answer unless it contradicts something written in the document, and then name that one conflict plainly.`;

// A reply to "where do things stand" (review of draft Q-206, 29 Dec 2026): the agent told a customer the proto was
// "with you or on its way" when the record held only that the maker had sent it to us 19 days earlier and that
// we had not received it. Used by the agent prompt.
// A file that came with a message and was copied out for the agent (founder, 30 Dec 2026; lib/connectors/read-attachments.ts).
export const ATTACHED_RULES = `A file came with this message and what it says is above. Work from it; never ask the sender what the file is or to confirm it is the right one when its content shows that.
- Set it against the record with your tools, line by line: the PO, style, quantity, fabric, colour, size, dates and the sample it is about. Name every difference with both values (what the file says, what our record says) and ask which is right.
- Check the file against itself. For each measurement, the difference is measured minus spec, and outside the tolerance is a fail whatever the result column says. A decision that disagrees with its own comments, or dates that do not fit, are named with the lines they come from.
- A decision in the file (approved, rejected, resubmit) is what the sender wrote, never a decision on our record: do not say it is recorded and do not act on it. When the file contradicts itself on the decision, say we cannot take it as an approval until they tell us which it is.
- The reply lists only what is wrong or open, most important first, each in one or two lines. Do not repeat the lines that are right.
- In the impact line say what the file is, what it decides in its own words, that it was read by machine and a person should open it, and what a person has to record or decide.`;

// A customer's message that the factory has to act on (founder, 30 Dec 2026: the agent answered the customer's PP
// decision and told the factory nothing; "it's no good if it's just having a dialogue with the buyer").
export const RELAY_RULES = `Pass it on to whoever has to act. When this customer's message decides, approves, corrects or changes something the factory or another supplier on this PO or style must act on (a sample decision and its conditions, a measurement to make to spec, a quantity, colour, date, label or packing change, a go-ahead to cut or to proceed, a hold), also queue ONE message to that supplier with queue_draft, in a second call, on the same PO or style:
- Assess it first, as a merchandiser would before passing anything on: read the order and set the customer's decision against what the supplier has told us and planned (their dates, their cutting and production plan, costs they raised, samples and fabric still outstanding). Work out what it changes for them, what it conflicts with and what it puts at risk.
- Then write the message from that assessment, never a forward of the customer's words: each point is an instruction with its figures ("make body length to spec 71.0 cm, the PP sample measured 73.0"), with our comment where the record gives one (it changes the plan they gave us, it touches a date or a cost they raised, something of theirs is still outstanding), then what stays on hold and why (a colour or step the customer has not approved), then what we need back from them: confirmation, and the revised dates or cost where their plan changes.
- A comment states what the record shows. It never agrees a cost, accepts a date or promises anything for us or for the customer: those are a person's decision, named in the impact line.
- Their work only: never the customer's price, in-store date discussions or points that change nothing for them. Their language with body_en. Three to eight lines, no headings.
- A message of ours to them still waiting for approval is rewritten by queue_draft, so write it complete as it should go now.
- When the customer's decision is one a person records (a sample approval or rejection), say first in that draft's impact line that the decision is not yet recorded and that approving this message passes it to the supplier.
- When the message changes nothing for any supplier, write none and say so in your reply here.`;

export const STATUS_RULES = `When a customer or supplier asks where things stand, answer that question and nothing else, in a few plain lines, from the record as it is today:
- Who has a sample is what the record says. A sample its maker sent comes to us unless the record names the customer as the receiver: never tell a customer that it is with them or on its way to them. Give the sent date, courier and waybill the record holds, then whether we have received it.
- When the record shows it sent but not received, and its due date has passed or it was sent more than seven days ago, say plainly that it has not reached us and that we are chasing it. Never write around a late sample as if it were on schedule.
- State no detail of a sample that the record does not hold (its label, colour, finish, size, what is attached to it).
- When they ask about orders and no PO exists, say so in one line and give the style's stage instead.
- What we still need from them goes in one short line each, including anything we asked for earlier that they have not sent or that they asked us about. Do not recap answers already settled.
`;

// A reply to a factory, mill, sample room or other supplier (founder, 10 Dec 2026): about their work only, short,
// and never the customer's points. Used by the agent prompt, the inbound brief and the draft job.
export const SUPPLIER_REPLY_RULES = `A reply to a factory, mill, sample room or other supplier is about their work only, in two to five plain lines with no headings and no numbered recap:
- Acknowledge what they told us in their terms ("Thank you, proto by 15 December noted."), answer what they asked, and give only an instruction they need now.
- They make the sample, we do not: never write that we are going ahead with it. When they are waiting for our go-ahead, say "Please go ahead with the proto."
- Never pass on the customer's open points, what the customer still has to send, the customer's answers or the tech pack's contents: the factory has the pack. Mention something from the customer only when it changes what the factory makes now.
- Read the whole conversation first, every message of theirs and ours. Their newest message overrides earlier ones (a date they now give replaces "we will send the schedule tomorrow"). Never ask for what they have already sent or answered, and never restate a fact already stated in the pack or an earlier message.
- When their message gives something the customer of the style or PO should know (a sample dispatch or delivery date, a delay, a change to what is made), also queue ONE short update to that customer with queue_draft, in a second call: what we now expect, given as the factory's stated date ("the factory expects to finish the proto by 15 December"), never as our promise; no factory name, price or factory detail, nothing the customer already has, and the customer's own language. If a reply to that customer is already waiting for approval, the same call rewrites it, so write the whole message with what it already said.`;

// The mirror of RELAY_RULES (founder, 30 Dec 2026; first run of the scenario tests, where a factory's one-week delay
// was answered to the factory and the customer was left untold): given to the inbound agent when a supplier writes
// on a PO or style.
export const RELAY_UP_RULES = `Pass it on to the customer. A supplier has written about a PO or style. When the message reports something the customer must know (a delay or a new date for ex-factory or shipment, a failed test, shade or inspection, a change to what is made, a sample sent or late), the reply to the supplier is half the work: in this same run queue ONE short update to that PO's or style's customer, in a second queue_draft call.
- Assess it first: read the order and set the news against what the customer holds (the ETD, the in-store or delivery date, what they have approved). Say what it changes for them.
- Write it as the supplier's reported position, never our promise ("the factory now reports ex-factory on 11 February, one week later than planned"), with what we are doing about it only where the record shows it. No factory name, cost, price or margin.
- Whether we accept the new date, pay for a recovery or offer airfreight is a person's decision: name it in the impact line. It is never a reason to leave the customer untold: the update is still queued, and the person who approves it decides when it goes.
- When nothing in the message matters to the customer (a routine acknowledgement, a detail of the factory's own work), write none and say so in your final summary.`;

export const HEAD_NEEDED = 'NEEDED BEFORE WE CAN START THE SAMPLE', HEAD_DECIDED = 'HOW WE WILL PROCEED UNLESS YOU ADVISE OTHERWISE';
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
    ? `${HEAD_NEEDED}\n\n${num(first, 0)}${rest.length ? `\n\n${HEAD_DECIDED}\n\n${num(rest, first.length)}` : ''}`
    : num(rest, 0);
  const need = first.length ? ` We need your answer on ${first.length === 1 ? 'one point' : `${first.length} points`} before we can start; ${first.length === 1 ? 'it is' : 'they are'} listed first.` : '';
  const close = first.length ? `We will start the sample as soon as we have your answer on the ${first.length === 1 ? 'point' : 'points'} listed first, and we are glad to talk any of this through.` : 'Nothing here stops us starting the sample, and we are glad to talk any of it through.';
  if (proposed) return `${head}\n\nThank you for the brief. To move it to a first sample we have developed it into a proposed tech pack, so that you and the factory work from one reference.${need} In short:\n\n${proposalSummary(proposed)}\n\nEverything you gave us is kept as you wrote it. Below is what we ${first.length ? 'need from you and what we ' : ''}filled in; we will work to it unless you tell us otherwise:\n\n${points}\n\n${close}`;
  return `${head}\n\nThank you for the tech pack. We have been through it.${need}${rest.length ? ` ${first.length ? 'For the rest, this' : 'This'} is how we will proceed unless you advise otherwise.` : ''}\n\n${points}\n\n${close}`;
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
