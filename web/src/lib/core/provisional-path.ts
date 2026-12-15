// The provisional critical path the agent drafts when a PO comes in: plain code, no model. Start from the ETD gaps
// (planFromEtd), take any milestone date the PO itself states, then move a milestone out of a production closure
// (the factory's own stated closure first, else the holiday calendar) when it fits between its neighbours, and
// say plainly where it does not. Nothing here is final: a merchandiser reviews the dates and confirms the path.
import { LABELS, MILESTONES, planFromEtd, dayOf, isoOf, today as todayDay, type MilestoneKey } from './path';
import { calendarClosures, type Closure } from './holidays';

export type PathNote = { key: MilestoneKey | null; kind: 'stated' | 'moved' | 'risk' | 'past'; text: string };
export type ProvisionalPath = { plan: Record<MilestoneKey, string>; notes: PathNote[]; closures: Closure[]; stated: MilestoneKey[] };
// orders.meta.path: provisional until a person confirms it
export type PathMeta = { status: 'provisional' | 'confirmed'; by: string; at: string; notes: PathNote[]; closures: Closure[]; stated: MilestoneKey[]; confirmed_by?: string; confirmed_at?: string };

// the order the milestones happen in when planned from the ETD (GAP in path.ts)
const SEQ: MilestoneKey[] = ['labdip', 'fit', 'fabric', 'pp', 'cut', 'top', 'inline', 'final', 'exf', 'etd'];
const isIso = (s: unknown): s is string => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && !isNaN(Date.parse(s));
const fmt = (iso: string) => new Date(iso + 'T00:00:00Z').toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });
const span = (c: Closure) => `${c.name} ${fmt(c.from)} to ${fmt(c.to)}${c.source === 'factory' ? ' (stated by the factory)' : ' (typical closure, check with the factory)'}`;

export function provisionalPath(o: { etd: string; country?: string | null; stated?: Partial<Record<MilestoneKey, string | null>>; closures?: Closure[]; today?: string }): ProvisionalPath {
  const base = planFromEtd(o.etd, o.country);
  const plan = { ...base };
  const notes: PathNote[] = [];
  const stated: MilestoneKey[] = [];
  for (const k of MILESTONES) {
    const d = o.stated?.[k];
    if (k === 'etd' || !isIso(d)) continue;
    plan[k] = d; stated.push(k);
    notes.push({ key: k, kind: 'stated', text: `${LABELS[k]} ${fmt(d)} as the PO states` });
  }
  // closures in play: the factory's own first; a calendar closure that overlaps one of them is dropped
  const lo = isoOf(dayOf(o.etd) - 90), hi = o.etd;
  const own = (o.closures || []).filter((c) => dayOf(c.to) >= dayOf(lo) && dayOf(c.from) <= dayOf(hi));
  const cal = calendarClosures(o.country, lo, hi).filter((c) => !own.some((f) => dayOf(f.from) <= dayOf(c.to) && dayOf(c.from) <= dayOf(f.to)));
  const closures = [...own, ...cal].sort((a, b) => dayOf(a.from) - dayOf(b.from));
  const inside = (iso: string) => closures.find((c) => dayOf(iso) >= dayOf(c.from) && dayOf(iso) <= dayOf(c.to));

  SEQ.forEach((k, i) => {
    const c = inside(plan[k]);
    if (!c) return;
    if (k === 'etd') { notes.push({ key: k, kind: 'risk', text: `ETD ${fmt(plan.etd)} falls in the ${span(c)}: confirm the factory can load` }); return; }
    if (stated.includes(k)) { notes.push({ key: k, kind: 'risk', text: `${LABELS[k]} ${fmt(plan[k])} as the PO states falls in the ${span(c)}` }); return; }
    const prev = Math.max(-Infinity, ...SEQ.slice(0, i).map((x) => dayOf(plan[x])));
    const next = Math.min(Infinity, ...SEQ.slice(i + 1).map((x) => dayOf(plan[x])));
    const after = dayOf(c.to) + 1, before = dayOf(c.from) - 1, was = plan[k];
    if (after < next) plan[k] = isoOf(after);
    else if (before > prev) plan[k] = isoOf(before);
    else { notes.push({ key: k, kind: 'risk', text: `${LABELS[k]} ${fmt(was)} falls in the ${span(c)} and there is no room to move it` }); return; }
    notes.push({ key: k, kind: 'moved', text: `${LABELS[k]} moved from ${fmt(was)} to ${fmt(plan[k])}: ${span(c)}` });
  });

  // production time lost between cut and ex-factory
  const cut = dayOf(plan.cut), exf = dayOf(plan.exf);
  for (const c of closures) {
    const lost = Math.min(exf, dayOf(c.to)) - Math.max(cut, dayOf(c.from)) + 1;
    if (lost > 0) notes.push({ key: null, kind: 'risk', text: `The ${span(c)} takes ${lost} of the ${exf - cut + 1} days from cut to ex-factory` });
  }
  const t = o.today ? dayOf(o.today) : todayDay();
  for (const k of MILESTONES) if (dayOf(plan[k]) < t) notes.push({ key: k, kind: 'past', text: `${LABELS[k]} ${fmt(plan[k])} was already past when the PO came in` });
  return { plan, notes, closures, stated };
}

// The short note kept on each milestone row (shown in the path table and read by the order agent).
export function milestoneNote(p: ProvisionalPath, k: MilestoneKey): string | null {
  const n = p.notes.filter((x) => x.key === k && x.kind !== 'past').map((x) => x.text);
  return n.length ? n.join('; ').slice(0, 300) : null;
}
