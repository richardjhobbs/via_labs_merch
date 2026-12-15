// The invoice and the packing list as PDFs, drawn from the same table model as the Excel file and the screen
// (lib/tradedocs/format.ts). Server only. A document that is not approved carries DRAFT across every page.
import fs from 'node:fs';
import PDFDocument from 'pdfkit';
import '../pdf-std-font';
import { fontFor, pdfReady, runs } from '../pack-pdf';
import type { DocView } from './format';

const INK = '#1a1a1a', SOFT = '#666666', LINE = '#bbbbbb', FILL = '#f1f1ee';

// One file, one or more copies of the document (the English, then a translated copy), each from a new page.
export async function docPdf(views: DocView | DocView[], o: { draft: boolean; company: string; void?: boolean }): Promise<Buffer> {
  const all = Array.isArray(views) ? views : [views], v0 = all[0];
  const wide = all.some((x) => x.table.head.length > 9);
  const doc = new PDFDocument({ size: 'A4', layout: wide ? 'landscape' : 'portrait', margins: { top: 42, bottom: 48, left: 40, right: 40 }, bufferPages: true, info: { Title: `${v0.title} ${v0.number}`.trim(), Author: o.company, Creator: 'VIA Merch' } });
  const chunks: Buffer[] = [];
  doc.on('data', (c: Buffer) => chunks.push(c));
  const done = new Promise<Buffer>((res, rej) => { doc.on('end', () => res(Buffer.concat(chunks))); doc.on('error', rej); });
  const loaded = new Set<string>();
  // a script with no font here is set in the Latin face rather than failing the document
  let lang = 'en';
  const font = (text: string, bold = false) => { const f = fontFor(pdfReady(text) ? text : '', bold, lang); if (!loaded.has(f.key)) { doc.registerFont(f.key, fs.readFileSync(f.file)); loaded.add(f.key); } doc.font(f.key); };
  const L = doc.page.margins.left, W = doc.page.width - L - doc.page.margins.right, bottom = () => doc.page.height - doc.page.margins.bottom;
  // Text in one script is set in one piece. Left-aligned text that mixes scripts (a Bengali or Chinese name with
  // Latin figures and punctuation) is set run by run, each in a font that holds it, so no sign is left as a box.
  const put = (text: string, x: number, y: number, width: number, s: { size?: number; bold?: boolean; color?: string; align?: 'left' | 'right' | 'center' } = {}) => {
    const rs = pdfReady(text) && (s.align ?? 'left') === 'left' ? runs(text) : [];
    doc.fontSize(s.size ?? 8.5).fillColor(s.color ?? INK);
    if (rs.length < 2) { font(text, s.bold); doc.text(text, x, y, { width, align: s.align ?? 'left', lineGap: 1.5 }); return; }
    rs.forEach((r, i) => { font(r.text, s.bold); const o = { width, continued: i < rs.length - 1, lineGap: 1.5 }; if (i === 0) doc.text(r.text, x, y, o); else doc.text(r.text, o); });
  };
  const high = (text: string, width: number, size = 8.5, bold = false) => { font(text, bold); return doc.fontSize(size).heightOfString(text || ' ', { width, lineGap: 1.5 }); };

  const starts: number[] = [];
  for (const v of all) {
  if (starts.length) doc.addPage();
  starts.push(doc.bufferedPageRange().start + doc.bufferedPageRange().count - 1);
  lang = v.lang;
  // ---- head: title, number and date, then the parties side by side
  put(v.title, L, doc.y, W, { size: 15, bold: true, align: 'center' });
  doc.y += 6;
  if (v.notice) { put(v.notice, L, doc.y, W, { size: 8, color: SOFT, align: 'center' }); doc.y += 6; }
  const y0 = doc.y;
  put(v.seller, L, y0, W * 0.6, { size: 10, bold: true });
  put(`${v.ui.no} ${v.number || v.ui.unnumbered}`, L + W * 0.6, y0, W * 0.4, { size: 10, bold: true, align: 'right' });
  put(v.date ? `${v.ui.date}: ${v.date}` : '', L + W * 0.6, y0 + 14, W * 0.4, { align: 'right' });
  doc.y = y0 + 30;
  const pw = W / Math.max(2, Math.min(4, v.parties.length)) - 8;
  const py = doc.y;
  let maxY = py;
  v.parties.forEach((p, i) => {
    const x = L + (i % 4) * (pw + 8);
    put(p.label.toUpperCase(), x, py, pw, { size: 7, color: SOFT });
    put(p.text, x, py + 10, pw);
    maxY = Math.max(maxY, doc.y);
  });
  doc.y = maxY + 8;
  // ---- facts in three columns
  const fw = W / 3;
  for (let i = 0; i < v.facts.length; i += 3) {
    const y = doc.y; let rowMax = y;
    v.facts.slice(i, i + 3).forEach(([k, val], j) => { const x = L + j * fw; put(k, x, y, fw * 0.4 - 4, { size: 7.5, color: SOFT }); put(val, x + fw * 0.4, y, fw * 0.6 - 8, { size: 8.5 }); rowMax = Math.max(rowMax, doc.y); });
    doc.y = rowMax + 2;
  }
  doc.y += 8;

  // ---- the table, its heading repeated on every page
  const t = v.table, sum = t.weight.reduce((a, b) => a + b, 0), widths = t.weight.map((w) => (w / sum) * W), size = t.head.length > 13 ? 6.5 : t.head.length > 9 ? 7.5 : 8;
  const xs = widths.reduce<number[]>((a, w, i) => [...a, i ? a[i - 1] + widths[i - 1] : L], []);
  const row = (cells: string[], s: { bold?: boolean; fill?: boolean } = {}) => {
    const h = Math.max(...cells.map((c, i) => high(c, widths[i] - 6, size, s.bold))) + 7;
    if (doc.y + h > bottom()) { doc.addPage(); if (!s.fill) row(t.head, { bold: true, fill: true }); }
    const y = doc.y;
    if (s.fill) doc.rect(L, y, W, h).fill(FILL);
    cells.forEach((c, i) => put(c, xs[i] + 3, y + 3.5, widths[i] - 6, { size, bold: s.bold, align: t.right[i] ? 'right' : 'left' }));
    doc.moveTo(L, y + h).lineTo(L + W, y + h).lineWidth(0.4).strokeColor(LINE).stroke();
    doc.y = y + h;
  };
  if (t.head.length) {
    doc.moveTo(L, doc.y).lineTo(L + W, doc.y).lineWidth(0.6).strokeColor(INK).stroke();
    row(t.head, { bold: true, fill: true });
    for (const r of t.rows) row(r);
    if (t.foot) row(t.foot, { bold: true });
  }
  doc.y += 8;
  const room = (h: number) => { if (doc.y + h > bottom()) doc.addPage(); };
  // ---- sums on the right, then the amount in words: kept on one page, so a total is never parted from its charges
  room(v.sums.length * 13 + (v.words ? high(v.words, W, 8.5, true) + 10 : 0));
  for (const [k, val] of v.sums) { const y = doc.y, last = k === v.sums[v.sums.length - 1][0] && !!v.words; put(k, L + W * 0.45, y, W * 0.33, { align: 'right', bold: last, size: last ? 9.5 : 8.5 }); put(val, L + W * 0.78, y, W * 0.22, { align: 'right', bold: last, size: last ? 9.5 : 8.5 }); doc.y = Math.max(doc.y, y + 12); }
  if (v.words) { doc.y += 4; put(v.words, L, doc.y, W, { bold: true }); }
  doc.y += 8;
  for (const nt of v.notes) { room(Math.min(120, high(nt.text, W) + 14)); put(nt.label.toUpperCase(), L, doc.y, W, { size: 7, color: SOFT }); put(nt.text, L, doc.y + 1, W); doc.y += 6; }
  // ---- signature
  room(54); doc.y += 12;
  const sy = doc.y;
  doc.moveTo(L + W * 0.6, sy + 28).lineTo(L + W, sy + 28).lineWidth(0.5).strokeColor(INK).stroke();
  put(`${v.ui.onBehalf} ${v.seller}`, L + W * 0.6, sy, W * 0.4, { size: 8 });
  put(v.signatory || v.ui.signature, L + W * 0.6, sy + 32, W * 0.4, { size: 8, color: SOFT });
  }

  const range = doc.bufferedPageRange();
  for (let i = 0; i < range.count; i++) {
    doc.switchToPage(range.start + i);
    doc.page.margins.bottom = 0;
    if (o.draft || o.void) {
      const word = o.void ? 'VOID' : 'DRAFT, NOT APPROVED';
      doc.save(); doc.rotate(-30, { origin: [doc.page.width / 2, doc.page.height / 2] }); font(word, true);
      doc.fontSize(o.void ? 110 : 52).fillColor('#cc0000').opacity(0.13).text(word, 0, doc.page.height / 2 - 40, { width: doc.page.width, align: 'center', lineBreak: false }); doc.restore(); doc.opacity(1);
    }
    const k = starts.filter((s) => s <= range.start + i).length - 1, v = all[Math.max(0, k)];
    lang = v.lang; font(v.title, false); doc.fontSize(7).fillColor(SOFT);
    doc.text(`${v.title} ${v.number}`.trim(), L, doc.page.height - 30, { width: W / 2, lineBreak: false });
    doc.text(`${i + 1} / ${range.count}`, L, doc.page.height - 30, { width: W, align: 'right', lineBreak: false });
  }
  doc.end();
  return done;
}
