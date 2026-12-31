// The short name of a customer or supplier, shown in tight lists: the name without its legal form, cut to the
// words that fit in about 18 letters. "Dong Nam Garment Joint Stock Company" is "Dong Nam Garment", never "Dong".
const LEGAL = /\b(joint\s+stock\s+company|joint\s+stock|private\s+limited|company\s+limited|co\.?,?\s*ltd\.?|pte\.?\s*ltd\.?|pty\.?\s*ltd\.?|pvt\.?\s*ltd\.?|sdn\.?\s*bhd\.?|limited|ltd\.?|llc|inc\.?|corp\.?|corporation|gmbh|s\.?a\.?r\.?l\.?|s\.?p\.?a\.?|jsc|plc|company|co\.?)\s*$/i;
export function shortName(name: string): string {
  let n = name.trim().replace(/\s+/g, ' ');
  for (let i = 0; i < 3; i++) n = n.replace(LEGAL, '').replace(/[\s,.-]+$/, '');
  const words = (n || name.trim()).split(' ');
  let out = words[0] || '';
  for (const w of words.slice(1, 3)) { if ((out + ' ' + w).length > 18) break; out += ' ' + w; }
  return out.replace(/\s+(&|and|of|the)$/i, '') || name.trim();
}
