// Chat exports and pasted chats as messages. Pure, tested in fixer.test.ts; runs in the browser (the export's
// text is sent, never the file, and media in a .zip is never opened).
// WhatsApp iOS  : [dd/mm/yyyy, hh:mm:ss] Name: text      Android: dd/mm/yy, hh:mm - Name: text
// both with 12 or 24 hour clocks, localised AM/PM (SA/CH, পূর্বাহ্ণ/অপরাহ্ণ, पूर्वाह्न/अपराह्न, 上午/下午), Bengali or
// Devanagari digits and localised month names; system and media lines are dropped; a line with no header
// continues the message above. WeChat has no export: pasted text ("Name 11月26日 上午10:12" then the text).
import { CHAT_DAYS } from './constants';
import { addDays, monthOf, nearestYear } from './dates';
import { asciiDigits, stripMarks } from './text';
import type { Chat, ChatMessage } from './types';

const AMPM = String.raw`(a\.?\s?m\.?|p\.?\s?m\.?|sa|ch|পূর্বাহ্ণ|অপরাহ্ণ|পূর্বাহ্ন|অপরাহ্ন|পূর্বাহ্ণে|অপরাহ্ণে|पूर्वाह्न|अपराह्न|上午|下午|ص|م)`;
const DATE = String.raw`(\d{1,4})[./-](\d{1,2})[./-](\d{2,4})`;
const TIME = String.raw`(\d{1,2})[:.](\d{2})(?:[:.](\d{2}))?`;
const IOS = new RegExp(String.raw`^\[${DATE},?\s+${TIME}\s*${AMPM}?\]\s*([^:]{1,80}?):\s?(.*)$`, 'i');
const ANDROID = new RegExp(String.raw`^${DATE},?\s+${TIME}\s*${AMPM}?\s*[-–]\s+(.*)$`, 'i');
const SYSTEM = /end-to-end encrypted|mã hóa đầu cuối|ma hoa dau cuoi|এন্ড-টু-এন্ড|एंड-टू-एंड|端到端加密|security code (changed|with)|^you created group|created this group|changed the (subject|group description)|disappearing messages|joined using this group|đã tạo nhóm/i;
const MEDIA = /^<?\s*(media omitted|image omitted|video omitted|audio omitted|sticker omitted|gif omitted|document omitted|tệp phương tiện bị bỏ qua|মিডিয়া বাদ দেওয়া হয়েছে|मीडिया के बिना|媒体已省略|null)\s*>?$|\.(jpg|jpeg|png|webp|opus|mp4|pdf) \(file attached\)$|omitted$/i;

