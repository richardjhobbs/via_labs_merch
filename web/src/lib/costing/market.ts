// Costing Stage D (docs/costing.md): market references and the arguments of a counter. Plain code throughout.
// A market reference is a public or licensed figure VIA Labs entered with its date and source; nothing here is
// worked out from any company's quotes, sheets or library. A counter's points are comparisons of figures that are
// already on the review page: what we asked this factory for, this factory's own earlier figures, and published
// references. Never our cost, our margin, another factory's price or the customer's target.

export const MARKET_KINDS = ['fibre', 'yarn', 'fabric', 'wage', 'fx', 'freight', 'energy', 'duty', 'note'] as const;
export type MarketKind = (typeof MARKET_KINDS)[number];
/** Kinds whose fall is an argument for a lower garment price. */
export const COST_KINDS: readonly string[] = ['fibre', 'yarn', 'fabric', 'freight', 'energy'];

export type MarketRow = { id: string; series: string; kind: MarketKind; name: string; region: string | null; unit: string | null; currency: string | null; value: number | null; note: string | null; match: string[]; as_of: string; source: string; source_url: string | null; licence: string; status: 'draft' | 'published' | 'withdrawn' };
export type Series = { series: string; kind: MarketKind; name: string; region: string | null; unit: string | null; currency: string | null; match: string[]; latest: MarketRow; prev: MarketRow | null; change_pct: number | null; rows: MarketRow[] };

const r1 = (n: number) => Math.round(n * 10) / 10;
const r2 = (n: number) => Math.round(n * 100) / 100;

/** Rows grouped into series, newest first, each with its move against the figure before it. */
export function seriesOf(rows: MarketRow[]): Series[] {
  const by = new Map<string, MarketRow[]>();
  for (const r of rows) by.set(r.series, [...(by.get(r.series) || []), r]);
  return [...by.values()].map((list) => {
    const s = [...list].sort((a, b) => (a.as_of < b.as_of ? 1 : a.as_of > b.as_of ? -1 : 0)), latest = s[0];
    const prev = s.slice(1).find((x) => x.value != null && x.unit === latest.unit && x.currency === latest.currency) || null;
    const change = latest.value != null && prev?.value != null && prev.value !== 0 ? r1((latest.value - prev.value) / Math.abs(prev.value) * 100) : null;
    return { series: latest.series, kind: latest.kind, name: latest.name, region: latest.region, unit: latest.unit, currency: latest.currency, match: latest.match || [], latest, prev, change_pct: change, rows: s };
  }).sort((a, b) => a.kind.localeCompare(b.kind) || a.name.localeCompare(b.name));
}

const words = (s: string) => s.toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length > 2);

/** The series that bear on one style: a material series by the words of its materials, a country series by the
 *  countries of the factories quoting, an exchange rate by the currencies on the page. */
export function relevant(all: Series[], ctx: { countries: string[]; currencies: string[]; materials: string[] }): Series[] {
  const cs = new Set(ctx.countries.filter(Boolean).map((c) => c.toUpperCase())), cur = new Set(ctx.currencies.filter(Boolean).map((c) => c.toUpperCase()));
  const mat = new Set(ctx.materials.flatMap(words));
  return all.filter((s) => {
    const here = !s.region || cs.has(s.region);
    if (s.kind === 'fx') return !!s.currency && cur.has(s.currency) && cur.size > 1;
    if (s.kind === 'fibre' || s.kind === 'yarn' || s.kind === 'fabric') { const keys = s.match.length ? s.match.flatMap(words) : words(s.name); return here && keys.some((k) => mat.has(k)); }
    if (s.kind === 'freight') return here;
    return !!s.region && cs.has(s.region); // wages, energy, duty and notes are about one country
  });
}

export const figure = (r: MarketRow) => (r.value == null ? '' : `${r.currency ? `${r.currency} ` : ''}${r.value.toLocaleString('en-GB', { maximumFractionDigits: 4 })}${r.unit ? ` ${r.unit}` : ''}`);

export type Point =
  | { key: 'asked'; text: string }
  | { key: 'earlier'; text: string }
  | { key: 'cm'; text: string }
  | { key: `market:${string}`; text: string };

const money = (cur: string, v: number) => `${cur} ${v.toLocaleString('en-GB', { minimumFractionDigits: 2, maximumFractionDigits: 4 })}`;

/** What a counter to one factory can say, each line a fact already on the page. All amounts are in the quote's own
 *  currency, as the factory wrote or was told them. */
