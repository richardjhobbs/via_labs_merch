// Fill a sample round's measurement grid from a measurement report reading (founder, 10 Dec 2026). The rows are
// the spec's points of measure; a report row is matched by its code when the names do not disagree, else by its
// name. Matching proposes values only: a person checks the grid and saves it.
import type { MeasurementRow } from './records';

const STOP = new Set(['from', 'the', 'and', 'with', 'at', 'to', 'of', 'cm', 'inch', 'below', 'above', 'seam']);
const words = (s: string) => new Set(s.toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').split(/\s+/).filter((w) => w.length > 1 && !STOP.has(w)).map((w) => w.replace(/s$/, '')));
const overlap = (a: string, b: string) => { const A = words(a), B = words(b); if (!A.size || !B.size) return 0; let n = 0; for (const w of A) if (B.has(w)) n++; return n / Math.min(A.size, B.size); };
const codeOf = (c: string | null) => (c || '').toLowerCase().replace(/^pom\s*/, '').replace(/[^a-z0-9]+/g, '');

export type FillRow = { code: string | null; name: string };
export type Fill = { measured: number | null; comment: string | null; from: string } | null;

export function fillFromReport(grid: FillRow[], rows: MeasurementRow[]): { fills: Fill[]; unmatched: MeasurementRow[] } {
  const used = new Set<number>();
  const pick = (g: FillRow) => {
    // of the rows with the same code (a report may print one code on two lines), the one whose name agrees most
    let byCode = -1, cs = -1;
    rows.forEach((r, i) => { if (used.has(i) || !codeOf(g.code) || codeOf(r.code) !== codeOf(g.code)) return; const s = r.name ? overlap(r.name, g.name) : 0.34; if (s >= 0.34 && s > cs) { cs = s; byCode = i; } });
    if (byCode >= 0) return byCode;
    let best = -1, score = 0;
    rows.forEach((r, i) => { if (used.has(i)) return; const s = overlap(r.name, g.name); if (s > score) { score = s; best = i; } });
    return score >= 0.6 ? best : -1;
  };
  const fills = grid.map((g) => {
    const i = pick(g);
    if (i < 0) return null;
    used.add(i);
    const r = rows[i];
    return { measured: r.measured, comment: r.comment, from: `${r.code ? `${r.code} ` : ''}${r.name}` };
  });
  return { fills, unmatched: rows.filter((_, i) => !used.has(i)) };
}