// "25 নভেম্বর 2026," → "25/11/2026," so one pattern reads every export
function numericMonths(line: string): string {
  return line.replace(/^(\[?)(\d{1,2})\s+([^\s\d,]+)\.?,?\s+(\d{4}),?/, (all, b, d, mon, y) => { const m = monthOf(mon); return m ? `${b}${d}/${m}/${y},` : all; });
}

type Head = { a: number; b: number; y: number; h: number; min: number; ap?: string; rest: string; kind: 'ios' | 'android' };
function head(line: string): Head | null {
  const s = numericMonths(asciiDigits(stripMarks(line)));
  let m = s.match(IOS);
  if (m) return { a: +m[1], b: +m[2], y: +m[3], h: +m[4], min: +m[5], ap: m[7], rest: `${m[8]}: ${m[9]}`, kind: 'ios' };
  m = s.match(ANDROID);
  if (m) return { a: +m[1], b: +m[2], y: +m[3], h: +m[4], min: +m[5], ap: m[7], rest: m[8], kind: 'android' };
  return null;
}
const pm = (ap?: string) => !!ap && /^(p|ch|অপরা|अपरा|下午|م)/i.test(ap);
const am = (ap?: string) => !!ap && /^(a|sa|পূর্বা|पूर्वा|上午|ص)/i.test(ap);
const hour = (h: number, ap?: string) => (pm(ap) && h < 12 ? h + 12 : am(ap) && h === 12 ? 0 : h);
const pad = (n: number) => String(n).padStart(2, '0');
const year = (y: number) => (y < 100 ? 2000 + y : y);

// d/m or m/d for the whole export: a number over 12 decides; otherwise the order whose dates run forwards
function exportOrder(heads: Head[]): 'dm' | 'md' {
  if (heads.some((x) => x.a > 12 && x.a < 32)) return 'dm';
  if (heads.some((x) => x.b > 12)) return 'md';
  const back = (o: 'dm' | 'md') => { let n = 0, prev = ''; for (const x of heads) { const k = o === 'dm' ? `${year(x.y)}${pad(x.b)}${pad(x.a)}` : `${year(x.y)}${pad(x.a)}${pad(x.b)}`; if (k < prev) n++; prev = k; } return n; };
  return back('md') < back('dm') ? 'md' : 'dm';
}

export function parseWhatsApp(text: string, today: string): Chat | null {
  const lines = text.replace(/\r\n?/g, '\n').split('\n');
  const heads = lines.map(head);
  const found = heads.filter(Boolean) as Head[];
  if (found.length < 2 && !(found.length === 1 && lines.filter((l) => l.trim()).length <= 3)) return null;
  const yearFirst = found.every((x) => x.a > 31);
  const order = yearFirst ? 'dm' : exportOrder(found);
  const messages: ChatMessage[] = [];
  let dropped = 0, cur: ChatMessage | null = null;
  const since = addDays(today, -CHAT_DAYS);
  const push = () => { if (cur) { if (cur.day >= since && !MEDIA.test(cur.text.trim())) { cur.i = messages.length; messages.push(cur); } else dropped++; } cur = null; };
  lines.forEach((line, i) => {
    const h = heads[i];
    if (!h) { if (cur && line.trim()) cur.text += '\n' + stripMarks(line); return; }
    push();
    const [d, mo, y] = yearFirst ? [h.y, h.b, h.a] : order === 'dm' ? [h.a, h.b, h.y] : [h.b, h.a, h.y];
    const day = `${year(y)}-${pad(mo)}-${pad(d)}`;
    if (Number.isNaN(Date.parse(day))) { dropped++; return; }
    const colon = h.rest.indexOf(': ');
    if (colon < 0 || SYSTEM.test(h.rest)) { dropped++; return; }
    const sender = h.rest.slice(0, colon).trim(), body = h.rest.slice(colon + 2);
    if (!sender) { dropped++; return; }
    cur = { i: 0, at: `${day}T${pad(hour(h.h, h.ap))}:${pad(h.min)}`, day, sender, text: body };
  });
  push();
  return { platform: 'whatsapp', messages, people: [...new Set(messages.map((m) => m.sender))], dateOrder: order, dropped };
}

// Pasted WeChat or WeCom: a header line "Name 11月26日 上午10:12" (or "Name 2026/11/26 10:12", "Name 10:12",
// "Name　昨天 10:12") followed by the message lines; or one "Name: text" per line when there are no times.
const WX = /^(.{1,40}?)\s+((?:(\d{4})[年/-])?(\d{1,2})[月/-](\d{1,2})日?|昨天|今天|星期.|周.)?\s*(上午|下午|凌晨|中午|晚上|早上)?\s*(\d{1,2}):(\d{2})\s*$/;
export function parseWeChat(text: string, today: string): Chat | null {
  const lines = text.replace(/\r\n?/g, '\n').split('\n').map((l) => stripMarks(asciiDigits(l)).replace(/　/g, ' '));
  const messages: ChatMessage[] = [];
  let cur: ChatMessage | null = null, lastDay = today, dropped = 0;
  const since = addDays(today, -CHAT_DAYS);
  const push = () => { if (cur && cur.text.trim()) { if (cur.day >= since) { cur.i = messages.length; messages.push(cur); } else dropped++; } cur = null; };
  let headers = 0;
  for (const line of lines) {
    const m = line.trim().match(WX);
    if (m && !/[：:]\s*\S/.test(m[1])) {
      push(); headers++;
      let day = lastDay;
      if (m[4]) day = m[3] ? `${m[3]}-${pad(+m[4])}-${pad(+m[5])}` : nearestYear(+m[4], +m[5], today, { past: true }) || lastDay;
      else if (m[2] === '昨天') day = addDays(today, -1);
      else if (m[2] === '今天') day = today;
      lastDay = day;
      const h = +m[7], ap = m[6];
      const hh = (ap === '下午' || ap === '晚上') && h < 12 ? h + 12 : h;
      cur = { i: 0, at: `${day}T${pad(hh)}:${m[8]}`, day, sender: m[1].trim(), text: '' };
      continue;
    }
    if (cur) { if (line.trim()) cur.text += (cur.text ? '\n' : '') + line.trim(); continue; }
    const kv = line.match(/^([^:：]{1,40})[:：]\s*(.+)$/);
    if (kv) messages.push({ i: messages.length, at: `${today}T00:00`, day: today, sender: kv[1].trim(), text: kv[2].trim() });
  }
  push();
  if (!messages.length || (!headers && messages.length < 2)) return null;
  return { platform: 'wechat', messages, people: [...new Set(messages.map((m) => m.sender))], dropped };
}

// Any chat text: WhatsApp first, then WeChat, then plain lines (each line a message from an unknown sender).
export function parseChat(text: string, today: string): Chat {
  const t = text.slice(0, 4_000_000);
  const wa = parseWhatsApp(t, today); if (wa && wa.messages.length) return wa;
  const wx = parseWeChat(t, today); if (wx) return wx;
  const msgs = t.split(/\n+/).map((l) => l.trim()).filter(Boolean).slice(-3000).map((l, i) => ({ i, at: `${today}T00:00`, day: today, sender: '?', text: l }));
  return { platform: 'text', messages: msgs, people: [], dropped: 0 };
}

// Several chats (two exports, a paste and screenshot text) become one list in time order.
export function mergeChats(chats: Chat[]): Chat | null {
  if (!chats.length) return null;
  if (chats.length === 1) return chats[0];
  const messages = chats.flatMap((c) => c.messages).sort((a, b) => a.at.localeCompare(b.at)).map((m, i) => ({ ...m, i }));
  return { platform: chats[0].platform, messages, people: [...new Set(messages.map((m) => m.sender))], dropped: chats.reduce((n, c) => n + c.dropped, 0) };
}
