// The sample review form as a PDF (founder, 10 Dec 2026): what goes to the customer with a sample round so they
// can decide on it. Our measurements against the spec of the tech pack version the round was made to, our
// comments, and a box for THEIR decision. Server only; English, set in the Noto Latin fonts (lib/pack-pdf.ts
// carries the other scripts for the pack). The form states no decision: that is the customer's, recorded by a
// person on the sample page once they answer.
import path from 'node:path';
import fs from 'node:fs';
import PDFDocument from 'pdfkit';
import './pdf-std-font';

const DIR = path.join(process.cwd(), 'assets', 'fonts');
export type FormRow = { code: string | null; name: string; spec: number | null; tolm: number | null; tolp: number | null; measured: number | null; unit: string | null; pass: boolean | null; comment: string | null };
export type FormData = { company: string; customer: string; code: string; name: string | null; season: string | null; sample: string; size: string | null; colourway: string | null; maker: string | null; version: number | null; date: string; dispatch: string | null; rows: FormRow[]; comments: string | null; preparedBy: string };

// plain numbers: 57, 57.5, +0.5
export const n1 = (v: number | null) => (v == null ? '' : String(Math.round(v * 100) / 100));
export const diffOf = (r: Pick<FormRow, 'spec' | 'measured'>) => (r.spec == null || r.measured == null ? null : Math.round((r.measured - r.spec) * 100) / 100);
const signed = (v: number | null) => (v == null ? '' : v > 0 ? `+${n1(v)}` : n1(v));