export function counterPoints(q: { currency: string; price: number | null; labour: number | null; asked: number | null; asked_currency: string | null; earlier: number | null; cm: { cm: number; currency: string; samples: number } | null }, market: Series[]): Point[] {
  const out: Point[] = [], cur = q.currency.toUpperCase();
  if (q.price != null && q.asked != null && (q.asked_currency || cur).toUpperCase() === cur && q.price > q.asked + 0.004)
    out.push({ key: 'asked', text: `Your price of ${money(cur, q.price)} is ${money(cur, r2(q.price - q.asked))} above the target of ${money(cur, q.asked)} we gave you.` });
  if (q.price != null && q.earlier != null && q.price > q.earlier + 0.004)
    out.push({ key: 'earlier', text: `Your earlier price for this style was ${money(cur, q.earlier)}; this one is ${money(cur, r2(q.price - q.earlier))} higher.` });
  if (q.labour != null && q.cm && q.cm.currency.toUpperCase() === cur && q.labour > q.cm.cm * 1.05)
    out.push({ key: 'cm', text: `Your CM of ${money(cur, q.labour)} on this style is above the ${money(cur, q.cm.cm)} you have quoted us on ${q.cm.samples} comparable styles.` });
  for (const s of market) {
    if (!COST_KINDS.includes(s.kind) || s.change_pct == null || s.change_pct > -1 || !s.prev || s.latest.value == null) continue;
    out.push({ key: `market:${s.series}`, text: `${s.name}${s.region ? ` (${s.region})` : ''} was ${figure(s.latest)} on ${s.latest.as_of}, ${Math.abs(s.change_pct)}% lower than on ${s.prev.as_of} (source: ${s.latest.source}).` });
  }
  return out;
}

/** The counter as the factory reads it. It states our target, never the walk-away. */
export function counterText(a: { code: string; name?: string | null; currency: string; quoted: number | null; counter: number; incoterm?: string | null; points: string[]; replyBy?: string | null; note?: string | null }): string {
  const term = a.incoterm ? ` ${a.incoterm}` : '';
  return [
    `Thank you for your price for style ${a.code}${a.name ? ` ${a.name}` : ''}.`,
    '',
    a.quoted != null ? `Your price: ${money(a.currency, a.quoted)} per piece${term}` : '',
    `Our target: ${money(a.currency, a.counter)} per piece${term}`,
    '',
    ...a.points.map((p) => `- ${p}`),
    a.points.length ? '' : null,
    `Please review and send us your revised price with its breakdown${a.replyBy ? ` by ${a.replyBy}` : ''}.`,
    a.note ? `\n${a.note}` : '',
  ].filter((l): l is string => l != null).filter((l, i, arr) => !(l === '' && (i === 0 || arr[i - 1] === ''))).join('\n').trim();
}

/** Where a factory stands against the limit a person set. The limit itself is never given to the agent. */
export function standing(price: number | null, c: { counter: number; walk_away: number } | null): 'none' | 'met' | 'within' | 'over' {
  if (!c || price == null) return 'none';
  return price <= c.counter + 0.004 ? 'met' : price <= c.walk_away + 0.004 ? 'within' : 'over';
}

const SLUG = /^[a-z0-9][a-z0-9-]{1,59}$/;
/** A row as VIA Labs typed it in the console, cleaned; an error names what is missing. No figure is ever filled in. */
export function cleanRef(f: Record<string, string>): { row: Omit<MarketRow, 'id' | 'status'> } | { error: string } {
  const t = (k: string, max = 200) => (f[k] || '').trim().slice(0, max);
  const series = t('series', 60).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, ''), kind = t('kind') as MarketKind;
  if (!SLUG.test(series)) return { error: 'Give the series a short name (letters, digits, hyphens).' };
  if (!(MARKET_KINDS as readonly string[]).includes(kind)) return { error: 'Choose a kind.' };
  const name = t('name'), source = t('source'), licence = t('licence'), as_of = t('as_of');
  if (!name) return { error: 'Give the reference a name.' };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(as_of)) return { error: 'Give the date the figure is for.' };
  if (as_of > new Date(Date.now() + 86400000).toISOString().slice(0, 10)) return { error: 'The date is in the future.' };
  if (source.length < 2) return { error: 'Name the source: no figure goes in without one.' };
  if (licence.length < 2) return { error: 'Say how we may use it: public, or the licence it is held under.' };
  const region = t('region', 2).toUpperCase(), currency = t('currency', 3).toUpperCase(), raw = t('value', 30).replace(/,/g, '');
  if (region && !/^[A-Z]{2}$/.test(region)) return { error: 'Region is a two-letter country code, or empty for the world.' };
  if (currency && !/^[A-Z]{3}$/.test(currency)) return { error: 'Currency is a three-letter code.' };
  const value = raw === '' ? null : Number(raw), note = t('note', 2000) || null;
  if (value != null && !Number.isFinite(value)) return { error: 'The value is not a number.' };
  if (value == null && !note) return { error: 'Give a value or a note.' };
  const url = t('source_url', 500);
  if (url && !/^https:\/\//i.test(url)) return { error: 'The source link must start with https://' };
  return { row: { series, kind, name, region: region || null, unit: t('unit', 40) || null, currency: currency || null, value, note, match: [...new Set(words(t('match', 300)))].slice(0, 12), as_of, source, source_url: url || null, licence } };
}
