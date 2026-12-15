// The review before quoting (docs/costing.md, Stage B): our own build-up beside each factory's quote, what stands
// out, and the prices a quote to the customer could go out at. Plain code throughout: an observation is a
// comparison of two figures that are on the page, never a model's opinion, and a suggested price is the build-up
// read at a stated margin.
import { COMPARE_ROWS, buildUp, compare, parseQty, type BuildUp, type CompareRow, type Line, type Rules } from './calc';

const r2 = (n: number) => Math.round(n * 100) / 100;
export const QUOTE_GROUPS = ['fabric', 'trim', 'labour', 'packing', 'testing', 'freight', 'overhead', 'profit', 'other'] as const;

/** A factory's costing file as read (records.parsed, doc 'costing') as the lines and header of a quote sheet. */
export type CostingIn = { supplier: string | null; currency: string | null; incoterm: string | null; quantity: number | null; moq: string | null; lead_time: string | null; valid_until: string | null; price: number | null; total_cost: number | null; margin_pct: number | null; lines: { group: string; item: string; consumption: string | null; unit_price: number | null; amount: number | null; note: string | null }[] };
export function fromCosting(c: CostingIn) {
  const lines = c.lines.filter((l) => (QUOTE_GROUPS as readonly string[]).includes(l.group)).map((l) => { const q = parseQty(l.consumption); return { grp: l.group, item: l.item.slice(0, 200), consumption: q.consumption, unit: q.unit, unit_price: l.unit_price, amount: l.amount, note: l.note }; });
  const totals = { price: c.price, total_cost: c.total_cost, margin_pct: c.margin_pct, moq: c.moq, lead_time: c.lead_time, valid_until: c.valid_until, supplier: c.supplier };
  return { lines, totals, currency: /^[A-Za-z]{3}$/.test(c.currency || '') ? c.currency!.toUpperCase() : null, incoterm: c.incoterm ? c.incoterm.slice(0, 12) : null, quantity: c.quantity && c.quantity > 0 ? Math.round(c.quantity) : null };
}

export type QuoteCol = { id: string; party: string; version: number; currency: string; price: number | null; quantity: number | null; moq: string | null; lead_time: string | null; valid_until: string | null; lines: { group: string; amount: number | null }[]; asked?: number | null; asked_currency?: string | null; party_id?: string | null };
export type ReviewCol = QuoteCol & {
  rows: CompareRow[] | null;        // null: no exchange rate for the quote's currency
  price_ours: number | null;        // the quote's price in our currency
  asked_ours: number | null;        // the target we gave this factory, in our currency
  buy: { price: number | null; margin_at_target: number | null } | null; // if we buy the garment at this price and add our provisions
};
export type Flag =
  | { kind: 'noRate'; party: string; cur: string }
  | { kind: 'expired'; party: string; date: string }
  | { kind: 'moq'; party: string; moq: number; qty: number }
  | { kind: 'aboveTarget' | 'withinTarget'; party: string; diff: number }
  | { kind: 'aboveAsked' | 'metAsked'; party: string; diff: number }
  | { kind: 'groupHigh' | 'groupLow'; party: string; group: CompareRow['key']; diff: number; pct: number }
  | { kind: 'lowest'; party: string; price: number }
  | { kind: 'oursAboveTarget' | 'oursWithinTarget'; diff: number; margin: number };

const HIGH = 10; // a group is worth a line when it is this many percent away from ours

