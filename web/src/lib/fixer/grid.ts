// A WIP workbook (xlsx, xls, csv) as a grid of cell text, read in the visitor's browser with SheetJS so the file
// never leaves the device; only the grid is sent to the run route. Pure apart from SheetJS; safe in the browser.
import * as XLSX from 'xlsx';
import { MAX_ROWS } from './constants';
import type { Cell, Grid, Sheet } from './types';

const MAX_COLS = 80;

// File signatures: an .xlsx is a zip (PK), an .xls is OLE (D0 CF 11 E0), a csv is text. Anything else is refused,
// and so is a workbook carrying macros (vbaProject.bin in the zip, or an .xlsm/.xls with a VBA project).
export function sniff(name: string, head: Uint8Array): { kind: Grid['kind'] } | { error: 'type' } {
  const ext = (name.split('.').pop() || '').toLowerCase();
  const zip = head[0] === 0x50 && head[1] === 0x4b, ole = head[0] === 0xd0 && head[1] === 0xcf && head[2] === 0x11 && head[3] === 0xe0;
  if (ext === 'xlsx' && zip) return { kind: 'xlsx' };
  if (ext === 'xls' && (ole || zip)) return { kind: 'xls' };
  if (ext === 'csv' && !zip && !ole && !head.slice(0, 512).some((b) => b === 0)) return { kind: 'csv' };
  return { error: 'type' };
}

const hex = (c?: { rgb?: string } | null) => (c?.rgb && /^[0-9a-f]{6,8}$/i.test(c.rgb) ? c.rgb.slice(-6).toUpperCase() : undefined);

export function gridFromBytes(name: string, bytes: Uint8Array): { grid: Grid } | { error: 'type' | 'macro' | 'empty' | 'rows' } {
  const s = sniff(name, bytes.slice(0, 8));
  if ('error' in s) return { error: 'type' };
  let wb: XLSX.WorkBook;
  try {
    wb = s.kind === 'csv'
      ? XLSX.read(new TextDecoder('utf-8').decode(bytes), { type: 'string', raw: true })
      : XLSX.read(bytes, { type: 'array', cellStyles: true, cellDates: false, bookVBA: true });
  } catch { return { error: 'type' }; }
  if ((wb as XLSX.WorkBook & { vbaraw?: unknown }).vbaraw) return { error: 'macro' };
  const sheets: Sheet[] = [];
  let total = 0;
  for (const sn of wb.SheetNames) {
    const ws = wb.Sheets[sn]; if (!ws || !ws['!ref']) continue;
    const range = XLSX.utils.decode_range(ws['!ref']);
    const rows: Cell[][] = [];
    for (let r = range.s.r; r <= Math.min(range.e.r, range.s.r + MAX_ROWS + 30); r++) {
      const row: Cell[] = [];
      for (let c = range.s.c; c <= Math.min(range.e.c, range.s.c + MAX_COLS); c++) {
        const cell = ws[XLSX.utils.encode_cell({ r, c })] as XLSX.CellObject | undefined;
        if (!cell || cell.v == null) { row.push({ t: '' }); continue; }
        const out: Cell = { t: String(cell.w ?? cell.v).trim() };
        if (cell.t === 'n' && typeof cell.v === 'number') { out.n = cell.v; if (cell.z && XLSX.SSF.is_date(String(cell.z))) out.date = true; }
        if (cell.t === 'd' && cell.v instanceof Date) out.t = cell.v.toISOString().slice(0, 10);
        const fill = hex((cell as XLSX.CellObject & { s?: { fgColor?: { rgb?: string }; patternType?: string } }).s?.fgColor);
        if (fill && fill !== 'FFFFFF' && fill !== '000000') out.fill = fill;
        row.push(out);
      }
      rows.push(row);
    }
    // unmerge: every cell of a merged range carries the top-left value (the header detector ignores title rows)
    const merges = (ws['!merges'] || []).map((m) => ({ s: { r: m.s.r - range.s.r, c: m.s.c - range.s.c }, e: { r: m.e.r - range.s.r, c: m.e.c - range.s.c } }));
    for (const m of merges) {
      const top = rows[m.s.r]?.[m.s.c]; if (!top) continue;
      for (let r = m.s.r; r <= m.e.r; r++) for (let c = m.s.c; c <= m.e.c; c++) if (rows[r] && (r !== m.s.r || c !== m.s.c)) rows[r][c] = { ...top, fill: rows[r][c]?.fill ?? top.fill };
    }
    while (rows.length && rows[rows.length - 1].every((c) => !c.t)) rows.pop();
    if (!rows.length) continue;
    total += rows.length;
    sheets.push({ name: sn, rows, merges });
  }
  if (!sheets.length) return { error: 'empty' };
  if (total > MAX_ROWS + 60 * sheets.length) return { error: 'rows' };
  return { grid: { file: name, kind: s.kind, sheets } };
}

// The server checks a grid it is sent: shape, sizes and plain strings only.
export function checkGrid(g: unknown): Grid | null {
  if (!g || typeof g !== 'object') return null;
  const x = g as Grid;
  if (typeof x.file !== 'string' || !['xlsx', 'xls', 'csv'].includes(x.kind) || !Array.isArray(x.sheets) || x.sheets.length > 30) return null;
  let rows = 0;
  for (const s of x.sheets) {
    if (typeof s.name !== 'string' || !Array.isArray(s.rows)) return null;
    rows += s.rows.length;
    for (const r of s.rows) {
      if (!Array.isArray(r) || r.length > MAX_COLS + 1) return null;
      for (const c of r) if (!c || typeof c.t !== 'string' || c.t.length > 500 || (c.n !== undefined && typeof c.n !== 'number')) return null;
    }
  }
  if (rows > MAX_ROWS + 60 * x.sheets.length) return null;
  return { file: x.file.slice(0, 200), kind: x.kind, sheets: x.sheets.map((s) => ({ name: s.name.slice(0, 100), rows: s.rows.map((r) => r.map((c) => ({ t: c.t, ...(c.n !== undefined ? { n: c.n } : {}), ...(c.date ? { date: true } : {}), ...(typeof c.fill === 'string' && /^[0-9A-F]{6}$/i.test(c.fill) ? { fill: c.fill } : {}) }))), merges: (s.merges || []).slice(0, 500) })) };
}
