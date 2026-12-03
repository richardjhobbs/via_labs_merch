// Events in a chat tied to a PO: a date given or changed, something done, a problem, a question. Pure.
// This rules pass runs on every chat (and alone when the model step is skipped). The model pass adds what the
// rules miss; both keep the message index so every event quotes the sender, time and original text.
import { dateOrder, findDate, habitOrder } from './dates';
import { asciiDigits, foldLatin, toSimplified } from './text';
import type { Chat, ChatEvent, ChatMessage, MilestoneKey } from './types';

// milestone words as people write them in chats (folded: lower case, Simplified, no Vietnamese marks; Japanese
// words are written folded too, so 縫製 is 缝製 and 承認 is 承认)
const WORDS: [MilestoneKey, RegExp][] = [
  ['labdip', /lab ?dip|\bl\/?d\b|色卡|色样|打色|duyet mau|lab dip|ল্যাব ডিপ|লেবডিপ|लैब डिप|shade card|ビーカー|ラボディップ|色出し/],
  ['pp_approved', /\bpp\b|pp sample|pre.?production|产前|批办|mau pp|পিপি|पीपी|先上げ|量産前/],
  ['fabric_booking', /fabric booking|booking|订布|面料下单|dat vai|生地手配|生地発注/],
  ['fabric_in', /fabric|面料|大货布|到布|\bvai\b|ফেব্রিক|কাপড়|फैब्रिक|kapda|kapra|কাপড|生地/],
  ['trims_in', /trims?|accessor|button|zip|label|辅料|纽扣|拉链|phu lieu|nut|বোতাম|ট্রিম|बटन|button|付属|ボタン|ファスナー|ネーム/],
  ['cutting', /cutting|\bcut\b|开裁|裁床|\bcat\b|কাটিং|कटिंग|裁断/],
  ['sewing', /sewing|stitching|inline|中查|上线|车缝|\bmay\b|সেলাই|सिलाई|缝製|ライン投入/],
  ['final', /final|inspection|\bfri\b|\baql\b|尾查|验货|kiem hang|ফাইনাল|ইন্সপেকশন|फाइनल|inspection|検品/],
  ['exf', /ex.?fact|ex.?fty|\bexf\b|x.?fty|走货|出货|交期|xuat xuong|xuat hang|এক্স ফ্যাক্টরি|एक्स फैक्ट्री|shipped|已经出货|出荷|納期/],
  ['etd', /\betd\b|vessel|sailing|船期|开船|bl\b|提单|船積|出港/],
];
const DONE = /\b(sent|dispatched|received|arrived|approved|done|completed|shipped|in house|inhouse|passed|ok)\b|已经|已寄|已到|已出|通过|批了|mil gaya|ho gaya|aa gaya|bhej diya|start|da gui|da ve|da duyet|da xong|হয়েছে|পাঠিয়েছি|এসেছে|हो गया|भेज दिया|आ गया|しました|済み|完了|承认|届き|入荷し/;
const FUTURE = /\b(will|by|latest|plan|expected|eta|can you|when|tomorrow|next)\b|将|会|预计|大概|推迟|改到|改为|jayega|hoga|tak|du kien|হবে|পাঠাবো|होगा|जाएगा|予定|見込み|までに|頃/;
const PROBLEM: [string, RegExp][] = [
  ['shade', /shade|colou?r (not|issue|problem)|色差|颜色不对|lab ?dip.*(fail|reject)|mau chua dat|chua dat|রং মেলেনি|色ブレ|色違い/],
  ['shrinkage', /shrink|缩水|co rut|縮み|収縮/],
  ['fabric delay', /fabric.*(delay|late)|(delay|late).*fabric|面料.*(推迟|延误|晚)|织厂排期|vai.*(tre|cham)|giao tre|ফেব্রিক.*দেরি|fabric.*late hua|dispatch late/],
  ['quality fail', /qc fail|failed|reject|不合格|返工|khong dat|ফেল|फेल|不良|不合格|やり直し|re.?dye|nhuom lai|重新/],
  ['delay', /\bdelay|\blate\b|延误|推迟|晚一|tre\b|cham|দেরি|देर|late hua|遅れ|遅延/],
];
const QUESTION = /[?？]|\b(when|please confirm|can you|kab|kya|kobe)|什么时候|吗|嗎|能否|是否|khi nao|bao gio|chua a|chưa ạ|কবে|কখন|कब|क्या|いつ|でしょうか|ですか|确认お願い/;

const SENT = /\b(sent|send|sending|dispatch|courier|dhl|fedex)\b|寄|gui|পাঠা|bhej|भेज|送付|発送|送り/;
const TODAY = /\btoday\b|今天|hom nay|আজ|\baaj\b|आज|今日|本日/;
const sentences = (t: string) => t.split(/(?<=[.!?。！？;；।])\s*|\n+/).map((x) => x.trim()).filter(Boolean);

