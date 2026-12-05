// Which order does the person mean? Mira gets whatever was said or typed: a PO in any form ("270042",
// "PO 27-0042", "crv 42"), a customer, factory, style, product or quantity, or a mix ("the Corvelle
// Oxford shirts"). Every order of the company is scored; one clear winner is acted on, otherwise the
// closest few go back to her to offer by name. She never answers "can't find" without suggestions.
export type OrderCand = {
  id: string; po: string; style?: string | null; description?: string | null; qty?: number | null; status?: string | null; created_at?: string | null;
  customer?: { id?: string; name: string; short?: string | null } | null; factory?: { name: string } | null;
};
export type Ranked<C extends OrderCand> = { order: C; score: number };

export const poKey = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '');
const words = (s: string | null | undefined) => (s || '').toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').split(/[^a-z0-9]+/).filter(Boolean);
const STOP = new Set(['po', 'pos', 'order', 'orders', 'the', 'a', 'an', 'for', 'of', 'and', 'this', 'that', 'current', 'number', 'no', 'num', 'with', 'from', 'to', 'our', 'my', 'one', 'please', 'purchase', 'ref', 'reference']);

export function scoreOrder(c: OrderCand, said: string): number {
  const k = poKey(said), pk = poKey(c.po), pd = c.po.replace(/\D/g, '');
  const toks = words(said).filter((t) => !STOP.has(t));
  let po = 0;
  if (k && pk === k) po = 100;
  // all digits said, in order ("27 0042", "two seven double-oh four two" after dictation)
  const digits = toks.filter((t) => /^\d+$/.test(t)).join('');
  if (digits.length >= 3 && pd) po = Math.max(po, pd === digits ? 95 : pd.endsWith(digits) ? 85 : pd.includes(digits) ? 65 : 0);
  for (const t of toks) {
    if (t.length >= 3 && pk.endsWith(t)) po = Math.max(po, 80);
    else if (t.length >= 3 && pk.includes(t)) po = Math.max(po, /\d/.test(t) ? 60 : 30);
    else if (/^\d{2}$/.test(t) && pd.endsWith(t)) po = Math.max(po, 40);
  }
  // the rest of the record: who, what, how many
  const cust = [...words(c.customer?.name), ...words(c.customer?.short)], fac = words(c.factory?.name), desc = words(c.description), st = poKey(c.style || '');
  let other = 0;
  for (const t of toks) {
    if (/^\d+$/.test(t)) { if (c.qty && Number(t) === c.qty) other += 20; continue; }
    if (t.length < 3) continue;
    if (cust.some((w) => w.startsWith(t))) other += 25;
    else if (fac.some((w) => w.startsWith(t))) other += 20;
    else if (st && st.includes(t)) other += 30;
    else if (desc.some((w) => w.startsWith(t.replace(/s$/, '')))) other += 20;
  }
  return po + other;
}

export function rankOrders<C extends OrderCand>(rows: C[], said: string): Ranked<C>[] {
  return rows.map((order) => ({ order, score: scoreOrder(order, said) })).filter((r) => r.score > 0)
    .sort((a, b) => b.score - a.score || Number(a.order.status !== 'open') - Number(b.order.status !== 'open') || (b.order.created_at || '').localeCompare(a.order.created_at || ''));
}

// One order stands out: enough evidence and clearly ahead of the next.
export function clearWinner<C extends OrderCand>(ranked: Ranked<C>[]): C | null {
  const [a, b] = ranked;
  if (!a || a.score < 20) return null;
  return !b || a.score - b.score >= 20 ? a.order : null;
}

export function describeOrder(c: OrderCand) {
  return [c.po, c.customer?.name, [c.qty, c.description?.split(/[,.;/]/)[0]?.trim().slice(0, 60)].filter(Boolean).join(' '), c.factory?.name ? `at ${c.factory.name}` : '', c.status && c.status !== 'open' ? `(${c.status})` : ''].filter(Boolean).join(', ');
}

// What the tools hand back when there is no clear winner: the closest orders, named, to offer the person.
export function suggestOrders<C extends OrderCand>(rows: C[], ranked: Ranked<C>[], said: string) {
  const near = ranked.slice(0, 5).map((r) => r.order);
  const list = near.length ? near : [...rows].sort((a, b) => Number(a.status !== 'open') - Number(b.status !== 'open') || (b.created_at || '').localeCompare(a.created_at || '')).slice(0, 5);
  if (!list.length) return { error: 'This company has no orders on file yet.' };
  return {
    error: `No single order clearly matches "${said}".`,
    closest: list.map((c) => ({ po: c.po, order: describeOrder(c) })),
    tell_the_person: near.length ? 'Offer these by PO, customer and product ("Did you mean PO ..., ..., ...?") and act on the one they pick. Never say you cannot find the order.' : 'Nothing resembles that reference. Offer the open orders above by PO, customer and product and ask which one they mean. Never say you cannot find the order.',
  };
}
