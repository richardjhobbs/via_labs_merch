// The invoice and packing list as one Excel workbook, two sheets, from the same table model as the PDF
// (lib/tradedocs/format.ts): the customer's headings in the customer's order, figures as numbers so their
// system or their accountant can add them up. Server only.
import ExcelJS from 'exceljs';
import type { DocView } from './format';

const places = (s: string) => { const i = s.indexOf('.'); return i < 0 ? '#,##0' : `#,##0.${'0'.repeat(s.length - i - 1)}`; };
const asNumber = (s: string) => { const n = Number(s.replace(/,/g, '')); return s !== '' && /^-?[\d,]+(\.\d+)?$/.test(s) && Number.isFinite(n) ? n : null; };

function sheet(wb: ExcelJS.Workbook, name: string, v: DocView, mark: string | null) {
  const ws = wb.addWorksheet(name, { pageSetup: { paperSize: 9, orientation: v.table.head.length > 9 ? 'landscape' : 'portrait', fitToPage: true, fitToWidth: 1, fitToHeight: 0 } });
  const cols = Math.max(4, v.table.head.length);
  const line = (cells: (string | number | null)[], o: { bold?: boolean; size?: number; fill?: boolean } = {}) => {
    const r = ws.addRow(cells);
    r.eachCell((c) => { c.font = { bold: !!o.bold, size: o.size || 10 }; c.alignment = { vertical: 'top', wrapText: true }; if (o.fill) c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF1F1EE' } }; });
    return r;
  };
  const title = line([v.title], { bold: true, size: 14 }); ws.mergeCells(title.number, 1, title.number, cols); title.getCell(1).alignment = { horizontal: 'center' };
  if (mark) { const m = line([mark], { bold: true }); ws.mergeCells(m.number, 1, m.number, cols); m.getCell(1).font = { bold: true, color: { argb: 'FFCC0000' } }; m.getCell(1).alignment = { horizontal: 'center' }; }
  if (v.notice) { const n = line([v.notice]); ws.mergeCells(n.number, 1, n.number, cols); n.getCell(1).alignment = { horizontal: 'center' }; }
  line([v.ui.no, v.number, v.ui.date, v.date], { bold: true });
  ws.addRow([]);
  for (const p of v.parties) { const r = line([p.label, p.text]); r.getCell(1).font = { bold: true, size: 10 }; ws.mergeCells(r.number, 2, r.number, cols); r.height = Math.max(15, 13 * p.text.split('\n').length); }
  ws.addRow([]);
  for (const [k, val] of v.facts) { const r = line([k, val]); r.getCell(1).font = { bold: true, size: 10 }; ws.mergeCells(r.number, 2, r.number, Math.min(cols, 4)); }
  ws.addRow([]);
  const t = v.table;
  const head = line(t.head, { bold: true, fill: true });
  head.eachCell((c) => { c.border = { top: { style: 'thin' }, bottom: { style: 'thin' } }; });
  const body = (cells: string[], bold = false) => {
    const r = line(cells.map((c, i) => (t.right[i] ? asNumber(c) ?? c : c)), { bold });
    r.eachCell((c, i) => { if (t.right[i - 1]) { c.alignment = { horizontal: 'right', vertical: 'top' }; if (typeof c.value === 'number') c.numFmt = places(cells[i - 1]); } c.border = { bottom: { style: 'hair' } }; });
  };
  for (const r of t.rows) body(r);
  if (t.foot) body(t.foot, true);
  ws.addRow([]);
  for (const [k, val] of v.sums) { const r = ws.addRow([]); r.getCell(Math.max(1, cols - 1)).value = k; r.getCell(cols).value = asNumber(val) ?? val; if (asNumber(val) != null) r.getCell(cols).numFmt = places(val); r.getCell(Math.max(1, cols - 1)).font = { bold: true }; r.getCell(Math.max(1, cols - 1)).alignment = { horizontal: 'right' }; r.getCell(cols).alignment = { horizontal: 'right' }; r.getCell(cols).font = { bold: true }; }
  if (v.words) { const r = line([v.words], { bold: true }); ws.mergeCells(r.number, 1, r.number, cols); }
  for (const nt of v.notes) { ws.addRow([]); line([nt.label], { bold: true }); const r = line([nt.text]); ws.mergeCells(r.number, 1, r.number, cols); r.height = Math.max(15, 13 * nt.text.split('\n').length); }
  ws.addRow([]); ws.addRow([]);
  const s = line([`${v.ui.onBehalf} ${v.seller}`]); ws.mergeCells(s.number, 1, s.number, cols);
  if (v.signatory) { const g = line([v.signatory]); ws.mergeCells(g.number, 1, g.number, cols); }
  const sum = t.weight.reduce((a, b) => a + b, 0) || 1, total = t.head.length > 9 ? 150 : 110;
  ws.columns.forEach((c, i) => { c.width = Math.max(9, Math.round(((t.weight[i] || sum / cols) / sum) * total)); });
  if (ws.columns[0]) ws.columns[0].width = Math.max(ws.columns[0].width || 0, 16);
}

export async function docXlsx(invoice: DocView, packing: DocView | null, o: { company: string; mark: string | null; second?: { invoice: DocView; packing: DocView | null } | null }): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'VIA Merch'; wb.company = o.company; wb.created = new Date();
  sheet(wb, 'Invoice', invoice, o.mark);
  if (packing) sheet(wb, 'Packing list', packing, o.mark);
  // the translated copy on sheets of its own, after the English
  if (o.second) { const tag = o.second.invoice.lang.toUpperCase(); sheet(wb, `Invoice ${tag}`, o.second.invoice, o.mark); if (o.second.packing) sheet(wb, `Packing list ${tag}`, o.second.packing, o.mark); }
  return Buffer.from(await wb.xlsx.writeBuffer());
}