export async function sampleFormPdf(d: FormData): Promise<Buffer> {
  const doc = new PDFDocument({ size: 'A4', margins: { top: 50, bottom: 56, left: 46, right: 46 }, bufferPages: true, info: { Title: `Sample review form ${d.code} ${d.sample}`, Author: d.company, Creator: 'VIA Merch' } });
  const chunks: Buffer[] = [];
  doc.on('data', (c: Buffer) => chunks.push(c));
  const done = new Promise<Buffer>((res, rej) => { doc.on('end', () => res(Buffer.concat(chunks))); doc.on('error', rej); });
  doc.registerFont('r', fs.readFileSync(path.join(DIR, 'NotoSans-Regular.ttf')));
  doc.registerFont('b', fs.readFileSync(path.join(DIR, 'NotoSans-Bold.ttf')));
  const L = doc.page.margins.left, W = doc.page.width - L - doc.page.margins.right;
  const INK = '#1a1a1a', SOFT = '#666666', LINE = '#bbbbbb', BAD = '#b3261e', OK = '#0b6b52';
  const room = (h: number) => { if (doc.y + h > doc.page.height - doc.page.margins.bottom) doc.addPage(); };

  doc.font('r').fontSize(9).fillColor(SOFT).text(d.company, L, doc.y);
  doc.font('b').fontSize(17).fillColor(INK).text('Sample review form', L, doc.y + 2);
  doc.y += 8;
  // the header grid: two columns of label and value
  const head: [string, string][] = [
    ['Style', `${d.code}${d.name ? `  ${d.name}` : ''}`], ['Customer', d.customer],
    ['Sample', d.sample], ['Season', d.season || ''],
    ['Size', d.size || ''], ['Colourway', d.colourway || ''],
    // the form goes to the customer: who made the sample is ours to know, never printed
    ['Made to', d.version ? `Tech pack v${d.version}` : ''], ['Date', d.date],
    ['Dispatch', d.dispatch || ''], ['', ''],
  ];
  const colW = W / 2;
  for (let i = 0; i < head.length; i += 2) {
    const y = doc.y; let h = 0;
    for (let j = 0; j < 2; j++) {
      const [k, v] = head[i + j]; const x = L + j * colW;
      doc.font('r').fontSize(7.5).fillColor(SOFT).text(k.toUpperCase(), x, y, { width: 62 });
      doc.font('b').fontSize(9.5).fillColor(INK).text(v || ' ', x + 64, y - 1.5, { width: colW - 72 });
      h = Math.max(h, doc.y - y);
    }
    doc.y = y + Math.max(h, 14) + 3;
  }
  doc.y += 6;

  // measurements
  doc.font('b').fontSize(11).fillColor(INK).text('Measurements against the specification', L, doc.y); doc.y += 4;
  const cols = [{ t: 'POM', w: 34 }, { t: 'Point of measure', w: 0 }, { t: 'Spec', w: 44 }, { t: 'Tol', w: 56 }, { t: 'Measured', w: 54 }, { t: 'Diff', w: 40 }, { t: 'Result', w: 44 }, { t: 'Comment', w: 110 }];
  cols[1].w = W - cols.reduce((n, c) => n + c.w, 0);
  const xs: number[] = []; cols.reduce((x, c, i) => { xs[i] = x; return x + c.w; }, L);
  const rowLine = (y: number) => doc.moveTo(L, y).lineTo(L + W, y).lineWidth(0.5).strokeColor(LINE).stroke();
  const header = () => { const y = doc.y; doc.rect(L, y, W, 16).fill('#eeeeee'); cols.forEach((c, i) => doc.font('b').fontSize(7.5).fillColor(INK).text(c.t, xs[i] + 3, y + 4, { width: c.w - 6, lineBreak: false })); doc.y = y + 16; };
  header();
  if (!d.rows.length) { doc.font('r').fontSize(9).fillColor(SOFT).text('No measurements were recorded for this sample.', L + 3, doc.y + 4); doc.y += 6; }
  for (const r of d.rows) {
    const diff = diffOf(r);
    const cells = [r.code || '', r.name, r.spec == null ? '' : `${n1(r.spec)}${r.unit ? ` ${r.unit}` : ''}`, r.tolm != null || r.tolp != null ? `-${n1(r.tolm ?? 0)} / +${n1(r.tolp ?? 0)}` : 'none', n1(r.measured), signed(diff), r.pass == null ? '' : r.pass ? 'Within' : 'Outside', r.comment || ''];
    doc.font('r').fontSize(8.5);
    const h = Math.max(...cells.map((c, i) => doc.heightOfString(c || ' ', { width: cols[i].w - 6 }))) + 7;
    if (doc.y + h > doc.page.height - doc.page.margins.bottom) { doc.addPage(); header(); }
    const y = doc.y;
    cells.forEach((c, i) => { doc.font(i === 6 && r.pass === false ? 'b' : 'r').fontSize(8.5).fillColor(i === 6 ? (r.pass === false ? BAD : r.pass ? OK : INK) : i === 5 && r.pass === false ? BAD : INK).text(c || ' ', xs[i] + 3, y + 3.5, { width: cols[i].w - 6 }); });
    doc.y = y + h; rowLine(doc.y);
  }
  const measured = d.rows.filter((r) => r.measured != null).length, out = d.rows.filter((r) => r.pass === false).length, noTol = d.rows.filter((r) => r.measured != null && r.pass == null).length;
  doc.y += 6;
  doc.font('r').fontSize(8.5).fillColor(SOFT).text(`${measured} of ${d.rows.length} points measured. ${out} outside tolerance.${noTol ? ` ${noTol} measured with no tolerance to judge against.` : ''} Measured flat by ${d.company}.`, L, doc.y, { width: W });
  doc.y += 12;

  room(70);
  doc.font('b').fontSize(11).fillColor(INK).text(`Comments from ${d.company}`, L, doc.y); doc.y += 3;
  doc.font('r').fontSize(9.5).fillColor(INK).text(d.comments || 'None.', L, doc.y, { width: W, lineGap: 2 });
  doc.y += 14;

  // the customer's part: a decision is theirs alone
  room(210);
  const y0 = doc.y;
  doc.font('b').fontSize(11).fillColor(INK).text(`Decision by ${d.customer}`, L + 10, y0 + 10);
  doc.font('r').fontSize(8.5).fillColor(SOFT).text('Tick one, add your comments, and return this form or reply to the message it came with.', L + 10, doc.y + 2, { width: W - 20 });
  let y = doc.y + 10;
  for (const opt of ['Approved', 'Approved with comments', 'Rejected: resubmit a new sample']) { doc.rect(L + 12, y, 10, 10).lineWidth(0.8).strokeColor(INK).stroke(); doc.font('r').fontSize(10).fillColor(INK).text(opt, L + 30, y - 1.5); y += 20; }
  doc.font('r').fontSize(8).fillColor(SOFT).text('COMMENTS', L + 10, y + 2); y += 16;
  for (let i = 0; i < 3; i++) { doc.moveTo(L + 10, y + 12).lineTo(L + W - 10, y + 12).lineWidth(0.5).strokeColor(LINE).stroke(); y += 20; }
  y += 6;
  const third = (W - 20) / 3;
  ['Name', 'Date', 'Signature'].forEach((k, i) => { const x = L + 10 + i * third; doc.font('r').fontSize(8).fillColor(SOFT).text(k.toUpperCase(), x, y); doc.moveTo(x, y + 28).lineTo(x + third - 14, y + 28).lineWidth(0.5).strokeColor(LINE).stroke(); });
  y += 40;
  doc.rect(L, y0, W, y - y0).lineWidth(0.8).strokeColor(INK).stroke();
  doc.y = y + 8;

  const range = doc.bufferedPageRange();
  for (let i = 0; i < range.count; i++) {
    doc.switchToPage(range.start + i);
    const fy = doc.page.height - 38; doc.page.margins.bottom = 0;
    doc.font('r').fontSize(7.5).fillColor(SOFT).text(`${d.company} · ${d.code} · ${d.sample} · prepared by ${d.preparedBy}, ${d.date}`, L, fy, { lineBreak: false });
    doc.text(`${i + 1} / ${range.count}`, L, fy, { width: W, align: 'right', lineBreak: false });
  }
  doc.end();
  return done;
}
