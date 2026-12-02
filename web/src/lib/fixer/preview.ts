// What the free preview shows before the email gate: the counts, the three worst late items in full, one draft.
// The rest of the table is never sent to the browser before the gate (the blurred rows are placeholders).
import { PREVIEW_FULL_ITEMS } from './constants';
import type { Draft, Flag, FixResult, PoCard } from './types';

export type Preview = { today: string; counts: FixResult['counts']; top: { flag: Flag; card: PoCard }[]; hidden: number; draft: Draft | null; notes: string[]; mapped: { sheet: string; columns: number; mapped: number }[] };

export function previewOf(r: FixResult): Preview {
  const worst = r.flags.filter((f) => f.kind === 'late' || f.kind === 'exf_risk').sort((a, b) => (b.kind === 'exf_risk' ? 1 : 0) - (a.kind === 'exf_risk' ? 1 : 0) || b.days - a.days);
  const top: Preview['top'] = [];
  for (const f of worst) {
    if (top.length >= PREVIEW_FULL_ITEMS) break;
    if (top.some((t) => t.card.id === f.poId)) continue;
    const card = r.pos.find((p) => p.id === f.poId); if (card) top.push({ flag: f, card });
  }
  const shown = new Set(top.map((t) => t.card.id));
  const firstParty = r.drafts.find((d) => d.flagIds.some((id) => r.flags.find((f) => f.id === id && shown.has(f.poId)))) || r.drafts[0] || null;
  return {
    today: r.today, counts: r.counts, top, hidden: r.pos.filter((p) => !shown.has(p.id) && p.flags.length).length, draft: firstParty, notes: r.notes,
    mapped: r.wip.sheets.map((m) => ({ sheet: m.sheet, columns: m.columns.filter((c) => c.header).length, mapped: m.columns.filter((c) => c.header && c.field !== 'ignore').length })),
  };
}
