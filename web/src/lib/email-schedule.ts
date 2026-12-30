// How often a company's people hear from VIA by email, and what the email says (founder, 30 Dec 2026).
// tenants.settings.emails = { days: [1, 4] } (Monday = 1 ... Sunday = 7) puts a company on a progress update: one
// email per person on those days at 07:00 their time, with what was completed since the last one and what is on plan
// for the days ahead. It replaces the daily morning brief email, the silence and escalation alert emails, the
// "decisions now with you" email and the compliance reminders to members. All of those stay in the workspace.
// Without the setting nothing changes. Pure functions, tested in email-schedule.test.ts.
import { MILESTONES, isoOf, type Health, type MilestoneKey } from './core/path';

export function emailDays(settings: unknown): number[] | null {
  const d = (settings as { emails?: { days?: unknown } } | null)?.emails?.days;
  if (!Array.isArray(d)) return null;
  const days = [...new Set(d.filter((x): x is number => Number.isInteger(x) && x >= 1 && x <= 7))].sort((a, b) => a - b);
  return days.length ? days : null;
}

// Days since the previous update day, so nothing is reported twice: Monday and Thursday give 4 on Monday, 3 on Thursday.
export function daysSinceLast(days: number[], dow: number) {
  for (let n = 1; n <= 7; n++) if (days.includes(((dow - 1 - n + 14) % 7) + 1)) return n;
  return 7;
}

const DONE: Record<MilestoneKey, string> = { fabric: 'fabric arrived', labdip: 'lab dip approved', fit: 'fit approved', pp: 'PP sample approved', cut: 'cutting done', top: 'TOP sample approved', inline: 'inline QC done', final: 'final QC done', exf: 'left the factory', etd: 'shipped', eta: 'arrived' };
const NEXT: Record<MilestoneKey, string> = { fabric: 'fabric in', labdip: 'lab dip approval', fit: 'fit approval', pp: 'PP sample approval', cut: 'cutting', top: 'TOP sample approval', inline: 'inline QC', final: 'final QC', exf: 'ex-factory', etd: 'departure', eta: 'arrival' };
const MAX = 6;
const fmt = (day: number) => new Date(isoOf(day) + 'T00:00:00Z').toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });

export type UpdateOrder = { po: string; customer: { name: string } | null; health: Pick<Health, 'p' | 'state'> };

// Only what the record says: completed milestones by their actual date, and coming ones only while the order is on plan.
// Null when there is nothing to report, and then no email goes out.
export function progressUpdate(orders: UpdateOrder[], T: number, since: number): { subject: string; paragraphs: string[] } | null {
  const name = (o: UpdateOrder) => `PO ${o.po}${o.customer ? ` for ${o.customer.name}` : ''}`;
  const done: { day: number; line: string }[] = [], next: { day: number; line: string }[] = [];
  for (const o of orders) {
    const pts = MILESTONES.map((k) => o.health.p[k]).filter(Boolean);
    // the email goes out in the morning: the last update covered up to the day before it
    const d = pts.filter((m) => m.status === 'done' && m.actual! < T && m.actual! >= T - since);
    if (d.length) {
      const steps = d.map((m) => `${DONE[m.key]} ${fmt(m.actual!)}${m.plan - m.actual! > 0 ? `, ${m.plan - m.actual!} day${m.plan - m.actual! === 1 ? '' : 's'} early` : ''}`);
      done.push({ day: Math.max(...d.map((m) => m.actual!)), line: `${name(o)}: ${steps.join('; ')}.` });
    }
    if (o.health.state === 'red') continue; // an order with a late step or a slipped ETD is never called on plan
    const n = pts.filter((m) => m.status !== 'done' && m.plan >= T && m.slip <= 0 && m.f >= T && m.f <= T + 7).sort((a, b) => a.f - b.f)[0];
    if (n) next.push({ day: n.f, line: `${name(o)}: ${NEXT[n.key]} ${fmt(n.f)}, on plan.` });
  }
  if (!done.length && !next.length) return null;
  const more = (n: number) => (n > MAX ? [`And ${n - MAX} more on My day.`] : []);
  const pos = (n: number) => `${n} order${n === 1 ? '' : 's'}`;
  done.sort((a, b) => b.day - a.day); next.sort((a, b) => a.day - b.day);
  return {
    subject: done.length ? `${pos(done.length)} moved forward` : `${pos(next.length)} on plan for the week ahead`,
    paragraphs: [
      ...(done.length ? [`${pos(done.length)} moved forward since the last update:`, ...done.slice(0, MAX).map((x) => x.line), ...more(done.length)] : []),
      ...(next.length ? ['Coming up in the next 7 days:', ...next.slice(0, MAX).map((x) => x.line), ...more(next.length)] : []),
    ],
  };
}
