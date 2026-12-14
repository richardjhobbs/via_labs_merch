// Costing arithmetic (docs/costing.md): every figure on a cost sheet is worked out here, in plain code. No model
// call computes a cost, a margin or a price. One build-up serves a factory (materials, CM from minutes, its own
// provisions) and a trading company or buying office (the factory's garment price as one bought line, then its
// own provisions): the lines differ, the sums do not.
//
//   direct cost  = the lines (consumption x (1 + wastage) x unit price, or the amount as stated)
//   small-order uplift = direct cost x the uplift of the volume break the quantity falls in
//   overhead, finance = percentages of direct cost with the uplift
//   cost         = direct cost + uplift + overhead + finance
//   price        = cost / (1 - commission - margin + export allowance), all three percentages of the selling price
//
// Margin is on the selling price, the way a merchandiser quotes it. An export allowance (duty drawback, export
// rebate) is money back on the selling price, so it lowers the price needed for the same margin.

export const GROUPS = ['fabric', 'trim', 'labour', 'packing', 'testing', 'freight', 'garment', 'other'] as const;
export type Group = (typeof GROUPS)[number];
export const LINE_SOURCES = ['bom', 'rule', 'quote', 'library', 'manual'] as const;
export type LineSource = (typeof LINE_SOURCES)[number];

export type Line = {
  group: Group; item: string;
  consumption: number | null; unit: string | null; wastage_pct: number | null; unit_price: number | null;
  amount: number | null; // per piece, as stated, used when consumption and unit price are not both given
  source: LineSource; material_id?: string | null; note?: string | null;
};
export type Break = { from: number; uplift_pct: number };
export type Rules = {
  minute_cost: number | null;      // what one sewing minute costs the factory, in the sheet's currency
  efficiency_pct: number | null;   // line efficiency: 60 means a 10 minute garment takes 16.7 minutes
  wastage_fabric_pct: number; wastage_trim_pct: number;
  overhead_pct: number; finance_pct: number;                       // of direct cost
  commission_pct: number; margin_pct: number; allowance_pct: number; // of the selling price
  breaks: Break[];                 // small-order uplift on direct cost by order quantity
  fx: Record<string, number>;      // 1 unit of that currency in the sheet's currency, entered by a person
};
export const DEFAULT_RULES: Rules = { minute_cost: null, efficiency_pct: null, wastage_fabric_pct: 3, wastage_trim_pct: 2, overhead_pct: 0, finance_pct: 0, commission_pct: 0, margin_pct: 0, allowance_pct: 0, breaks: [], fx: {} };

const r4 = (n: number) => Math.round(n * 10000) / 10000;
const r2 = (n: number) => Math.round(n * 100) / 100;
const pct = (v: unknown, max = 95) => { const n = Number(v); return Number.isFinite(n) && n >= 0 ? Math.min(n, max) : 0; };
const pos = (v: unknown) => { const n = Number(v); return Number.isFinite(n) && n > 0 ? n : null; };

/** Rules from anything stored or typed: unknown keys dropped, every number bounded. */
export function cleanRules(v: unknown, base: Rules = DEFAULT_RULES): Rules {
  const o = (v && typeof v === 'object' ? v : {}) as Record<string, unknown>;
  const has = (k: string) => o[k] !== undefined && o[k] !== null && o[k] !== '';
  const breaks = Array.isArray(o.breaks) ? (o.breaks as unknown[]).map((b) => { const x = (b || {}) as Record<string, unknown>; return { from: Math.max(0, Math.round(Number(x.from) || 0)), uplift_pct: pct(x.uplift_pct, 200) }; }).filter((b) => b.uplift_pct > 0 || b.from > 0).sort((a, b) => a.from - b.from).slice(0, 8) : base.breaks;
  const fx: Record<string, number> = {};
  if (o.fx && typeof o.fx === 'object') for (const [k, x] of Object.entries(o.fx as Record<string, unknown>)) { const c = k.trim().toUpperCase(), n = pos(x); if (/^[A-Z]{3}$/.test(c) && n) fx[c] = n; }
  return {
    minute_cost: has('minute_cost') ? pos(o.minute_cost) : base.minute_cost,
    efficiency_pct: has('efficiency_pct') ? (pos(o.efficiency_pct) ? Math.min(Number(o.efficiency_pct), 100) : null) : base.efficiency_pct,
    wastage_fabric_pct: has('wastage_fabric_pct') ? pct(o.wastage_fabric_pct, 50) : base.wastage_fabric_pct,
    wastage_trim_pct: has('wastage_trim_pct') ? pct(o.wastage_trim_pct, 50) : base.wastage_trim_pct,
    overhead_pct: has('overhead_pct') ? pct(o.overhead_pct, 100) : base.overhead_pct,
    finance_pct: has('finance_pct') ? pct(o.finance_pct, 50) : base.finance_pct,
    commission_pct: has('commission_pct') ? pct(o.commission_pct, 50) : base.commission_pct,
    margin_pct: has('margin_pct') ? pct(o.margin_pct, 80) : base.margin_pct,
    allowance_pct: has('allowance_pct') ? pct(o.allowance_pct, 30) : base.allowance_pct,
    breaks, fx: o.fx && typeof o.fx === 'object' ? fx : base.fx,
  };
}

