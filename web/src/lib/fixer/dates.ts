// Dates as merchandisers type them into WIP cells and chats. Pure, tested in fixer.test.ts.
// d/m against m/d is decided per column from the values (dateOrder); a date with no year takes the year that puts
// it nearest to today, so "12/1" read on 2 Dec 2026 is 12 January 2027 (the December to January rollover).
import { asciiDigits, stripMarks } from './text';
import type { ParsedDate } from './types';

const DAY = 864e5;
export const dayNum = (iso: string) => Math.floor(Date.parse(iso + 'T00:00:00Z') / DAY);
export const isoDay = (n: number) => new Date(n * DAY).toISOString().slice(0, 10);
export const addDays = (iso: string, n: number) => isoDay(dayNum(iso) + n);
export const diffDays = (a: string, b: string) => dayNum(a) - dayNum(b);

function valid(y: number, m: number, d: number): string | null {
  if (y < 100) y += 2000;
  if (m < 1 || m > 12 || d < 1 || d > 31 || y < 2000 || y > 2100) return null;
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d ? dt.toISOString().slice(0, 10) : null;
}
// no year written: the year (today's, the one before or after) that lands closest to today
export function nearestYear(m: number, d: number, today: string, opts: { past?: boolean } = {}): string | null {
  const y0 = +today.slice(0, 4);
  let best: string | null = null, bestGap = Infinity;
  for (const y of [y0 - 1, y0, y0 + 1]) {
    const iso = valid(y, m, d); if (!iso) continue;
    let gap = Math.abs(diffDays(iso, today));
    if (opts.past && diffDays(iso, today) > 1) gap += 400; // chat time stamps are not in the future
    if (gap < bestGap) { bestGap = gap; best = iso; }
  }
  return best;
}

// Excel serial day (1900 system) to ISO
export const fromSerial = (n: number) => (n > 20000 && n < 80000 ? isoDay(Math.floor(n) - 25569) : null);

// ISO week w of the year nearest today; merchandisers' "wk 49" means within that week, read as its Friday
export function fromWeek(w: number, today: string): string | null {
  if (w < 1 || w > 53) return null;
  const y0 = +today.slice(0, 4);
  let best: string | null = null, bestGap = Infinity;
  for (const y of [y0 - 1, y0, y0 + 1]) {
    const jan4 = Date.UTC(y, 0, 4), dow = (new Date(jan4).getUTCDay() + 6) % 7; // Monday = 0
    const monday = Math.floor(jan4 / DAY) - dow + (w - 1) * 7;
    const fri = isoDay(monday + 4);
    const gap = Math.abs(diffDays(fri, today));
    if (gap < bestGap) { bestGap = gap; best = fri; }
  }
  return best;
}

const MONTHS: Record<string, number> = {
  jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, sept: 9, oct: 10, nov: 11, dec: 12,
  // Bangla and Hindi month names as WhatsApp writes them on phones set to those languages
  জানু: 1, ফেব্রু: 2, মার্চ: 3, এপ্রি: 4, মে: 5, জুন: 6, জুলা: 7, আগ: 8, সেপ্টে: 9, অক্টো: 10, নভে: 11, ডিসে: 12,
  जन: 1, फ़र: 2, फर: 2, मार्च: 3, अप्रै: 4, मई: 5, जून: 6, जुला: 7, अग: 8, सित: 9, अक्टू: 10, नव: 11, दिस: 12,
};
export function monthOf(word: string): number | null {
  const w = word.toLowerCase().replace(/\.$/, '');
  if (MONTHS[w.slice(0, 3)] && /^[a-z]/.test(w)) return MONTHS[w.slice(0, 4)] ?? MONTHS[w.slice(0, 3)];
  for (const [k, v] of Object.entries(MONTHS)) if (!/^[a-z]/.test(k) && w.startsWith(k)) return v;
  const vn = w.match(/^(?:thg|thang|tháng)\s*(\d{1,2})$/); if (vn) return +vn[1];
  return null;
}

// The slash-date habit of a text when nothing else decides: Japanese (any real share of kana) writes m/d,
// HK, China, South Asia and Vietnam write d/m.
export function habitOrder(texts: string[]): 'dm' | 'md' {
  const t = texts.join('\n');
  return (t.match(/[ぁ-ゟァ-ヿ]/g) || []).length >= 4 ? 'md' : 'dm';
}

// Which order a column's slash dates use: any first number over 12 means d/m, any second over 12 means m/d;
// otherwise the fallback (the workbook's order, else d/m, the habit in HK, China, South Asia and Vietnam).
export function dateOrder(values: string[], fallback: 'dm' | 'md' = 'dm'): 'dm' | 'md' {
  let dm = 0, md = 0;
  for (const v of values) {
    for (const m of asciiDigits(v).matchAll(/(?<![\d/])(\d{1,2})[/.](\d{1,2})(?:[/.](\d{2,4}))?(?![\d/])/g)) {
      if (+m[1] > 12 && +m[2] <= 12) dm++; else if (+m[2] > 12 && +m[1] <= 12) md++;
    }
  }
  return dm > md ? 'dm' : md > dm ? 'md' : fallback;
}

