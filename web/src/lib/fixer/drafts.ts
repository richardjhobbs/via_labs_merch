// Chase drafts: who is chased for what, the facts each draft may use, the check that a draft invents nothing,
// and the plain template used when the model is skipped or its draft fails the check. Pure.
import { LABEL } from './analysis';
import { addDays, findDate } from './dates';
import type { Lang } from './lang';
import { asciiDigits } from './text';
import type { Draft, Flag, PoCard } from './types';

export type Party = { party: string; lang: Lang; flags: Flag[] };
export const fmt = (iso: string) => { const [y, m, d] = iso.split('-').map(Number); return { dm: `${d}/${m}`, dmy: `${d}/${m}/${y}`, zh: `${m}月${d}日`, iso }; };

// what each party is chased for: late and at-risk items, ex-factory risk, the chat's open points
export function partiesFor(pos: PoCard[], flags: Flag[], partyLang: Record<string, string>, locale: string): Party[] {
  const groups = new Map<string, Flag[]>();
  for (const f of flags) {
    if (!['late', 'at_risk', 'exf_risk', 'wip_out_of_date', 'unanswered'].includes(f.kind)) continue;
    const card = pos.find((p) => p.id === f.poId);
    const party = (f.milestone === 'fabric_in' || f.milestone === 'fabric_booking' || f.milestone === 'labdip') && card?.supplier && !card.factory ? card.supplier : card?.factory || card?.supplier || 'Factory';
    (groups.get(party) || groups.set(party, []).get(party)!).push(f);
  }
  const langOf = (party: string): Lang => {
    const k = partyLang[party];
    if (k) return { code: k.replace('-Latn', '') as Lang['code'], script: k.endsWith('-Latn') ? 'roman' : 'native' };
    if (/[一-鿿]/.test(party)) return { code: /[廠製紡織華達]/.test(party) ? 'zh-Hant' : 'zh-Hans', script: 'native' };
    return { code: 'en', script: 'native' };
  };
  void locale;
  return [...groups].map(([party, fs]) => ({ party, lang: langOf(party), flags: fs.slice(0, 20) }));
}

export const factLine = (f: Flag, card: PoCard | undefined) => {
  const what = f.milestone ? LABEL[f.milestone] : 'order';
  const ref = `${poRef(f.po)}${card?.style ? ` (${card.style}${card.colour ? ', ' + card.colour : ''})` : ''}`;
  switch (f.kind) {
    case 'late': return `${ref}: ${what} was due ${f.date}, ${f.days} days ago, no actual date yet${f.detail ? ` (sheet says ${f.detail})` : ''}.`;
    case 'at_risk': return `${ref}: ${what} is due ${f.date}, in ${f.days} days, not yet confirmed.`;
    case 'exf_risk': return `${ref}: ex-factory planned ${f.planned} now forecast ${f.forecast} because ${f.detail || 'an earlier step'} slipped.`;
    case 'wip_out_of_date': return `${ref}: in the chat ${f.quote?.sender} said "${f.quote?.text.slice(0, 160)}"${f.date ? ` (date ${f.date})` : ''}.`;
    case 'unanswered': return `${ref}: question from ${f.quote?.at.slice(0, 10)} still has no reply: "${f.quote?.text.slice(0, 160)}".`;
    default: return `${ref}: ${what}.`;
  }
};
export const replyBy = (today: string) => { let d = today; do { d = addDays(d, 1); } while ([0, 6].includes(new Date(d + 'T00:00:00Z').getUTCDay())); return d; };

// every date written in a draft must be one of the facts' dates (or the reply-by day); every PO must be named
export function draftOk(text: string, pos: string[], allowed: Set<string>, today: string): boolean {
  if (!text.trim() || /[*#`]|\]\(/.test(text)) return false;
  if (!pos.every((p) => text.toUpperCase().includes(p.toUpperCase()))) return false;
  let rest = asciiDigits(text).replace(/\bPO[- ]?[A-Z0-9-]+/gi, '');
  for (let i = 0; i < 40; i++) {
    const d = findDate(rest, 'dm', today); if (!d) break;
    if (!allowed.has(d.iso) && !allowed.has(findDate(d.text, 'md', today)?.iso || '')) return false;
    rest = rest.replace(d.text, ' ');
  }
  return true;
}

export const poRef = (po: string) => (/^po\b/i.test(po) ? po : `PO ${po}`);

// One line per PO (late steps, then ex-factory, then the open chat points), at most 10 POs, worst first.
export function templateDraft(p: Party, pos: PoCard[], today: string): Draft {
  const by = replyBy(today);
  const byPo = new Map<string, Flag[]>();
  for (const f of p.flags) (byPo.get(f.po) || byPo.set(f.po, []).get(f.po)!).push(f);
  const lines: string[] = [];
  for (const [po, fs] of [...byPo].slice(0, 10)) {
    const card = pos.find((c) => c.id === fs[0].poId);
    const late = fs.filter((f) => f.kind === 'late').map((f) => `${LABEL[f.milestone!]} was due ${fmt(f.date!).dm}`);
    const risk = late.length ? [] : fs.filter((f) => f.kind === 'at_risk').map((f) => `${LABEL[f.milestone!]} is due ${fmt(f.date!).dm}`);
    const exf = fs.find((f) => f.kind === 'exf_risk');
    const parts = [...late, ...risk, ...(exf ? [`ex-factory ${fmt(exf.planned!).dm} is at risk`] : [])];
    const ask = late.length || exf ? 'Please send the new dates.' : risk.length ? 'Please confirm they are on track.' : '';
    const open = fs.filter((f) => f.kind === 'unanswered' || f.kind === 'wip_out_of_date').map((f) => f.quote?.text.replace(/\s+/g, ' ').slice(0, 70)).filter(Boolean);
    const tail = open.length ? ` Please reply on "${open[0]}${(open[0]!.length >= 70) ? '...' : ''}".` : '';
    if (!parts.length && !tail) continue;
    lines.push(`- ${poRef(po)}${card?.style ? ` (${card.style})` : ''}: ${parts.join('; ')}${parts.length ? '. ' + ask : ''}${tail}`.replace(/\s+$/, ''));
  }
  const text = `Hi ${p.party}, please check these orders:\n${lines.join('\n')}\nPlease reply by ${fmt(by).dm}. Thank you.`;
  return { party: p.party, language: 'en', script: 'native', text, english: text, flagIds: p.flags.map((f) => f.id), pos: [...byPo.keys()].slice(0, 10), source: 'template' };
}

