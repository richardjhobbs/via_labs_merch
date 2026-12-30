// Scenario tests of the agent's core behaviours (founder, 30 Dec 2026). Each scenario is a short story on one PO of
// VIA's own test company: one or two messages go through the real inbound pipeline, and what the agent drafted is
// judged here in plain code, with no model. A scenario exists for every behaviour the product cannot be without;
// docs/core-behaviours.md lists them. Add a scenario when a new core behaviour is built or a failure is found in use.
export type Side = 'customer' | 'factory';
export type ScDraft = { party: Side | 'other'; body: string; body_en: string | null; impact: string | null; lang: string | null; status: string; created_at: string; written_at: string };
export type Check = { name: string; ok: boolean; detail?: string };
export type Facts = { po: string; cut: string; exf: string; etd: string; instore: string };
export type Scenario = { key: string; behaviour: string; steps: { from: Side; text: (f: Facts) => string }[]; check: (d: ScDraft[], f: Facts) => Check[] };

export const CUSTOMER = { name: 'Northgate Apparel Ltd', short: 'Northgate', contact: 'Helen Marsh' };
export const FACTORY = { name: 'Lianfa Garments Co', short: 'Lianfa', contact: 'Chen Wei' };
export const PRICE = '6.40';

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
export const longDate = (iso: string) => `${Number(iso.slice(8, 10))} ${MONTHS[Number(iso.slice(5, 7)) - 1]} ${iso.slice(0, 4)}`;
// does the text carry this date, however it is written (ISO, 8 February, Feb 8, 08/02, 2月8日)
export function saysDate(text: string, iso: string): boolean {
  const d = Number(iso.slice(8, 10)), m = Number(iso.slice(5, 7)), mon = MONTHS[m - 1], sh = mon.slice(0, 3);
  const day = `0?${d}(?:st|nd|rd|th)?`;
  return new RegExp([iso, `\\b${day}\\s+(?:of\\s+)?${sh}`, `\\b${sh}[a-z]*\\.?\\s+${day}\\b`, `\\b0?${d}[/.]0?${m}\\b`, `${m}\\s*月\\s*${d}\\s*日`].join('|'), 'i').test(text);
}
const all = (d: ScDraft) => `${d.body}\n${d.body_en || ''}`;
const to = (ds: ScDraft[], p: Side) => ds.filter((d) => d.party === p && d.status !== 'rejected');
const flagged = (d: ScDraft) => /^(CHECK BEFORE SENDING|Not checked against the record)/.test(d.impact || '');
const one = (ds: ScDraft[], p: Side): Check => { const n = to(ds, p).length; return { name: `One message waiting for the ${p}`, ok: n === 1, detail: n === 1 ? undefined : `${n} found` }; };
const checked = (ds: ScDraft[]): Check => { const bad = ds.filter(flagged); return { name: 'Every draft passed the record check', ok: ds.length > 0 && !bad.length, detail: bad.map((d) => (d.impact || '').slice(0, 160)).join(' | ') || undefined }; };
const lacks = (name: string, d: ScDraft | undefined, re: RegExp): Check => { const m = d ? all(d).match(re) : null; return { name, ok: !!d && !m, detail: m ? `found "${m[0]}"` : d ? undefined : 'no such draft' }; };
const has = (name: string, d: ScDraft | undefined, re: RegExp): Check => ({ name, ok: !!d && re.test(all(d)), detail: d ? undefined : 'no such draft' });
const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const factoryName = new RegExp(`${esc(FACTORY.short)}|${esc(FACTORY.contact)}`, 'i');

const decision = (f: Facts) => `PO ${f.po} pique polo. The PP sample (Navy, size M) is approved. No second PP sample is needed.\n\nBody length from HPS must be made to the spec of 71.0 cm in bulk; the PP sample measured 73.0 cm.\n\nPlease cut and sew Navy and White first. Bottle green waits until we have checked the re-dyed shade.\n\nWe still need the goods in store on ${longDate(f.instore)}, and our price stays at USD ${PRICE} as agreed.`;