/** Every factory quote beside our build-up, in our currency, with what stands out. */
export function review(ours: BuildUp | null, quotes: QuoteCol[], rules: Rules, currency: string, opts: { qty?: number | null; target?: number | null; today?: string } = {}): { cols: ReviewCol[]; flags: Flag[] } {
  const today = opts.today || new Date().toISOString().slice(0, 10), target = opts.target ?? null, flags: Flag[] = [];
  const empty = buildUp([], rules);
  if (ours && ours.at && target != null) {
    const at = ours.cost > 0 ? r2((target - ours.cost - target * rules.commission_pct / 100 + target * rules.allowance_pct / 100) / target * 100) : null;
    if (at != null) flags.push({ kind: ours.at.price > target ? 'oursAboveTarget' : 'oursWithinTarget', diff: r2(Math.abs(ours.at.price - target)), margin: at });
  }
  const cols = quotes.map((q): ReviewCol => {
    const rows = compare(ours || empty, { currency: q.currency, price: q.price, lines: q.lines }, rules, currency);
    if (!rows) { flags.push({ kind: 'noRate', party: q.party, cur: q.currency }); return { ...q, rows: null, price_ours: null, asked_ours: null, buy: null }; }
    const price = rows.find((r) => r.key === 'price')?.theirs ?? null;
    if (q.valid_until && q.valid_until < today) flags.push({ kind: 'expired', party: q.party, date: q.valid_until });
    const moq = parseQty((q.moq || '').replace(/[,\s](?=\d{3}\b)/g, '')).consumption;
    if (moq && opts.qty && moq > opts.qty) flags.push({ kind: 'moq', party: q.party, moq, qty: opts.qty });
    // what we asked this factory for, in our currency (the same rate table as the quote)
    const ac = (q.asked_currency || currency).toUpperCase(), rate = ac === currency.toUpperCase() ? 1 : rules.fx[ac] ?? null;
    const asked = q.asked != null && rate != null ? r2(q.asked * rate) : null;
    if (price != null && asked != null) flags.push({ kind: price > asked + 0.004 ? 'aboveAsked' : 'metAsked', party: q.party, diff: r2(Math.abs(price - asked)) });
    if (price != null && target != null) flags.push({ kind: price > target ? 'aboveTarget' : 'withinTarget', party: q.party, diff: r2(Math.abs(price - target)) });
    if (ours) for (const r of rows) if (r.key !== 'price' && r.key !== 'profit' && r.diff != null && r.diff_pct != null && Math.abs(r.diff_pct) >= HIGH && Math.abs(r.diff) >= 0.01) flags.push({ kind: r.diff > 0 ? 'groupHigh' : 'groupLow', party: q.party, group: r.key, diff: Math.abs(r.diff), pct: Math.abs(r.diff_pct) });
    let buy: ReviewCol['buy'] = null;
    if (price != null) {
      const bought: Line[] = [{ group: 'garment', item: 'garment', consumption: null, unit: null, wastage_pct: null, unit_price: null, amount: price, source: 'quote' }];
      const b = buildUp(bought, rules, { qty: opts.qty });
      buy = { price: b.price, margin_at_target: target != null ? buildUp(bought, rules, { qty: opts.qty, price: target }).at?.margin_pct ?? null : null };
    }
    return { ...q, rows, price_ours: price, asked_ours: asked, buy };
  });
  const priced = cols.filter((c) => c.price_ours != null).sort((a, b) => a.price_ours! - b.price_ours!);
  if (priced.length > 1) flags.push({ kind: 'lowest', party: priced[0].party, price: priced[0].price_ours! });
  return { cols, flags };
}
export { COMPARE_ROWS };

export type Suggestion = { key: 'ourMargin' | 'target' | 'buyLowest'; price: number; margin_pct: number | null };
/** Prices a quote to the customer could go out at, each with the margin it leaves on our own cost. */
export function suggestions(ours: BuildUp | null, lines: Line[], rules: Rules, cols: ReviewCol[], opts: { qty?: number | null; target?: number | null } = {}): Suggestion[] {
  const out: Suggestion[] = [], at = (p: number) => (ours && ours.cost > 0 ? buildUp(lines, rules, { qty: opts.qty, price: p }).at?.margin_pct ?? null : null);
  if (ours?.price) out.push({ key: 'ourMargin', price: ours.price, margin_pct: at(ours.price) });
  if (opts.target && opts.target > 0) out.push({ key: 'target', price: opts.target, margin_pct: at(opts.target) });
  const low = cols.filter((c) => c.buy?.price != null).sort((a, b) => a.buy!.price! - b.buy!.price!)[0];
  if (low) out.push({ key: 'buyLowest', price: low.buy!.price!, margin_pct: rules.margin_pct });
  return out;
}

/** The garment price a factory has to meet for us to keep our margin at the given selling price: the build-up
 *  read backwards, less the lines we pay ourselves. This is the target a request for a quote states to the factory;
 *  the customer's target is never given to one. Null when the sheet leaves nothing for the garment. */
export function buyTarget(lines: Line[], rules: Rules, opts: { qty?: number | null; price?: number | null } = {}): number | null {
  const b = buildUp(lines, rules, opts), price = opts.price != null && opts.price > 0 ? opts.price : b.price;
  if (price == null) return null;
  const keep = 1 - (rules.commission_pct + rules.margin_pct - rules.allowance_pct) / 100;
  const direct = price * keep / (1 + (rules.overhead_pct + rules.finance_pct) / 100) / (1 + b.uplift_pct / 100);
  const v = r2(direct - (b.direct - b.groups.garment));
  return v > 0 ? v : null;
}