/** What a line costs per piece: worked out when consumption and unit price are both given, else as stated. */
export function lineAmount(l: Pick<Line, 'consumption' | 'unit_price' | 'wastage_pct' | 'amount'>): number | null {
  if (l.consumption != null && l.unit_price != null) return r4(l.consumption * (1 + (l.wastage_pct || 0) / 100) * l.unit_price);
  return l.amount != null ? r4(l.amount) : null;
}

/** Cut and make from the standard minutes: SAM x minute cost / efficiency. Null when the company has no minute cost. */
export function cmLine(sam: number | null, rules: Rules): Line | null {
  if (!sam || sam <= 0 || !rules.minute_cost) return null;
  const eff = rules.efficiency_pct && rules.efficiency_pct > 0 ? rules.efficiency_pct : 100;
  return { group: 'labour', item: 'CM', consumption: sam, unit: 'min', wastage_pct: null, unit_price: r4(rules.minute_cost / (eff / 100)), amount: null, source: 'rule', note: `${sam} min at ${rules.minute_cost} a minute, ${eff}% efficiency` };
}

/** The uplift of the break the quantity falls in: the highest break whose "from" is at or below it. */
export function upliftAt(breaks: Break[], qty: number | null): number {
  if (qty == null || !breaks.length) return 0;
  let u = 0;
  for (const b of [...breaks].sort((a, c) => a.from - c.from)) if (qty >= b.from) u = b.uplift_pct;
  return u;
}

export type BuildUp = {
  groups: Record<Group, number>; direct: number; uplift_pct: number; uplift: number; overhead: number; finance: number; cost: number;
  price: number | null;        // the price that gives the rules' margin; null when the percentages leave nothing
  at: { price: number; commission: number; allowance: number; profit: number; margin_pct: number } | null; // read at a given price
  unpriced: number;            // lines with no amount: the sums are short by these
};

/** The whole build-up. `price` given (a target, a factory quote, an agreed price) reads the margin at that price. */
export function buildUp(lines: Line[], rules: Rules, opts: { qty?: number | null; price?: number | null } = {}): BuildUp {
  const groups = Object.fromEntries(GROUPS.map((g) => [g, 0])) as Record<Group, number>;
  let unpriced = 0;
  for (const l of lines) { const a = lineAmount(l); if (a == null) unpriced++; else groups[l.group] = r4(groups[l.group] + a); }
  const direct = r4(GROUPS.reduce((s, g) => s + groups[g], 0));
  const uplift_pct = upliftAt(rules.breaks, opts.qty ?? null), uplift = r4(direct * uplift_pct / 100);
  const base = direct + uplift;
  const overhead = r4(base * rules.overhead_pct / 100), finance = r4(base * rules.finance_pct / 100);
  const cost = r4(base + overhead + finance);
  const keep = 1 - (rules.commission_pct + rules.margin_pct - rules.allowance_pct) / 100;
  const price = keep > 0.02 && cost > 0 ? r2(cost / keep) : null;
  const p = opts.price != null && opts.price > 0 ? opts.price : price;
  let at: BuildUp['at'] = null;
  if (p != null) {
    const commission = r4(p * rules.commission_pct / 100), allowance = r4(p * rules.allowance_pct / 100), profit = r4(p - cost - commission + allowance);
    at = { price: p, commission, allowance, profit, margin_pct: r2(profit / p * 100) };
  }
  return { groups, direct, uplift_pct, uplift, overhead, finance, cost, price, at, unpriced };
}

/** The same sheet at each volume break, and at the sheet's own quantity: cost, price for the margin, margin at a fixed price. */
export function scenarios(lines: Line[], rules: Rules, opts: { qty?: number | null; price?: number | null } = {}) {
  const qs = new Set<number>(rules.breaks.map((b) => b.from).filter((q) => q > 0));
  if (opts.qty && opts.qty > 0) qs.add(opts.qty);
  return [...qs].sort((a, b) => a - b).map((qty) => { const b = buildUp(lines, rules, { qty, price: opts.price }); return { qty, uplift_pct: b.uplift_pct, cost: b.cost, price: b.price, margin_at_price: opts.price ? b.at?.margin_pct ?? null : null }; });
}