// One date in free text (first match). Order and today as above. Chinese 12月6日, 6/12, 6-Dec, Dec 6, 2026-12-06.
export function findDate(raw: string, order: 'dm' | 'md', today: string, opts: { past?: boolean } = {}): { iso: string; text: string } | null {
  const s = asciiDigits(stripMarks(raw));
  let m = s.match(/(\d{4})[-/.年](\d{1,2})[-/.月](\d{1,2})日?/);
  if (m) { const iso = valid(+m[1], +m[2], +m[3]); if (iso) return { iso, text: m[0] }; }
  m = s.match(/(\d{1,2})月(\d{1,2})[日号號]?/);
  if (m) { const iso = nearestYear(+m[1], +m[2], today, opts); if (iso) return { iso, text: m[0] }; }
  // slashes with or without a year; dots only with a year ("1.5 kg" is not a date)
  for (const x of s.matchAll(/(?<![\d/]|\d\.)(\d{1,2})(?:\/(\d{1,2})(?:\/(\d{2,4}))?|\.(\d{1,2})\.(\d{2,4}))(?![\d/]|\.\d)/g)) {
    const a = +x[1], b = +(x[2] ?? x[4]), y = x[3] ?? x[5];
    const [d, mo] = order === 'dm' ? (a > 12 ? [a, b] : b > 12 ? [b, a] : [a, b]) : (b > 12 ? [b, a] : a > 12 ? [a, b] : [b, a]);
    const iso = y ? valid(+y, mo, d) : nearestYear(mo, d, today, opts);
    if (iso) return { iso, text: x[0] };
  }
  m = s.match(/(\d{1,2})(?:st|nd|rd|th)?[\s-]+([A-Za-z]{3,9})\.?(?:[\s,-]+(\d{2,4}))?/);
  if (m && monthOf(m[2])) { const mo = monthOf(m[2])!; const iso = m[3] ? valid(+m[3], mo, +m[1]) : nearestYear(mo, +m[1], today, opts); if (iso) return { iso, text: m[0] }; }
  m = s.match(/([A-Za-z]{3,9})\.?\s+(\d{1,2})(?:st|nd|rd|th)?(?:,?\s+(\d{4}))?/);
  if (m && monthOf(m[1])) { const mo = monthOf(m[1])!; const iso = m[3] ? valid(+m[3], mo, +m[2]) : nearestYear(mo, +m[2], today, opts); if (iso) return { iso, text: m[0] }; }
  m = s.match(/(?:ngày|ngay)\s+(\d{1,2})\s+(?:tháng|thang|thg)\s+(\d{1,2})/i);
  if (m) { const iso = nearestYear(+m[2], +m[1], today, opts); if (iso) return { iso, text: m[0] }; }
  return null;
}

const WEEK = /^(?:wk|w|week|wek|第|tuần|tuan|kw)\s*\.?\s*(\d{1,2})\s*(?:周|週)?$/i;
const PAIR = /^(.+?)\s*(?:rev(?:ised)?\.?|→|->|=>|改|改为|改為|new|now|to|đổi)\s*(.+)$/i;

// A WIP date cell. Excel dates come as serials; text is parsed with the column's order; "wk 49" is a week;
// "12/1 rev 15/1" is a pair whose later date counts (first kept); anything else is a note (TBC, 等面料).
export function parseCell(cell: { t: string; n?: number; date?: boolean }, order: 'dm' | 'md', today: string): ParsedDate {
  const text = stripMarks(cell.t || '').trim();
  if (cell.n !== undefined && (cell.date || (cell.n > 40000 && cell.n < 60000))) {
    const iso = fromSerial(cell.n); if (iso) return { iso, text: text || iso, kind: 'date' };
  }
  if (!text) return { iso: null, text: '', kind: 'blank' };
  const s = asciiDigits(text);
  const w = s.match(WEEK); if (w) return { iso: fromWeek(+w[1], today), text, kind: 'week' };
  const whole = findDate(s, order, today);
  if (whole && whole.text.length >= s.replace(/\s+/g, '').length - 1) return { iso: whole.iso, text, kind: 'date' };
  const p = s.match(PAIR);
  if (p) {
    const a = findDate(p[1], order, today), b = findDate(p[2], order, today);
    if (a && b) return { iso: b.iso, first: a.iso, text, kind: 'pair' };
  }
  // a date with a short note around it ("15/12 approx", "12/6 (air)") still counts; a long note does not
  if (whole && s.length <= whole.text.length + 10) return { iso: whole.iso, text, kind: 'date' };
  return { iso: null, text, kind: 'note' };
}

// Mon to Fri between two days (exclusive of the first)
export function workingDaysBetween(fromIso: string, toIso: string): number {
  let n = 0;
  for (let d = dayNum(fromIso) + 1; d <= dayNum(toIso); d++) { const dow = new Date(d * DAY).getUTCDay(); if (dow !== 0 && dow !== 6) n++; }
  return n;
}
