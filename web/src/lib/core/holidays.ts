// Production closures the provisional critical path plans around. Shared data for every company: a closure a
// factory states itself (read from its profile, kept in parties.meta.closures) wins over the calendar here.
// Calendar windows are the typical factory shutdown around the holiday, not the official public-holiday days,
// so the path note always says "check with the factory". Add a country or a year here, never in a client's code.
import { dayOf, isoOf } from './path';

export type Closure = { from: string; to: string; name: string; source: 'calendar' | 'factory' };

// Lunar New Year day (Chinese New Year in CN, Tet in VN): 2026-02-17, 2027-02-06, 2028-01-26, 2029-02-13.
const LUNAR_NEW_YEAR = ['2026-02-17', '2027-02-06', '2028-01-26', '2029-02-13'];
// [country, name, days before the holiday, days after] for the typical factory shutdown
const LUNAR: [string, string, number, number][] = [['CN', 'Chinese New Year factory closure', 7, 10], ['VN', 'Tet factory closure', 5, 7]];
// fixed-date closures: [country, name, MM-DD from, MM-DD to]
const FIXED: [string, string, string, string][] = [['CN', 'National Day Golden Week', '10-01', '10-07']];

export function calendarClosures(country: string | null | undefined, fromIso: string, toIso: string): Closure[] {
  const c = (country || '').toUpperCase();
  if (!c) return [];
  const lo = dayOf(fromIso), hi = dayOf(toIso), out: Closure[] = [];
  for (const [cc, name, before, after] of LUNAR) if (cc === c) for (const d of LUNAR_NEW_YEAR) out.push({ from: isoOf(dayOf(d) - before), to: isoOf(dayOf(d) + after), name, source: 'calendar' });
  const years = new Set([new Date(lo * 864e5).getUTCFullYear(), new Date(hi * 864e5).getUTCFullYear()]);
  for (const [cc, name, a, b] of FIXED) if (cc === c) for (const y of years) out.push({ from: `${y}-${a}`, to: `${y}-${b}`, name, source: 'calendar' });
  return out.filter((x) => dayOf(x.to) >= lo && dayOf(x.from) <= hi).sort((x, y) => dayOf(x.from) - dayOf(y.from));
}

// A closure as the model read it from a document: both dates real, from before to, at most 60 days long.
export function cleanClosure(c: { from?: string | null; to?: string | null; name?: string | null }): Closure | null {
  const ok = (s?: string | null) => !!s && /^\d{4}-\d{2}-\d{2}$/.test(s) && !isNaN(Date.parse(s));
  if (!ok(c.from) || !ok(c.to)) return null;
  const a = dayOf(c.from!), b = dayOf(c.to!);
  if (b < a || b - a > 60) return null;
  return { from: c.from!, to: c.to!, name: (c.name || 'Factory closure').slice(0, 80), source: 'factory' };
}
