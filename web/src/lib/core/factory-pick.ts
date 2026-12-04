// Which factory the agent proposes for a PO that came in with none (the company is the vendor and places the work
// itself). Plain code, no model: what each factory says it makes against the order's description, how much of the
// production window its closures take (its own stated ones, else the holiday calendar), and how many open POs it
// already carries. The agent only proposes; a merchandiser places the order with a factory on the order page.
import { dayOf, isoOf } from './path';
import { calendarClosures, type Closure } from './holidays';

export type FactoryCandidate = { id: string; name: string; country: string | null; products: string | null; closures: Closure[]; openOrders: number };
export type FactoryPick = { pick: FactoryCandidate | null; reasons: string[]; considered: number };

const STOP = new Set(['with', 'from', 'pour', 'avec', 'homme', 'femme', 'long', 'short', 'sleeve', 'manches', 'longues', 'according', 'selon', 'tech', 'pack', 'size', 'sizes', 'colour', 'colours', 'color', 'colors', 'each', 'wash', 'dyed', 'enzyme', 'cotton', 'coton', 'polyester']);
// garment words in the forms a profile and a PO tend to use (a PO says "shirt", a profile "shirts" or 衬衫)
const SYN: [RegExp, string][] = [[/shirts?|chemises?|衬衫/, 'shirt'], [/oxford/, 'oxford'], [/woven|tissé|梭织/, 'woven'], [/knit|tricot|针织/, 'knit'], [/denim|jeans?|牛仔/, 'denim'], [/trousers?|pants?|pantalons?|裤/, 'trousers'], [/jackets?|vestes?|夹克/, 'jacket'], [/dress(es)?|robes?|连衣裙/, 'dress'], [/t-?shirts?|tee/, 'tee'], [/poplin|popeline/, 'poplin'], [/linen|lin\b|亚麻/, 'linen'], [/men'?s|menswear|homme|男/, 'menswear'], [/women'?s|womenswear|femme|女/, 'womenswear']];
const terms = (s: string) => new Set(SYN.filter(([re]) => re.test(s.toLowerCase())).map(([, t]) => t));
const words = (s: string) => new Set(s.toLowerCase().split(/[^a-zà-ÿ]+/).filter((w) => w.length >= 5 && !STOP.has(w)));
const fmt = (iso: string) => new Date(iso + 'T00:00:00Z').toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });

// days of a closure inside the production window, fabric in (ETD - 48) to ex-factory (ETD - 4), as in planFromEtd
export function closureOverlap(c: FactoryCandidate, etd: string): { days: number; closure: Closure | null } {
  const lo = dayOf(etd) - 48, hi = dayOf(etd) - 4;
  const list = c.closures.length ? c.closures : calendarClosures(c.country, isoOf(lo), isoOf(hi));
  let best = { days: 0, closure: null as Closure | null };
  for (const x of list) { const d = Math.min(hi, dayOf(x.to)) - Math.max(lo, dayOf(x.from)) + 1; if (d > best.days) best = { days: d, closure: x }; }
  return best;
}

export function pickFactory(order: { description: string | null; category?: string | null; etd: string }, cands: FactoryCandidate[]): FactoryPick {
  if (!cands.length) return { pick: null, reasons: ['No garment factory is on file yet. Add one from Customers & suppliers (a factory profile works).'], considered: 0 };
  const text = `${order.description || ''} ${order.category || ''}`;
  const want = terms(text), wantWords = words(text);
  const scored = cands.map((c) => {
    const p = c.products || '';
    const hit = [...terms(p)].filter((t) => want.has(t));
    const wordHit = [...words(p)].filter((w) => wantWords.has(w) && !hit.includes(w));
    const over = closureOverlap(c, order.etd);
    const score = hit.length * 3 + Math.min(wordHit.length, 3) - over.days / 7 - c.openOrders * 0.5 + (p ? 0.5 : 0);
    return { c, hit: [...hit, ...wordHit.slice(0, 3)], over, score };
  }).sort((a, b) => b.score - a.score || a.c.name.localeCompare(b.c.name));
  const top = scored[0];
  const reasons: string[] = [];
  if (cands.length === 1) reasons.push('The only garment factory on file.');
  if (top.c.products) reasons.push(`Makes: ${top.c.products}`);
  if (top.hit.length) reasons.push(`Matches the order on ${top.hit.join(', ')}.`);
  else if (cands.length > 1) reasons.push('No factory on file names this product, so this is the best of the rest; check it fits.');
  if (top.over.closure) reasons.push(`${top.over.closure.name} ${fmt(top.over.closure.from)} to ${fmt(top.over.closure.to)}${top.over.closure.source === 'factory' ? ' (stated by the factory)' : ' (typical closure)'} takes ${top.over.days} days of the production window. The critical path is redrawn around it once the factory is placed.`);
  if (top.c.openOrders) reasons.push(`Already carries ${top.c.openOrders} open PO${top.c.openOrders > 1 ? 's' : ''} here.`);
  if (cands.length > 1) reasons.push(`Compared with ${cands.length - 1} other factor${cands.length > 2 ? 'ies' : 'y'} on file${scored[1] ? `; next best ${scored[1].c.name}` : ''}.`);
  return { pick: top.c, reasons, considered: cands.length };
}
