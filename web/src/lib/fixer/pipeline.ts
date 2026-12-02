// The deterministic part of a run: grid → mapping → rows, chat → events, then the analysis. Pure.
// The run route wraps this with the model steps (mapping of unsure columns, chat events the rules miss, drafts).
import { analyse } from './analysis';
import { ruleEvents } from './events';
import { mapSheet } from './headers';
import { allRows } from './wip';
import type { Chat, ChatEvent, ColumnMap, FixResult, Grid, SheetMap } from './types';

export function mapGrid(grid: Grid, overrides: Record<string, ColumnMap[]> = {}): SheetMap[] {
  const first = grid.sheets.map((s) => mapSheet(s)).filter(Boolean) as SheetMap[];
  // one date order for the workbook when a sheet cannot tell on its own
  const votes = first.map((m) => m.dateOrder);
  const fallback = votes.filter((v) => v === 'md').length > votes.filter((v) => v === 'dm').length ? 'md' : 'dm';
  const maps = grid.sheets.map((s) => mapSheet(s, { fallbackOrder: fallback })).filter(Boolean) as SheetMap[];
  for (const m of maps) {
    const o = overrides[m.sheet]; if (!o) continue;
    for (const c of o) { const col = m.columns.find((x) => x.index === c.index); if (col) Object.assign(col, { field: c.field, confidence: c.confidence, source: c.source }); }
  }
  return maps;
}

export function tableOf(grid: Grid, maps: SheetMap[]): FixResult['table'] {
  return maps.map((m) => {
    const s = grid.sheets.find((x) => x.name === m.sheet)!;
    return { sheet: m.sheet, header: m.columns.map((c) => c.header), rows: s.rows.slice(m.dataStart).map((row, i) => ({ r: m.dataStart + i + 1, cells: row.map((c) => c.t) })).filter((x) => x.cells.some(Boolean)) };
  });
}

export function deterministic(grid: Grid, chat: Chat | null, today: string, opts: { overrides?: Record<string, ColumnMap[]>; extraEvents?: ChatEvent[] } = {}) {
  const maps = mapGrid(grid, opts.overrides);
  const rows = allRows(grid, maps, today);
  const pos = [...new Set(rows.map((r) => r.ident.po).filter(Boolean) as string[])];
  const styles = new Map(rows.filter((r) => r.ident.style && r.ident.po).map((r) => [r.ident.style!, r.ident.po!]));
  const events = chat ? [...ruleEvents(chat, pos, styles), ...(opts.extraEvents || [])] : [];
  const a = analyse(rows, chat, events, today);
  return { maps, rows, events, ...a, table: tableOf(grid, maps) };
}
