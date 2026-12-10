// Which style on file does a document belong to? Customers write the same style number many ways ("MC-2701",
// "mc 2701", "MC2701/A", "Style no. 002701"), so the code is compared in three strengths and cross-checked against
// the customer, the season and the name. Pure: no database, no model.
//   sure     the record is filed on that style
//   possible a person is asked which style it is; nothing is merged
export type StyleRef = { id: string; code: string; name: string | null; customer_id: string | null; season: string | null };
export type DocRef = { code: string | null; name: string | null; customer_id: string | null; season: string | null };
export type StyleMatch = { sure: (StyleRef & { why: string }) | null; possible: (StyleRef & { why: string })[] };

// "MC-2701 " -> "MC2701"; leading zeros of a number run go ("MC-02701" -> "MC2701")
export const codeKey = (c: string | null | undefined) => (c || '').toUpperCase().replace(/^(STYLE|ART(ICLE)?|REF(ERENCE)?|ITEM|MODEL)\s*(NO|NUMBER|#|NR)?[.:#\s]*/i, '').replace(/[^A-Z0-9]+/g, '').replace(/(^|[A-Z])0+(?=\d)/g, '$1');
// the longest run of digits, the part people keep when they shorten a reference ("2701")
export const codeDigits = (c: string | null | undefined) => (codeKey(c).match(/\d+/g) || []).sort((a, b) => b.length - a.length)[0] || '';
// a revision or colour suffix on an otherwise equal code ("MC2701A", "MC2701-V2", "MC2701 NAVY")
// A suffix always carries a letter after the number: a bare last digit is the next style in a run ("SS27-001",
// "SS27-002"), never a revision.
const stem = (k: string) => k.replace(/(?<=\d)((REV|VER|V)\d{0,2}|[A-Z]\d?)$/, '');
const words = (s: string | null | undefined) => new Set((s || '').toLowerCase().split(/[^\p{L}\p{N}]+/u).filter((w) => w.length > 2));
const alike = (a: string | null | undefined, b: string | null | undefined) => { const A = words(a), B = words(b); if (!A.size || !B.size) return 0; let n = 0; for (const w of A) if (B.has(w)) n++; return n / Math.min(A.size, B.size); };
const season = (s: string | null | undefined) => (s || '').toUpperCase().replace(/SPRING\s*\/?\s*SUMMER/, 'SS').replace(/AUTUMN\s*\/?\s*WINTER|FALL\s*\/?\s*WINTER/, 'AW').replace(/^FW/, 'AW').replace(/20(\d\d)/, '$1').replace(/[^A-Z0-9]+/g, '');

export function matchStyle(doc: DocRef, styles: StyleRef[]): StyleMatch {
  const key = codeKey(doc.code), digits = codeDigits(doc.code);
  if (!key) return { sure: null, possible: [] };
  const sure: (StyleRef & { why: string })[] = [], possible: (StyleRef & { why: string })[] = [];
  for (const s of styles) {
    const k = codeKey(s.code);
    if (!k) continue;
    const exact = k === key;
    const near = !exact && (stem(k) === stem(key) && stem(key).length >= 4 || ((k.startsWith(key) || key.startsWith(k)) && Math.min(k.length, key.length) >= 4 && Math.abs(k.length - key.length) <= 3));
    const number = !exact && !near && digits.length >= 3 && codeDigits(s.code) === digits;
    if (!exact && !near && !number) continue;
    const otherCustomer = !!(doc.customer_id && s.customer_id && doc.customer_id !== s.customer_id);
    const sameCustomer = !!(doc.customer_id && s.customer_id && doc.customer_id === s.customer_id);
    const otherSeason = !!(season(doc.season) && season(s.season) && season(doc.season) !== season(s.season));
    const sameName = alike(doc.name, s.name) >= 0.6;
    // the same number at another customer is another style
    if (otherCustomer && !exact) continue;
    const how = exact ? `code ${s.code} as written` : near ? `code ${doc.code} reads as ${s.code}` : `number ${digits} in ${doc.code} and ${s.code}`;
    const checks = [sameCustomer ? 'same customer' : otherCustomer ? 'another customer' : 'customer not confirmed', otherSeason ? `season differs (${doc.season} against ${s.season})` : '', sameName ? 'same name' : doc.name && s.name ? 'name differs' : ''].filter(Boolean).join(', ');
    const hit = { ...s, why: `${how}; ${checks}` };
    // clear enough to file: the code agrees and nothing contradicts it, or a looser code backed by customer or name
    const clear = !otherCustomer && !otherSeason && (exact || (near && (sameCustomer || sameName)) || (number && sameCustomer && sameName));
    (clear ? sure : possible).push(hit);
  }
  // two styles that both fit are not clear: ask
  if (sure.length === 1) return { sure: sure[0], possible };
  return { sure: null, possible: [...sure, ...possible].slice(0, 5) };
}
