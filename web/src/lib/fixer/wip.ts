// WIP rows as canonical fields, from a grid and its column mapping. Pure.
// Rows with no PO and no style are skipped (block titles such as "Customer: Northwind" set the block's customer;
// totals are dropped). Every parsed value keeps its cell reference and original text.
import * as XLSX from 'xlsx';
import { parseCell } from './dates';
import type { DateKind, Grid, IdentityField, MilestoneKey, Sheet, SheetMap, WipRow } from './types';

const TOTAL = /^(total|sub ?total|grand total|合计|合計|总计|總計|小计|小計|tổng|tong cong|মোট|कुल)\b/i;
export const cellRef = (r: number, c: number) => XLSX.utils.encode_cell({ r, c });

export function rowsOf(sheet: Sheet, map: SheetMap, today: string): WipRow[] {
  const out: WipRow[] = [];
  const col = (f: string) => map.columns.find((c) => c.field === f)?.index;
  const poCol = col('po'), styleCol = col('style'), custCol = col('customer');
  let block: string | undefined;
  // a title row above the header often names the customer ("客人: Northwind    更新: 1/12/2026")
  for (const row of sheet.rows.slice(0, map.dataStart)) {
    const m = row.map((c) => c.t).find((t) => /(客人|客户|客戶|customer|buyer|khách hàng)\s*[:：]/i.test(t))?.match(/(?:客人|客户|客戶|customer|buyer|khách hàng)\s*[:：]\s*(.+?)(?:\s{2,}|$)/i);
    if (m) { block = m[1].trim(); break; }
  }
  for (let r = map.dataStart; r < sheet.rows.length; r++) {
    const row = sheet.rows[r]; if (!row) continue;
    const filled = row.filter((c) => c.t);
    if (!filled.length) continue;
    const po = poCol !== undefined ? row[poCol]?.t : '', style = styleCol !== undefined ? row[styleCol]?.t : '';
    if (filled.some((c) => TOTAL.test(c.t))) continue;
    if (!po && !style) {
      // a block title: one distinct value across the row ("Customer: Northwind", "SS27")
      const vals = [...new Set(filled.map((c) => c.t))];
      if (vals.length === 1 && vals[0].length < 80) block = vals[0].replace(/^(customer|buyer|客人|客户|khách hàng)\s*[:：]\s*/i, '');
      continue;
    }
    const ident: WipRow['ident'] = {}, dates: WipRow['dates'] = {}, fills: Record<string, string> = {};
    for (const c of map.columns) {
      if (c.field === 'ignore') continue;
      const cell = row[c.index] || { t: '' };
      if (cell.fill) fills[c.field] = cell.fill;
      if (c.field.includes('.')) {
        const [m, k] = c.field.split('.') as [MilestoneKey, DateKind];
        (dates[m] ||= {})[k] = { ...parseCell(cell, map.dateOrder, today), ref: cellRef(r, c.index) };
      } else if (cell.t) ident[c.field as IdentityField] = cell.t;
    }
    if (!ident.customer && block && custCol === undefined) ident.customer = block;
    out.push({ id: `${sheet.name}!${r + 1}`, sheet: sheet.name, row: r + 1, block, ident, dates, fills });
  }
  return out;
}

export function allRows(grid: Grid, maps: SheetMap[], today: string): WipRow[] {
  return maps.flatMap((m) => { const s = grid.sheets.find((x) => x.name === m.sheet); return s ? rowsOf(s, m, today) : []; });
}