/** "1.45 m", "2 pcs", "0,35 kg", "1" as a number and a unit. */
export function parseQty(v: string | null | undefined): { consumption: number | null; unit: string | null } {
  const m = String(v || '').trim().match(/^(\d+(?:[.,]\d+)?)\s*(.*)$/);
  if (!m) return { consumption: null, unit: null };
  const n = Number(m[1].replace(',', '.'));
  return { consumption: Number.isFinite(n) && n > 0 ? n : null, unit: m[2].trim().slice(0, 12) || null };
}

const KIND_GROUP: Record<string, Group> = { fabric: 'fabric', trim: 'trim', label: 'trim', thread: 'trim', packaging: 'packing', other: 'other' };
export type MaterialIn = { id: string; kind: string; item: string; placement?: string | null; qty: string | null; price: number | null; currency: string | null; status: string; supplier_name?: string | null };

/** Cost lines from the style's materials (the BOM with the prices people entered). A rejected or unneeded line is
 *  left out; a price in another currency is converted only with a rate the company entered, else left unpriced. */
export function fromMaterials(materials: MaterialIn[], rules: Rules, currency: string): Line[] {
  const cur = currency.toUpperCase();
  return materials.filter((m) => !['rejected', 'not_needed'].includes(m.status)).map((m) => {
    const group = KIND_GROUP[m.kind] || 'other', q = parseQty(m.qty), mc = (m.currency || cur).toUpperCase();
    const rate = mc === cur ? 1 : rules.fx[mc] || null;
    const unit_price = m.price != null && rate ? r4(m.price * rate) : null;
    const note = m.price == null ? null : !rate ? `priced ${mc} ${m.price}: no rate for ${mc}` : mc !== cur ? `${mc} ${m.price} at ${rate}` : null;
    return { group, item: [m.item, m.placement].filter(Boolean).join(', ').slice(0, 200), consumption: q.consumption, unit: q.unit, wastage_pct: group === 'fabric' ? rules.wastage_fabric_pct : group === 'trim' ? rules.wastage_trim_pct : null, unit_price, amount: null, source: 'bom' as const, material_id: m.id, note };
  });
}

// ---- beside the factory's quote
export const COMPARE_ROWS = ['fabric', 'trim', 'labour', 'packing', 'testing', 'freight', 'overhead', 'profit', 'other', 'price'] as const;
export type CompareRow = { key: (typeof COMPARE_ROWS)[number]; ours: number | null; theirs: number | null; diff: number | null; diff_pct: number | null };
export type QuoteIn = { currency: string | null; price: number | null; lines: { group: string; amount: number | null }[] };

/** Our build-up beside a factory's quote, group by group, in our currency. Null when the quote's currency cannot be
 *  converted. Our overhead row carries overhead, finance and the small-order uplift; our profit row the profit at our price. */
export function compare(ours: BuildUp, quote: QuoteIn, rules: Rules, currency: string): CompareRow[] | null {
  const qc = (quote.currency || currency).toUpperCase(), rate = qc === currency.toUpperCase() ? 1 : rules.fx[qc] || null;
  if (!rate) return null;
  const sum = (g: string[]) => { const xs = quote.lines.filter((l) => g.includes(l.group) && l.amount != null); return xs.length ? r4(xs.reduce((a, l) => a + (l.amount || 0), 0) * rate) : null; };
  const mine: Record<CompareRow['key'], number | null> = {
    fabric: ours.groups.fabric, trim: ours.groups.trim, labour: ours.groups.labour, packing: ours.groups.packing, testing: ours.groups.testing, freight: ours.groups.freight,
    overhead: r4(ours.overhead + ours.finance + ours.uplift), profit: ours.at ? ours.at.profit : null, other: r4(ours.groups.other + ours.groups.garment), price: ours.at ? ours.at.price : null,
  };
  return COMPARE_ROWS.map((key) => {
    const theirs = key === 'price' ? (quote.price != null ? r4(quote.price * rate) : null) : sum([key]);
    const o = mine[key] || null, diff = o != null && theirs != null ? r4(theirs - o) : null;
    return { key, ours: o, theirs, diff, diff_pct: diff != null && o ? r2(diff / o * 100) : null };
  }).filter((r) => r.ours != null || r.theirs != null);
}
