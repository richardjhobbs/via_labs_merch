// Suggestions for the network profile from the company's own work (founder, 21 Dec 2026; docs/public-agent.md,
// "Suggested from your work"). Pure: the database function merch.network_facts() hands over counts, percentiles and
// the free text of categories and compositions; this file maps that text to the profile's own codes and bands and
// keeps only what at least MIN_BASIS POs or styles show. Nothing else leaves: no customer, code, price, date or single
// order, and no free text except a loading port named on MIN_BASIS POs.
import { CATEGORIES, MATERIALS, SEGMENTS, CAPACITY_BANDS, INCOTERMS, type MakerProfile } from './maker-profile';
import type { Draft } from './profile-db';

export const MIN_BASIS = 3;        // POs or styles that must show a value before it is suggested
export const MIN_MONTHS = 3;       // months of orders before a capacity band is suggested
export const MIN_ORDERS = 5;       // POs with a quantity before a smallest typical order is suggested
export const REFRESH_DAYS = 15;    // how often a profile kept fresh is looked at again
export const WINDOW_MONTHS = 24;

type Cat = (typeof CATEGORIES)[number];
type Mat = (typeof MATERIALS)[number];
type Seg = (typeof SEGMENTS)[number];
type Inco = (typeof INCOTERMS)[number];
type Band = (typeof CAPACITY_BANDS)[number];

/** What merch.network_facts() returns. */
export type RawFacts = {
  pos: number; styles: number; customers?: number;
  lines: { t: string; n: number; c?: number }[];
  compositions: { t: string; n: number; c?: number }[];
  markets: { v: string; n: number }[]; incoterms: { v: string; n: number }[]; ports: { v: string; n: number }[];
  qty_p10: number | null; qty_n: number; month_p75: number | null; months_n: number;
  lead_median: number | null; lead_n: number; dev_median: number | null; dev_n: number;
  last_activity: string | null;
};

type Item<T> = { v: T; n: number };
/** What is stored on network_profiles.facts and shown on the page: codes, bands and their basis only. */
export type Facts = {
  window_months: number; pos: number; styles: number;
  categories: Item<Cat>[]; materials: Item<Mat>[]; segments: Item<Seg>[];
  markets: Item<string>[]; incoterms: Item<Inco>[]; ports: Item<string>[];
  moq_per_style?: Item<number>; capacity?: Item<Band> & { months: number };
  bulk_lead_days?: Item<number>; dev_lead_days?: Item<number>;
  last_activity: string | null;
};

const CAT_WORDS: [Cat, RegExp][] = [
  ['tshirts', /\b(tees?|t-?shirts?|t shirts?)\b/],
  ['polos', /\bpolos?\b/],
  ['knit_tops', /\b(tanks?|camis?|camisoles?|henleys?|jersey tops?)\b/],
  ['shirts', /(?<!t-|t )\bshirts?\b|\bovershirts?\b|\boxford\b|\bbutton-?down\b/],
  ['woven_tops', /\bwoven (tops?|shirts?)\b/],
  ['blouses', /\bblouses?\b/],
  ['dresses', /\bdress(es)?\b/],
  ['skirts', /\bskirts?\b/],
  ['trousers', /\b(trousers?|pants?|chinos?|sweatpants?|joggers?|slacks|leggings?)\b/],
  ['denim', /\b(denim|jeans?|selvedge)\b/],
  ['shorts', /\bshorts\b/],
  ['jackets', /\b(jackets?|blazers?|bombers?|harringtons?)\b/],
  ['outerwear', /\b(outerwear|parkas?|coats?|shells?|anoraks?|puffers?|gilets?|raincoats?)\b/],
  ['knitwear', /\b(knitwear|sweaters?|jumpers?|cardigans?|pullovers?|fine-?gauge)\b/],
  ['sweatshirts', /\b(sweatshirts?|hoodies?|crew ?necks?|sweats)\b/],
  ['activewear', /\b(activewear|sportswear|running|trail|hiking|climbing|yoga|training|performance|midlayers?)\b/],
  ['swimwear', /\b(swim\w*|bikinis?|boardshorts?)\b/],
  ['underwear', /\b(underwear|briefs|boxers|bras?|knickers|lingerie)\b/],
  ['sleepwear', /\b(sleepwear|nightwear|pyjamas?|pajamas?|sleepsuits?|nightdress(es)?|robes?)\b/],
  ['kidswear', /\b(kids?|kidswear|child(ren)?|girls?|boys?|junior)\b/],
  ['babywear', /\b(baby|babies|infants?|toddlers?|newborn|rompers?|bodysuits?)\b/],
  ['uniforms', /\b(uniforms?|workwear|scrubs)\b/],
  ['accessories', /\b(scarf|scarves|gloves?|belts?|accessor(y|ies))\b/],
  ['bags', /\b(bags?|totes?|backpacks?)\b/],
  ['headwear', /\b(hats?|caps?|beanies?|headwear)\b/],
  ['socks', /\bsocks?\b/],
  ['footwear', /\b(shoes?|sneakers?|boots?|sandals?|footwear)\b/],
  ['home_textiles', /\b(towels?|bedding|bed sheets?|cushions?|blankets?|throws?)\b/],
];