export const fold = (s: string) => toSimplified(foldLatin(asciiDigits(s))).toLowerCase();

// PO numbers and style codes from the WIP, found in a message; "PO VN-8802" and "VN8802" both count
export function refsIn(text: string, pos: string[], styles: Map<string, string>): string[] {
  const t = text.toUpperCase().replace(/\s+/g, ' ');
  const squash = t.replace(/[^A-Z0-9]/g, '');
  const out = new Set<string>();
  for (const po of pos) {
    const p = po.toUpperCase(), sq = p.replace(/[^A-Z0-9]/g, '');
    if (t.includes(p) || (sq.length >= 5 && squash.includes(sq))) out.add(po);
  }
  for (const [style, po] of styles) if (style.length >= 5 && t.includes(style.toUpperCase())) out.add(po);
  return [...out];
}

// the milestone named first in the text ("final 16/12, cutting started" is about the final inspection)
export function milestoneIn(text: string): MilestoneKey | null {
  const f = fold(text);
  let best: MilestoneKey | null = null, at = Infinity;
  for (const [k, re] of WORDS) { const m = re.exec(f); if (m && m.index < at) { at = m.index; best = k; } }
  return best;
}

export function ruleEvents(chat: Chat, pos: string[], styles: Map<string, string>): ChatEvent[] {
  const out: ChatEvent[] = [];
  let lastRefs: string[] = [];
  // people type d/m or m/d in their messages whatever the phone's export format is: decided from the texts
  const texts = chat.messages.map((m) => m.text);
  const order = dateOrder(texts, habitOrder(texts));
  for (const m of chat.messages) {
    let refs = refsIn(m.text, pos, styles);
    // a short follow-up ("Sorry for this", "fabric 5/12 tak aa jayega") keeps the PO of the message just before it
    const carried = !refs.length && lastRefs.length > 0 && m.text.length < 160;
    if (carried) refs = lastRefs; else if (refs.length) lastRefs = refs;
    if (!refs.length) continue;
    const base = { msg: m.i, sender: m.sender, at: m.at, text: m.text, source: 'rules' as const };
    const whole = fold(m.text);
    const problem = PROBLEM.find(([, re]) => re.test(whole))?.[0];
    const asked = new Set<string>();
    if (problem) for (const po of refs.slice(0, 4)) {
      const own = sentences(m.text).find((x) => refsIn(x, [po], styles).length) || m.text;
      out.push({ ...base, po, milestone: milestoneIn(own), kind: 'problem', date: findDate(stripRefs(own, po), order, m.day)?.iso || null, problem });
    }
    // sentence by sentence: a sentence names its PO, or takes the message's only PO
    for (const sent of sentences(m.text)) {
      let sRefs = refsIn(sent, pos, styles);
      if (!sRefs.length) sRefs = refs.length === 1 ? refs : [];
      const f = fold(sent), raw = sent.toLowerCase();
      const asks = QUESTION.test(f);
      let mile = milestoneIn(sent);
      if (mile === 'pp_approved' && SENT.test(f)) mile = 'pp_sent';
      for (const po of sRefs.slice(0, 4)) {
        if (asks) { if (!asked.has(po)) { asked.add(po); out.push({ ...base, po, milestone: mile || milestoneIn(m.text), kind: 'question', date: null }); } continue; }
        if (!mile) continue;
        // the date is read in the message's own words, relative to the day it was sent (never a date the text lacks)
        const date = findDate(stripRefs(sent, po), order, m.day);
        const future = FUTURE.test(f) || /sẽ|dự kiến/.test(raw);
        const done = DONE.test(f) && (!future || TODAY.test(f));
        if (date || done) out.push({ ...base, po, milestone: mile, kind: done ? 'done' : 'date_given', date: done && (TODAY.test(f) || !date) ? m.day : date!.iso, dateText: date?.text });
      }
    }
  }
  return out;
}
const stripRefs = (t: string, po: string) => t.replace(/\bPO[- ]?[A-Z0-9-]+/gi, '').replace(new RegExp(po.replace(/[^A-Za-z0-9]/g, '.?'), 'gi'), '');

// Questions left without a reply: no later message from someone else about the same PO.
export function unansweredQuestions(chat: Chat, events: ChatEvent[]): ChatEvent[] {
  const byMsg = new Map<number, ChatEvent[]>();
  for (const e of events) (byMsg.get(e.msg) || byMsg.set(e.msg, []).get(e.msg)!).push(e);
  return events.filter((q) => q.kind === 'question' && q.po).filter((q) => !chat.messages.some((m: ChatMessage) => m.i > q.msg && m.sender !== q.sender && (byMsg.get(m.i) || []).some((e) => e.po === q.po && e.kind !== 'question')));
}
