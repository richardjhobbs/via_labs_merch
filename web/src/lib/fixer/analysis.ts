// The critical path per PO and the flags. Plain code, never the model, so every flag traces to a cell or a
// quoted message. Pure, tested in fixer.test.ts.
// Lead times and the slip rule are Merch's own: the gaps come from the production critical path (core/path.ts
// GAP, counted back from ex-factory instead of ETD) and the forecast is computeDevPath, the same rule the
// production and development schedules use (an upstream slip of more than a day moves everything after it).
import { GAP } from '@/lib/core/path';
import { computeDevPath, type Step } from '@/lib/dev-path';
import { AT_RISK_DAYS, NEAR_DAYS, UNANSWERED_WORKING_DAYS } from './constants';
import { addDays, dayNum, diffDays, isoDay, workingDaysBetween } from './dates';
import { fold, unansweredQuestions } from './events';
import { detectLang, langKey } from './lang';
import { MILESTONE_KEYS, type Chat, type ChatEvent, type Counts, type Flag, type Milestone, type MilestoneKey, type PoCard, type SourceCell, type WipRow } from './types';

const X = -GAP.exf; // core gaps are from ETD; ex-factory sits GAP.exf days before it
// days from ex-factory; the four steps core/path.ts does not carry (booking, trims, PP sent, finishing) are VIA's defaults
export const LEAD: Record<MilestoneKey, number> = {
  fabric_booking: GAP.fabric + X - 30, labdip: GAP.labdip + X, fabric_in: GAP.fabric + X, trims_in: GAP.cut + X - 4, pp_sent: GAP.pp + X - 7,
  pp_approved: GAP.pp + X, cutting: GAP.cut + X, sewing: GAP.inline + X, finishing: GAP.final + X - 4, final: GAP.final + X, exf: 0, etd: -GAP.exf, eta: -GAP.exf + 30,
};
const DEPS: Record<MilestoneKey, MilestoneKey[]> = {
  fabric_booking: [], labdip: [], fabric_in: ['fabric_booking'], trims_in: [], pp_sent: ['labdip'], pp_approved: ['pp_sent', 'labdip', 'fabric_in'],
  cutting: ['pp_approved', 'fabric_in', 'trims_in'], sewing: ['cutting'], finishing: ['sewing'], final: ['finishing'], exf: ['final'], etd: ['exf'], eta: ['etd'],
};
export const LABEL: Record<MilestoneKey, string> = {
  labdip: 'Lab dip approval', fabric_booking: 'Fabric booking', fabric_in: 'Fabric in-house', trims_in: 'Trims in-house', pp_sent: 'PP sample sent', pp_approved: 'PP sample approved',
  cutting: 'Cutting', sewing: 'Sewing / inline', finishing: 'Finishing', final: 'Final inspection', exf: 'Ex-factory', etd: 'ETD', eta: 'ETA',
};

// steps for the forecast over the milestones a PO has: a missing step's dependencies pass through to the next
function stepsFor(present: Set<MilestoneKey>): Step[] {
  const resolve = (k: MilestoneKey, seen = new Set<MilestoneKey>()): MilestoneKey[] => DEPS[k].flatMap((d) => (seen.has(d) ? [] : (seen.add(d), present.has(d) ? [d] : resolve(d, seen))));
  return MILESTONE_KEYS.filter((k) => present.has(k)).map((k) => ({ key: k, label: LABEL[k], gap: LEAD[k], deps: [...new Set(resolve(k))], owner: 'factory' as const }));
}

// Who in the chat is the visitor and who speaks for which factory or supplier
export function chatRoles(chat: Chat | null, parties: string[]): { me: Set<string>; partyOf: Map<string, string> } {
  const me = new Set<string>(), partyOf = new Map<string, string>();
  if (!chat || !chat.people.length) return { me, partyOf };
  const words = (s: string) => fold(s).split(/[^a-z0-9一-鿿ঀ-৿ऀ-ॿ]+/).filter((w) => w.length >= 4 && !/^(ltd|limited|company|garment|garments|apparel|textile|textiles|fabrics|knit|group|trading)$/.test(w));
  for (const p of chat.people) {
    const pw = new Set(words(p));
    const party = parties.find((f) => words(f).some((w) => pw.has(w)));
    if (party) partyOf.set(p, party);
  }
  const rest = chat.people.filter((p) => !partyOf.has(p));
  const count = (p: string) => chat.messages.filter((m) => m.sender === p).length;
  const asks = (p: string) => chat.messages.filter((m) => m.sender === p && /[?？]/.test(m.text)).length;
  if (partyOf.size && rest.length) rest.forEach((p) => me.add(p));
  else if (!partyOf.size && chat.people.length >= 2) {
    const lead = [...chat.people].sort((a, b) => asks(b) - asks(a) || count(b) - count(a))[0];
    me.add(lead);
  }
  return { me, partyOf };
}