const SEG_WORDS: [Seg, RegExp][] = [
  ['women', /\b(women'?s?|womenswear|ladies|female)\b/],
  ['men', /\b(men'?s?|menswear|male)\b/],
  ['kids', /\b(kids?|kidswear|child(ren)?|girls?|boys?|junior)\b/],
  ['baby', /\b(baby|babies|infants?|toddlers?|newborn)\b/],
  ['unisex', /\bunisex\b/],
];

/** Fibre and fabric codes named by one composition. A recycled or organic fibre is not also counted as the plain one. */
export function materialsOf(text: string): Mat[] {
  let s = ` ${text.toLowerCase()} `;
  const out = new Set<Mat>();
  const take = (code: Mat, re: RegExp) => { if (re.test(s)) { out.add(code); s = s.replace(new RegExp(re.source, 'g'), ' '); } };
  take('organic_cotton', /organic cotton/);
  take('recycled_cotton', /recycled cotton/);
  take('recycled_polyester', /recycled poly(ester)?\b/);
  take('recycled_nylon', /recycled (nylon|polyamide)/);
  take('cotton', /\bcotton\b/);
  take('polyester', /\bpoly(ester)?\b/);
  take('nylon', /\b(nylon|polyamide)\b/);
  take('cashmere', /\bcashmere\b/);
  take('wool', /\b(wool|merino|lambswool)\b/);
  take('linen', /\b(linen|flax)\b/);
  take('silk', /\bsilk\b/);
  take('lyocell', /\b(lyocell|tencel)\b/);
  take('modal', /\bmodal\b/);
  take('viscose', /\b(viscose|rayon)\b/);
  take('elastane_blends', /\b(elastane|spandex|lycra)\b/);
  take('denim_fabric', /\b(denim|selvedge|\d+(\.\d+)?\s?oz)\b/);
  take('fleece', /\bfleece\b/);
  take('leather', /\bleather\b/);
  take('technical_performance', /\b(\d(\.\d)?l|pu coated|waterproof|membrane|dwr|softshell|ripstop|wicking|uv)\b/);
  return [...out];
}

export const categoriesOf = (text: string): Cat[] => CAT_WORDS.filter(([, re]) => re.test(text.toLowerCase())).map(([c]) => c);
export const segmentsOf = (text: string): Seg[] => SEG_WORDS.filter(([, re]) => re.test(text.toLowerCase())).map(([c]) => c);

function tally<T>(rows: { t: string; n: number }[], of: (t: string) => T[]): Item<T>[] {
  const m = new Map<T, number>();
  for (const r of rows) for (const code of new Set(of(r.t))) m.set(code, (m.get(code) || 0) + r.n);
  return [...m].filter(([, n]) => n >= MIN_BASIS).map(([v, n]) => ({ v, n })).sort((a, b) => b.n - a.n);
}

export function bandOf(perMonth: number): Band {
  return perMonth < 10_000 ? 'under_10k' : perMonth < 50_000 ? '10k_50k' : perMonth < 200_000 ? '50k_200k' : perMonth < 1_000_000 ? '200k_1m' : 'over_1m';
}
const round5 = (d: number) => Math.max(5, Math.round(d / 5) * 5);
const round100 = (q: number) => Math.max(100, Math.round(q / 100) * 100);

/** The suggestions: only codes and bands, only above the thresholds. */
export function toFacts(r: RawFacts): Facts {
  const incos = new Map<Inco, number>();
  for (const x of r.incoterms || []) {
    const code = INCOTERMS.find((c) => new RegExp(`\\b${c}\\b`).test(String(x.v).toUpperCase()));
    if (code) incos.set(code, (incos.get(code) || 0) + x.n);
  }
  const f: Facts = {
    window_months: WINDOW_MONTHS, pos: r.pos || 0, styles: r.styles || 0,
    categories: tally(r.lines || [], categoriesOf),
    materials: tally(r.compositions || [], materialsOf),
    segments: tally(r.lines || [], segmentsOf),
    markets: (r.markets || []).filter((x) => /^[A-Z]{2}$/.test(x.v) && x.n >= MIN_BASIS).map((x) => ({ v: x.v, n: x.n })).sort((a, b) => b.n - a.n).slice(0, 60),
    incoterms: [...incos].filter(([, n]) => n >= MIN_BASIS).map(([v, n]) => ({ v, n })).sort((a, b) => b.n - a.n),
    ports: (r.ports || []).map((x) => ({ v: String(x.v).trim().slice(0, 60), n: x.n })).filter((x) => x.v.length >= 2 && x.n >= MIN_BASIS).sort((a, b) => b.n - a.n).slice(0, 10),
    last_activity: r.last_activity || null,
  };
  if (r.qty_p10 && r.qty_n >= MIN_ORDERS) f.moq_per_style = { v: round100(r.qty_p10), n: r.qty_n };
  if (r.month_p75 && r.months_n >= MIN_MONTHS) f.capacity = { v: bandOf(r.month_p75), n: r.pos, months: r.months_n };
  if (r.lead_median && r.lead_n >= MIN_BASIS) f.bulk_lead_days = { v: Math.min(365, round5(r.lead_median)), n: r.lead_n };
  if (r.dev_median && r.dev_n >= MIN_BASIS) f.dev_lead_days = { v: Math.min(365, round5(r.dev_median)), n: r.dev_n };
  return f;
}

export const LIST_FIELDS = ['categories', 'materials', 'segments', 'markets', 'incoterms', 'ports'] as const;
export const SCALAR_FIELDS = ['moq_per_style', 'capacity', 'bulk_lead_days', 'dev_lead_days'] as const;
export type ListField = (typeof LIST_FIELDS)[number];
export type ScalarField = (typeof SCALAR_FIELDS)[number];
export type SuggestField = ListField | ScalarField;
export const SUGGEST_FIELDS: SuggestField[] = [...LIST_FIELDS, ...SCALAR_FIELDS];

/** What the refresh put in the profile itself (so a person's own values are never taken out) and what they took out. */
export type AutoValues = { lists: Partial<Record<ListField, string[]>>; scalars: Partial<Record<ScalarField, string | number>>; dismissed: string[] };
export const NO_AUTO: AutoValues = { lists: {}, scalars: {}, dismissed: [] };

type Values = { lists: Partial<Record<ListField, string[]>>; scalars: Partial<Record<ScalarField, string | number>> };
export function valuesOf(f: Facts): Values {
  const lists: Values['lists'] = {}, scalars: Values['scalars'] = {};
  for (const k of LIST_FIELDS) if (f[k].length) lists[k] = f[k].map((x) => String(x.v));
  for (const k of SCALAR_FIELDS) { const x = f[k]; if (x) scalars[k] = x.v; }
  return { lists, scalars };
}

/** Fields with something the draft does not hold yet (the page shows only these as suggestions). */
export function newFor(d: Draft, f: Facts): SuggestField[] {
  const v = valuesOf(f);
  const out: SuggestField[] = [];
  for (const k of LIST_FIELDS) if ((v.lists[k] || []).some((x) => !((d[k] as string[] | undefined) || []).includes(x))) out.push(k);
  for (const k of SCALAR_FIELDS) if (v.scalars[k] !== undefined && d[k] === undefined) out.push(k);
  return out;
}

/** A person adds suggestions to the draft: lists are joined, a value is set only where the draft has none. */
export function addToDraft(d: Draft, f: Facts, fields: SuggestField[]): { draft: Draft; added: SuggestField[] } {
  const v = valuesOf(f);
  const out: Draft = { ...d };
  const added: SuggestField[] = [];
  for (const k of fields) {
    if ((LIST_FIELDS as readonly string[]).includes(k)) {
      const lk = k as ListField, cur = (d[lk] as string[] | undefined) || [], more = (v.lists[lk] || []).filter((x) => !cur.includes(x));
      if (more.length) { (out as Record<string, unknown>)[lk] = [...cur, ...more].slice(0, lk === 'ports' ? 10 : 60); added.push(k); }
    } else {
      const sk = k as ScalarField;
      if (v.scalars[sk] !== undefined && d[sk] === undefined) { (out as Record<string, unknown>)[sk] = v.scalars[sk]; added.push(k); }
    }
  }
  return { draft: out, added };
}

/**
 * The refresh. A value the last refresh added and the work no longer shows is taken out; a value the person took out
 * is never put back (dismissed); a value the person set is never changed. Returns what changed, by field.
 */
export function refreshProfile<P extends Draft | MakerProfile>(p: P, prev: AutoValues, f: Facts, removedByPerson: string[] = []): { profile: P; auto: AutoValues; changed: SuggestField[] } {
  const v = valuesOf(f);
  const dismissed = new Set([...prev.dismissed, ...removedByPerson]);
  const out = { ...p } as Record<string, unknown>;
  const auto: AutoValues = { lists: {}, scalars: {}, dismissed: [] };
  const changed: SuggestField[] = [];
  for (const k of LIST_FIELDS) {
    const cur = ((p as Record<string, unknown>)[k] as string[] | undefined) || [];
    const had = prev.lists[k] || [], now = v.lists[k] || [];
    const gone = had.filter((x) => !now.includes(x));
    const base = cur.filter((x) => !gone.includes(x));
    const add = now.filter((x) => !base.includes(x) && !dismissed.has(`${k}:${x}`));
    const next = [...base, ...add].slice(0, k === 'ports' ? 10 : 60);
    const ours = [...had.filter((x) => now.includes(x) && next.includes(x)), ...add.filter((x) => next.includes(x))];
    if (ours.length) auto.lists[k] = [...new Set(ours)];
    if (next.length !== cur.length || next.some((x, i) => x !== cur[i])) { out[k] = next; changed.push(k); }
  }
  for (const k of SCALAR_FIELDS) {
    const cur = (p as Record<string, unknown>)[k] as string | number | undefined;
    const had = prev.scalars[k], now = v.scalars[k];
    const ours = cur === undefined || (had !== undefined && cur === had);
    if (!ours || dismissed.has(`${k}:${now}`)) continue;
    if (now === undefined) { if (cur !== undefined) { delete out[k]; changed.push(k); } continue; }
    auto.scalars[k] = now;
    if (cur !== now) { out[k] = now; changed.push(k); }
  }
  auto.dismissed = [...dismissed].slice(-200);
  return { profile: out as P, auto, changed };
}

/** Values the last refresh added that are no longer in the person's draft: the person took them out. */
export function removedFrom(d: Draft, prev: AutoValues): string[] {
  const out: string[] = [];
  for (const k of LIST_FIELDS) for (const x of prev.lists[k] || []) if (!((d[k] as string[] | undefined) || []).includes(x)) out.push(`${k}:${x}`);
  for (const k of SCALAR_FIELDS) { const had = prev.scalars[k]; if (had !== undefined && d[k] === undefined) out.push(`${k}:${had}`); }
  return out;
}

/** A refresh is due when it is on, REFRESH_DAYS have passed since the last one and the company has worked since. */
export function refreshDue(row: { auto_refresh: boolean; refreshed_at: string | null; auto_refresh_at: string | null; published_at: string | null }, lastActivity: string | null, now = Date.now()) {
  if (!row.auto_refresh || !lastActivity) return false;
  const since = row.refreshed_at || row.published_at || row.auto_refresh_at;
  if (row.refreshed_at && now - new Date(row.refreshed_at).getTime() < REFRESH_DAYS * 86400e3) return false;
  return !since || new Date(lastActivity).getTime() > new Date(since).getTime();
}
