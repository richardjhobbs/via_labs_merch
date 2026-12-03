// The deterministic part of a run: grid → mapping → rows, chat → events, then the analysis. Pure.
// The run route wraps this with the model steps (mapping of unsure columns, chat events the rules miss, drafts).
import { analyse } from './analysis';
import { habitOrder } from './dates';
import { ruleEvents } from './events';
import { mapSheet } from './headers';
import { allRows, rowsOf } from './wip';
import type { Chat, ChatEvent, ColumnMap, FixResult, Grid, Sheet, SheetMap } from './types';

export function mapGrid(grid: Grid, overrides: Record<string, ColumnMap[]> = {}): SheetMap[] {
  // a Japanese workbook (kana in its top rows) writes m/d when no date can tell
  const habit = habitOrder(grid.sheets.flatMap((s) => s.rows.slice(0, 15).flat().map((c) => c.t)));
  const first = grid.sheets.map((s) => mapSheet(s, { fallbackOrder: habit })).filter(Boolean) as SheetMap[];
  // one date order for the workbook when a sheet cannot tell on its own
  const votes = first.map((m) => m.dateOrder);
  const md = votes.filter((v) => v === 'md').length, dm = votes.filter((v) => v === 'dm').length;
  const fallback = md > dm ? 'md' : dm > md ? 'dm' : habit;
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

// After the visitor fixes a column on the result page: the stored parsed table (never the file) is read again with
// the corrected mapping, and the chat events found on the run are applied again. Unanswered questions carry over.
export function reanalyse(r: FixResult, sheet: string, index: number, field: ColumnMap['field']) {
  const maps: SheetMap[] = r.wip.sheets.map((m) => ({ ...m, columns: m.columns.map((c) => (m.sheet === sheet && c.index === index ? { ...c, field, confidence: 1, source: 'person' as const } : c)) }));
  const rows = maps.flatMap((m) => {
    const t = r.table.find((x) => x.sheet === m.sheet); if (!t) return [];
    const cells: Sheet['rows'] = [];
    const last = Math.max(m.dataStart, ...t.rows.map((x) => x.r));
    for (let i = 0; i < last; i++) cells.push([]);
    cells[m.dataStart - 1] = t.header.map((h) => ({ t: h }));
    for (const x of t.rows) cells[x.r - 1] = x.cells.map((c) => ({ t: c }));
    return rowsOf({ name: m.sheet, rows: cells }, m, r.today);
  });
  const events = r.chat?.events || [];
  const byMsg = new Map(events.map((e) => [e.msg, e]));
  const chat: Chat | null = r.chat ? { platform: 'text', messages: [...byMsg.values()].map((e) => ({ i: e.msg, at: e.at, day: e.at.slice(0, 10), sender: e.sender, text: e.text })), people: r.chat.people, dropped: 0 } : null;
  const a = analyse(rows, chat, events, r.today);
  // the unanswered flags of the run stand (they need the whole chat, which is not stored)
  const drop = new Set(a.flags.filter((f) => f.kind === 'unanswered').map((f) => f.id));
  a.flags = a.flags.filter((f) => !drop.has(f.id));
  for (const p of a.pos) p.flags = p.flags.filter((id) => !drop.has(id));
  const carried = r.flags.filter((f) => f.kind === 'unanswered').filter((f) => a.pos.some((p) => p.po === f.po));
  for (const f of carried) { const card = a.pos.find((p) => p.po === f.po)!; const id = `u${f.id}`; a.flags.push({ ...f, id, poId: card.id }); card.flags.push(id); }
  a.counts.unanswered = carried.length; a.counts.flags = a.flags.length;
  return { maps, ...a, partyLang: Object.keys(a.partyLang).length ? a.partyLang : partyLangOf(r) };
}
const partyLangOf = (r: FixResult) => Object.fromEntries(r.drafts.map((d) => [d.party, d.script === 'roman' ? `${d.language}-Latn` : d.language]));