type Analysis = { pos: PoCard[]; flags: Flag[]; counts: Counts; languages: string[]; partyLang: Record<string, string> };

export function analyse(rows: WipRow[], chat: Chat | null, events: ChatEvent[], today: string): Analysis {
  const T = today;
  const parties = [...new Set(rows.flatMap((r) => [r.ident.factory, r.ident.fabric_supplier, r.ident.trims_supplier]).filter(Boolean) as string[])];
  const { me, partyOf } = chatRoles(chat, parties);
  const fromContact = (e: ChatEvent) => !me.has(e.sender);
  const flags: Flag[] = [];
  const pos: PoCard[] = [];
  const quote = (e: ChatEvent) => ({ sender: e.sender, at: e.at, text: e.text });
  let n = 0;
  const flag = (f: Omit<Flag, 'id'>) => { const id = `f${++n}`; flags.push({ id, ...f }); return id; };

  // a PO that shows on several rows (one per colour) keeps one card per row: rows are what the visitor tracks
  for (const r of rows) {
    const po = r.ident.po || r.ident.style || r.id;
    const factory = r.ident.factory || null;
    const evs = events.filter((e) => e.po === po);
    const cardFlags: string[] = [];
    const ms: Milestone[] = [];
    const present = new Set<MilestoneKey>();
    // ex-factory base for estimates: revised, else planned
    const exfCell = r.dates.exf;
    const exfBase = exfCell?.revised?.iso || (exfCell?.plan?.kind === 'pair' ? exfCell.plan.iso : exfCell?.plan?.iso) || (r.dates.etd?.plan?.iso ? addDays(r.dates.etd.plan.iso, -LEAD.etd) : null);

    for (const key of MILESTONE_KEYS) {
      const c = r.dates[key];
      const cells: SourceCell[] = c ? (['plan', 'revised', 'actual'] as const).filter((k) => c[k]).map((k) => ({ sheet: r.sheet, ref: c[k]!.ref, text: c[k]!.text })) : [];
      const contactEv = evs.filter((e) => e.milestone === key && e.date && fromContact(e) && (e.kind === 'date_given' || e.kind === 'done' || e.kind === 'promise' || e.kind === 'approval')).sort((a, b) => a.at.localeCompare(b.at));
      const latest = contactEv[contactEv.length - 1];
      if (!c && !latest) {
        if (exfBase && key !== 'eta') ms.push({ key, plan: null, revised: null, actual: null, chat: null, estimated: true, eff: addDays(exfBase, LEAD[key]), forecast: null, status: 'estimated', cells: [] });
        continue;
      }
      const plan = c?.plan ? (c.plan.kind === 'pair' ? c.plan.first ?? null : c.plan.iso) : null;
      const revised = c?.revised?.iso ?? (c?.plan?.kind === 'pair' ? c.plan.iso : null);
      const actual = c?.actual?.iso ?? null;
      const chatDone = latest?.kind === 'done' || latest?.kind === 'approval';
      const chat = latest?.date ?? null;
      const wipDate = revised ?? plan;
      const actualAll = actual ?? (chatDone ? chat : null);
      const eff = actualAll ?? (chat && (!wipDate || chat > wipDate) ? chat : wipDate);
      const note = c ? [c.plan, c.revised, c.actual].find((x) => x && x.kind === 'note')?.text : undefined;
      if (c) present.add(key); else if (chat) present.add(key);
      ms.push({ key, plan, revised, actual: actualAll, chat, chatDone, estimated: false, eff, forecast: null, status: 'on_track', cells, note });
    }

    // A sheet with one date per step (no actual column) often keeps the date once the step is done. A past date
    // there counts as done only when a later step is done or also past (the work has moved on); the colour fill
    // never decides it alone. Otherwise the past date is late.
    let later = false;
    for (const m of [...ms].reverse()) {
      if (m.estimated) continue;
      const single = !r.dates[m.key]?.actual;
      if (single && !m.actual && !m.chat && m.eff && m.eff < T && later) m.assumed = true;
      const wipD = m.revised ?? m.plan;
      if (m.actual || m.assumed || (single && wipD && wipD < T)) later = true;
    }
    // forecast with Merch's slip rule over the milestones the WIP (or the chat) gives
    const real = ms.filter((m) => !m.estimated && (m.revised || m.plan || m.chat || m.actual));
    const path = computeDevPath(real.map((m) => ({ key: m.key, label: LABEL[m.key], plan_date: (m.revised ?? m.plan ?? m.chat ?? m.actual)!, expected_date: m.actual || m.assumed ? null : m.chat && m.chat !== (m.revised ?? m.plan) ? m.chat : null, actual_date: m.actual ?? (m.assumed ? m.eff : null) })), stepsFor(present), dayNum(T));
    const fc = new Map(path.map((p) => [p.key, p]));

    let daysLate = 0;
    for (const m of ms) {
      if (m.estimated) continue;
      const p = fc.get(m.key);
      if (p) m.forecast = isoDay(p.f);
      const cell = m.cells.find((x) => x.ref === (r.dates[m.key]?.revised?.ref)) || m.cells.find((x) => x.ref === r.dates[m.key]?.plan?.ref) || m.cells[0];
      const fromChat = !!m.chat && m.eff === m.chat;
      const ev = evs.filter((e) => e.milestone === m.key && fromContact(e) && e.date === m.chat).pop();
      const src = fromChat && ev ? { quote: quote(ev) } : { cell };
      if ((m.actual && m.actual <= T) || m.assumed) { m.status = 'done'; continue; }
      if (!m.eff) {
        // no readable date: unclear when the step is near (from the ex-factory estimate) or the cell has a note
        const est = exfBase ? addDays(exfBase, LEAD[m.key]) : null;
        if (m.note || (est && est <= addDays(T, NEAR_DAYS))) { m.status = 'unclear'; cardFlags.push(flag({ kind: 'unclear', severity: 'grey', po, poId: r.id, factory, milestone: m.key, date: est, days: 0, detail: m.note ? `"${m.note}"` : 'blank', cell: m.cells[0] || { sheet: r.sheet, ref: '', text: '' } })); }
        continue;
      }
      if (m.eff < T) {
        const days = diffDays(T, m.eff); daysLate = Math.max(daysLate, days);
        m.status = 'late';
        cardFlags.push(flag({ kind: 'late', severity: 'red', po, poId: r.id, factory, milestone: m.key, date: m.eff, days, detail: m.note ? `"${m.note}"` : '', ...src }));
        continue;
      }
      const confirmed = evs.some((e) => e.milestone === m.key && fromContact(e) && (e.kind === 'date_given' || e.kind === 'promise' || e.kind === 'approval') && e.date && e.date <= m.eff!);
      if (diffDays(m.eff, T) <= AT_RISK_DAYS && !confirmed) {
        m.status = 'at_risk';
        cardFlags.push(flag({ kind: 'at_risk', severity: 'amber', po, poId: r.id, factory, milestone: m.key, date: m.eff, days: diffDays(m.eff, T), detail: '', ...src }));
      }
    }

    // ex-factory at risk: the forecast passes the planned (or agreed revised) ex-factory
    const exf = ms.find((m) => m.key === 'exf' && !m.estimated);
    const exfP = fc.get('exf');
    let exfRisk = false;
    if (exf && exfP && !exf.actual) {
      const base = exf.revised ?? exf.plan;
      if (base && exfP.f > dayNum(base)) {
        exfRisk = true;
        const root = ms.filter((m) => !m.estimated && m.key !== 'exf' && (m.status === 'late' || (fc.get(m.key)?.slip || 0) > 1) && LEAD[m.key] < 0).sort((a, b) => (fc.get(b.key)?.slip || 0) - (fc.get(a.key)?.slip || 0) || LEAD[a.key] - LEAD[b.key])[0];
        const ev = exf.chat && exfP.f === dayNum(exf.chat) ? evs.filter((e) => e.milestone === 'exf' && fromContact(e) && e.date === exf.chat).pop() : undefined;
        const cell = exf.cells.find((x) => x.ref === r.dates.exf?.revised?.ref) || exf.cells[0];
        cardFlags.unshift(flag({ kind: 'exf_risk', severity: 'red', po, poId: r.id, factory, milestone: root?.key ?? 'exf', date: base, days: exfP.f - dayNum(base), planned: base, forecast: isoDay(exfP.f), detail: root ? LABEL[root.key] : '', ...(ev ? { quote: quote(ev) } : { cell }) }));
      }
    }

    // the chat against the sheet: a different date, something done the sheet lacks, a problem the sheet does not show
    const remarks = fold(r.ident.remarks || '');
    const seen = new Set<string>();
    for (const e of [...evs].reverse()) {
      if (!fromContact(e) && e.kind !== 'problem') continue;
      const m = ms.find((x) => x.key === e.milestone && !x.estimated);
      const key = `${e.kind === 'problem' ? 'p:' + e.problem : 'd:' + e.milestone}`;
      if (seen.has(key)) continue;
      if (e.kind === 'problem') {
        const words = (e.problem || '').split(' ');
        if (remarks && words.some((w) => remarks.includes(w))) continue;
        seen.add(key);
        cardFlags.push(flag({ kind: 'wip_out_of_date', severity: 'amber', po, poId: r.id, factory, milestone: e.milestone, date: e.date, days: 0, detail: `problem: ${e.problem}`, quote: quote(e) }));
        continue;
      }
      if (!m || !e.date || !r.dates[m.key]) continue;
      const wip = r.dates[m.key]!;
      const wipDate = wip.revised?.iso ?? (wip.plan?.kind === 'pair' ? wip.plan.iso : wip.plan?.iso) ?? null;
      const wipActual = wip.actual?.iso ?? null;
      if (e.kind === 'done' || e.kind === 'approval') {
        if (wipActual) continue;
        seen.add(key);
        cardFlags.push(flag({ kind: 'wip_out_of_date', severity: 'amber', po, poId: r.id, factory, milestone: m.key, date: e.date, days: 0, detail: `done ${e.date}, the WIP shows no actual`, quote: quote(e) }));
      } else if (!wipActual && e.date !== wipDate) {
        seen.add(key);
        cardFlags.push(flag({ kind: 'wip_out_of_date', severity: 'amber', po, poId: r.id, factory, milestone: m.key, date: e.date, days: wipDate ? diffDays(e.date, wipDate) : 0, detail: `chat ${e.date}, WIP ${wipDate ?? 'blank'}`, quote: quote(e), cell: m.cells[0] }));
      }
    }

    pos.push({ id: r.id, po, style: r.ident.style || null, colour: r.ident.colour || null, customer: r.ident.customer || null, qty: r.ident.qty || null, factory, supplier: r.ident.fabric_supplier || null, sheet: r.sheet, row: r.row, milestones: ms, flags: cardFlags, exfRisk, daysLate });
  }

  // questions with no reply after two working days, on the PO they ask about
  if (chat) {
    const qs = unansweredQuestions(chat, events);
    const done = new Set<string>();
    for (const q of qs) {
      if (workingDaysBetween(q.at.slice(0, 10), T) < UNANSWERED_WORKING_DAYS) continue;
      const card = pos.find((p) => p.po === q.po); if (!card || done.has(`${q.po}:${q.msg}`)) continue;
      done.add(`${q.po}:${q.msg}`);
      card.flags.push(flag({ kind: 'unanswered', severity: 'amber', po: card.po, poId: card.id, factory: card.factory, milestone: q.milestone, date: q.at.slice(0, 10), days: workingDaysBetween(q.at.slice(0, 10), T), detail: '', quote: quote(q) }));
    }
  }

  const rank: Record<Flag['kind'], number> = { exf_risk: 0, late: 1, at_risk: 2, wip_out_of_date: 3, unanswered: 4, unclear: 5 };
  pos.sort((a, b) => Number(b.exfRisk) - Number(a.exfRisk) || b.daysLate - a.daysLate || a.po.localeCompare(b.po));
  const order = new Map(pos.map((p, i) => [p.id, i]));
  flags.sort((a, b) => rank[a.kind] - rank[b.kind] || (a.kind === 'late' ? b.days - a.days : 0) || (order.get(a.poId)! - order.get(b.poId)!) || a.po.localeCompare(b.po));

  // the language each party writes in (their people's messages), for the chase drafts
  const partyLang: Record<string, string> = {};
  const languages = new Set<string>();
  if (chat) {
    const byParty = new Map<string, string[]>();
    for (const m of chat.messages) {
      if (me.has(m.sender)) continue;
      let party = partyOf.get(m.sender);
      if (!party) {
        const p = events.find((e) => e.msg === m.i && e.po)?.po;
        party = p ? pos.find((x) => x.po === p)?.factory || undefined : undefined;
        if (party) partyOf.set(m.sender, party);
      }
      if (party) (byParty.get(party) || byParty.set(party, []).get(party)!).push(m.text);
    }
    for (const [party, texts] of byParty) { const l = langKey(detectLang(texts.join('\n'))); partyLang[party] = l; languages.add(l); }
    for (const m of chat.messages) languages.add(langKey(detectLang(m.text)));
  }

  const count = (k: Flag['kind']) => flags.filter((f) => f.kind === k).length;
  const counts: Counts = {
    pos: pos.length, late: count('late'), atRisk: count('at_risk'), exfRisk: count('exf_risk'), chatNotInWip: count('wip_out_of_date'), unanswered: count('unanswered'), unclear: count('unclear'),
    factories: new Set(pos.map((p) => p.factory).filter(Boolean)).size, flags: flags.length,
  };
  return { pos, flags, counts, languages: [...languages], partyLang };
}