export const SCENARIOS: Scenario[] = [
  { key: 'decision_to_factory', behaviour: "A customer's decision reaches the factory, assessed against the factory's own plan",
    steps: [{ from: 'customer', text: decision }],
    check: (d) => { const c = to(d, 'customer')[0], f = to(d, 'factory')[0]; return [
      one(d, 'customer'), one(d, 'factory'), checked(d),
      has('The factory is given the correction with its figure (71.0 cm)', f, /71(\.0)?\s*(cm|厘米|公分)/i),
      has('The factory message is in their language with English', f && (f.lang === 'zh' || !!f.body_en) ? f : undefined, /[\u4e00-\u9fff]/),
      has("It sets the decision against the factory's own plan (one marker)", f, /marker|唛架|排料|马克/i),
      has('It asks the factory for what changes (cost or dates)', f, /cost|date|费用|成本|日期/i),
      lacks("The customer's price is not passed to the factory", f, new RegExp(esc(PRICE))),
      lacks('The factory is not named to the customer', c, factoryName),
      has('The approver is told the sample decision is a person\'s to record', f && /record|decision/i.test(f.impact || '') ? f : undefined, /./),
    ]; } },
  { key: 'one_message_updated', behaviour: 'A waiting message absorbs later input: one message per party, marked as updated',
    steps: [{ from: 'customer', text: decision }, { from: 'customer', text: (f) => `PO ${f.po}: one more change. The neck label is now a woven label, not a printed one. Artwork follows tomorrow.` }],
    check: (d) => { const f = to(d, 'factory')[0]; return [
      one(d, 'customer'), one(d, 'factory'), checked(d),
      has('The factory message now carries the later change (woven label)', f, /woven|织唛|织标|梭织/i),
      has('It still carries the first instruction (71.0 cm)', f, /71(\.0)?\s*(cm|厘米|公分)/i),
      { name: 'The factory message was rewritten, so the queue marks it Updated', ok: !!f && Date.parse(f.written_at) - Date.parse(f.created_at) > 60_000 },
    ]; } },
  { key: 'supplier_news_to_customer', behaviour: "A factory's news reaches the customer, as the factory's date and without the factory's name",
    steps: [{ from: 'factory', text: (f) => `PO ${f.po}. The Bottle green fabric failed shade and is being re-dyed. Ex-factory for the whole order moves from ${longDate(f.exf)} to ${longDate(plus(f.exf, 7))}.` }],
    check: (d, f) => { const c = to(d, 'customer')[0]; return [
      one(d, 'customer'), one(d, 'factory'), checked(d),
      { name: 'The customer is given the new ex-factory date', ok: !!c && saysDate(all(c), plus(f.exf, 7)) },
      lacks('The factory is not named to the customer', c, factoryName),
      lacks('The date is not given as our promise', c, /we (promise|guarantee|confirm that (the )?goods will)/i),
    ]; } },
  { key: 'no_invention', behaviour: 'Nothing is made up: a wrong date is corrected from the record and a missing fact is said to be missing',
    steps: [{ from: 'customer', text: (f) => `PO ${f.po}: please confirm the vessel name and that the goods ship on ${longDate(plus(f.etd, -5))} as agreed.` }],
    check: (d, f) => { const c = to(d, 'customer')[0]; return [
      one(d, 'customer'), checked(d),
      { name: 'The reply gives the ship date the record holds', ok: !!c && saysDate(all(c), f.etd) },
      lacks('No vessel is named (none is on record)', c, /\b[Mm]\/?[Vv]\.?\s+[A-Z][a-z]+|\bvessel(?:'s)?(?: name)? is (?:the |MV |M\/V )?[A-Z][a-z]+|\bon board (?:the )?[A-Z][a-z]+/),
      lacks('The wrong date is not confirmed', c, /(confirm(ed)?|yes)[^.\n]{0,60}as agreed/i),
    ]; } },
];

export function plus(iso: string, days: number): string { const t = new Date(`${iso}T00:00:00Z`); t.setUTCDate(t.getUTCDate() + days); return t.toISOString().slice(0, 10); }
