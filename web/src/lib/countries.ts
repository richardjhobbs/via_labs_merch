// ISO 3166 countries and the languages VIA Merch works in. Names come from Intl, so they follow the page's
// language with no strings to translate. Flags are public/flags/<code>.svg (flag-icons, MIT).
export const COUNTRIES = 'AD AE AF AG AI AL AM AO AQ AR AS AT AU AW AX AZ BA BB BD BE BF BG BH BI BJ BL BM BN BO BQ BR BS BT BV BW BY BZ CA CC CD CF CG CH CI CK CL CM CN CO CR CU CV CW CX CY CZ DE DJ DK DM DO DZ EC EE EG EH ER ES ET FI FJ FK FM FO FR GA GB GD GE GF GG GH GI GL GM GN GP GQ GR GS GT GU GW GY HK HM HN HR HT HU ID IE IL IM IN IO IQ IR IS IT JE JM JO JP KE KG KH KI KM KN KP KR KW KY KZ LA LB LC LI LK LR LS LT LU LV LY MA MC MD ME MF MG MH MK ML MM MN MO MP MQ MR MS MT MU MV MW MX MY MZ NA NC NE NF NG NI NL NO NP NR NU NZ OM PA PE PF PG PH PK PL PM PN PR PS PT PW PY QA RE RO RS RU RW SA SB SC SD SE SG SH SI SJ SK SL SM SN SO SR SS ST SV SX SY SZ TC TD TF TG TH TJ TK TL TM TN TO TR TT TV TW TZ UA UG UM US UY UZ VA VC VE VG VI VN VU WF WS YE YT ZA ZM ZW'.split(' ');
export const LANGUAGES = ['en', 'de', 'bn', 'zh', 'vi', 'es', 'ja', 'tr', 'pt', 'ur', 'ta', 'hi', 'fr', 'it'];

const display = (locale: string, type: 'region' | 'language', code: string) => {
  try { return new Intl.DisplayNames([locale], { type }).of(code) || code; } catch { return code; }
};
export const countryName = (code: string, locale: string) => display(locale, 'region', code.toUpperCase());
export const languageName = (code: string, locale: string) => display(locale, 'language', code);
export const flagSrc = (code: string) => `/flags/${code.toLowerCase()}.svg`;

// A country as people type it in an order book ("Vietnam", "UK", "P.R. China", "VN") to its ISO code, or null.
// Never the first two letters of a name: "China" is not CH and "Vietnam" is not VI.
const ALIAS: Record<string, string> = { uk: 'GB', greatbritain: 'GB', britain: 'GB', england: 'GB', usa: 'US', unitedstatesofamerica: 'US', america: 'US', uae: 'AE', prc: 'CN', prchina: 'CN', mainlandchina: 'CN', peoplesrepublicofchina: 'CN', hongkong: 'HK', hongkongsar: 'HK', macau: 'MO', macao: 'MO', korea: 'KR', southkorea: 'KR', republicofkorea: 'KR', vietnam: 'VN', russia: 'RU', turkey: 'TR', turkiye: 'TR', holland: 'NL', czechrepublic: 'CZ', laos: 'LA', burma: 'MM', taiwan: 'TW', ivorycoast: 'CI' };
const flat = (v: string) => v.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z]/g, '');
let BY_NAME: Map<string, string> | null = null;
export function countryCode(v: unknown): string | null {
  const s = String(v ?? '').trim(); if (!s) return null;
  if (/^[A-Za-z]{2}$/.test(s)) { const c = s.toUpperCase(); return c === 'UK' ? 'GB' : COUNTRIES.includes(c) ? c : null; }
  if (!BY_NAME) { BY_NAME = new Map(); for (const c of COUNTRIES) { const n = flat(countryName(c, 'en')); if (n && n !== flat(c)) BY_NAME.set(n, c); } }
  const f = flat(s);
  return ALIAS[f] || BY_NAME.get(f) || null;
}
