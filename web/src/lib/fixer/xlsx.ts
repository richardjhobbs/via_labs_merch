// The download: the visitor's own sheets in their own column order, with the flags added as new columns and the
// flagged cells coloured (red late or ex-factory at risk, amber at risk or out of date, grey unclear). Server only.
import ExcelJS from 'exceljs';
import * as XLSX from 'xlsx';
import { LABEL } from './analysis';
import type { FixResult } from './types';

const FILL: Record<string, string> = { red: 'FFFFC7CE', amber: 'FFFFEB9C', grey: 'FFE7E6E6' };
const KIND: Record<string, string> = { exf_risk: 'Ex-factory at risk', late: 'Late', at_risk: 'At risk', wip_out_of_date: 'WIP out of date', unanswered: 'Unanswered', unclear: 'Unclear' };

export function flagText(f: FixResult['flags'][number]): string {
  const m = f.milestone ? LABEL[f.milestone] : '';
  switch (f.kind) {
    case 'exf_risk': return `${KIND[f.kind]}: planned ${f.planned}, forecast ${f.forecast}${f.detail ? ` (${f.detail})` : ''}`;
    case 'late': return `${KIND[f.kind]}: ${m} due ${f.date}, ${f.days} days late`;
    case 'at_risk': return `${KIND[f.kind]}: ${m} due ${f.date}`;
    case 'wip_out_of_date': return `${KIND[f.kind]}: ${m ? m + ', ' : ''}${f.detail}`;
    case 'unanswered': return `${KIND[f.kind]}: asked ${f.date}, no reply`;
    default: return `${KIND[f.kind]}: ${m} ${f.detail}`;
  }
}

export async function buildXlsx(r: FixResult): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'VIA Merch WIP fixer';
  const bySheet = new Map<string, FixResult['flags']>();
  for (const f of r.flags) { const s = f.poId.split('!').slice(0, -1).join('!'); (bySheet.get(s) || bySheet.set(s, []).get(s)!).push(f); }
  for (const t of r.table) {
    const ws = wb.addWorksheet(t.sheet.slice(0, 31).replace(/[\\/?*[\]:]/g, ' '));
    const width = Math.max(t.header.length, ...t.rows.map((x) => x.cells.length));
    const head = [...Array.from({ length: width }, (_, i) => t.header[i] || ''), 'VIA flags', 'VIA forecast ex-factory', 'VIA chat'];
    ws.addRow(head).font = { bold: true };
    const rowOf = new Map<number, number>();
    t.rows.forEach((row, i) => { ws.addRow(row.cells); rowOf.set(row.r, i + 2); });
    const flags = bySheet.get(t.sheet) || [];
    for (const card of r.pos.filter((p) => p.sheet === t.sheet)) {
      const n = rowOf.get(card.row); if (!n) continue;
      const fs = flags.filter((f) => f.poId === card.id);
      const xl = ws.getRow(n);
      xl.getCell(width + 1).value = fs.filter((f) => f.kind !== 'wip_out_of_date' && f.kind !== 'unanswered').map(flagText).join('\n');
      xl.getCell(width + 2).value = card.milestones.find((m) => m.key === 'exf' && !m.estimated)?.forecast || '';
      xl.getCell(width + 3).value = fs.filter((f) => f.kind === 'wip_out_of_date' || f.kind === 'unanswered').map((f) => `${flagText(f)} (${f.quote?.sender}, ${f.quote?.at.replace('T', ' ')}: "${f.quote?.text.replace(/\n/g, ' ').slice(0, 200)}")`).join('\n');
      xl.getCell(width + 1).alignment = xl.getCell(width + 3).alignment = { wrapText: true, vertical: 'top' };
      const worst = fs.find((f) => f.severity === 'red') || fs.find((f) => f.severity === 'amber') || fs[0];
      if (worst) xl.getCell(width + 1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: FILL[worst.severity] } };
      for (const f of fs) {
        if (!f.cell?.ref) continue;
        const { c } = XLSX.utils.decode_cell(f.cell.ref);
        const cell = xl.getCell(c + 1);
        if (!cell.fill || (cell.fill as ExcelJS.FillPattern).fgColor?.argb !== FILL.red) cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: FILL[f.severity] } };
      }
    }
    ws.getColumn(width + 1).width = 48; ws.getColumn(width + 2).width = 14; ws.getColumn(width + 3).width = 60;
    ws.views = [{ state: 'frozen', ySplit: 1 }];
  }
  const sum = wb.addWorksheet('VIA summary');
  sum.addRow(['VIA Merch WIP check', r.today]).font = { bold: true };
  for (const [k, v] of Object.entries(r.counts)) sum.addRow([k, v]);
  sum.addRow([]);
  sum.addRow(['Chase drafts']).font = { bold: true };
  for (const d of r.drafts) { sum.addRow([d.party, d.text]); if (d.english !== d.text) sum.addRow(['', d.english]); }
  sum.getColumn(2).width = 90; sum.getColumn(2).alignment = { wrapText: true, vertical: 'top' };
  return Buffer.from(await wb.xlsx.writeBuffer());
}
