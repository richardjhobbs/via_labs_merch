// The price quote to the customer as a PDF (docs/costing.md, Stage B): the style, the price per piece and its
// terms, as an owner or manager approved it. Server only; English, Noto Latin fonts. It carries no cost line, no
// margin and no factory's name, and it is fixed when the draft is written.
import path from 'node:path';
import fs from 'node:fs';
import PDFDocument from 'pdfkit';
import './pdf-std-font';

const DIR = path.join(process.cwd(), 'assets', 'fonts');
export type QuoteData = { company: string; customer: string; code: string; name: string | null; season: string | null; ref: string; date: string; currency: string; price: number; quantity: number | null; incoterm: string | null; leadTime: string | null; validUntil: string | null; payment: string | null; notes: string | null; preparedBy: string; approvedBy: string | null };
export const priceText = (cur: string, v: number) => `${cur} ${v.toLocaleString('en-GB', { minimumFractionDigits: 2, maximumFractionDigits: 4 })}`;

export async function quotePdf(d: QuoteData): Promise<Buffer> {
  const doc = new PDFDocument({ size: 'A4', margins: { top: 56, bottom: 56, left: 50, right: 50 }, bufferPages: true, info: { Title: `Quote ${d.ref} ${d.code}`, Author: d.company, Creator: 'VIA Merch' } });
  const chunks: Buffer[] = [];
  doc.on('data', (c: Buffer) => chunks.push(c));
  const done = new Promise<Buffer>((res, rej) => { doc.on('end', () => res(Buffer.concat(chunks))); doc.on('error', rej); });
  doc.registerFont('r', fs.readFileSync(path.join(DIR, 'NotoSans-Regular.ttf')));
  doc.registerFont('b', fs.readFileSync(path.join(DIR, 'NotoSans-Bold.ttf')));
  const L = doc.page.margins.left, W = doc.page.width - L - doc.page.margins.right;
  const INK = '#1a1a1a', SOFT = '#666666', LINE = '#bbbbbb';

  doc.font('r').fontSize(9).fillColor(SOFT).text(d.company, L, doc.y);
  doc.font('b').fontSize(18).fillColor(INK).text('Price quote', L, doc.y + 2);
  doc.font('r').fontSize(9.5).fillColor(SOFT).text(`${d.ref} · ${d.date}`, L, doc.y + 2);
  doc.y += 14;
  const pair = (k: string, v: string | null) => {
    if (!v) return;
    const y = doc.y;
    doc.font('r').fontSize(8).fillColor(SOFT).text(k.toUpperCase(), L, y + 1.5, { width: 120 });
    doc.font('b').fontSize(10.5).fillColor(INK).text(v, L + 126, y, { width: W - 126 });
    doc.y = Math.max(doc.y, y + 15) + 5;
    doc.moveTo(L, doc.y - 2.5).lineTo(L + W, doc.y - 2.5).lineWidth(0.4).strokeColor(LINE).stroke();
    doc.y += 3;
  };
  pair('For', d.customer);
  pair('Style', `${d.code}${d.name ? `  ${d.name}` : ''}`);
  pair('Season', d.season);
  doc.y += 8;
  const y0 = doc.y;
  doc.rect(L, y0, W, 62).fill('#f1f1f1');
  doc.font('r').fontSize(8).fillColor(SOFT).text(`PRICE PER PIECE${d.incoterm ? `, ${d.incoterm.toUpperCase()}` : ''}`, L + 14, y0 + 12);
  doc.font('b').fontSize(24).fillColor(INK).text(priceText(d.currency, d.price), L + 14, y0 + 24);
  doc.y = y0 + 76;
  pair('Quantity', d.quantity != null ? `${d.quantity.toLocaleString('en-GB')} pieces` : null);
  pair('Terms', d.incoterm);
  pair('Lead time', d.leadTime);
  pair('Payment', d.payment);
  pair('Valid until', d.validUntil);
  if (d.notes) { doc.y += 8; doc.font('b').fontSize(10.5).fillColor(INK).text('Notes', L, doc.y); doc.font('r').fontSize(10).fillColor(INK).text(d.notes, L, doc.y + 3, { width: W, lineGap: 2 }); }
  doc.y += 18;
  doc.font('r').fontSize(8.5).fillColor(SOFT).text(`This quote is for the style as specified${d.quantity != null ? ' and the quantity stated' : ''}. A change to the specification, the materials or the quantity may change the price. It is an offer until an order is confirmed in writing.`, L, doc.y, { width: W, lineGap: 1.5 });

  const range = doc.bufferedPageRange();
  for (let i = 0; i < range.count; i++) {
    doc.switchToPage(range.start + i);
    const fy = doc.page.height - 38; doc.page.margins.bottom = 0;
    doc.font('r').fontSize(7.5).fillColor(SOFT).text(`${d.company} · ${d.ref} · prepared by ${d.preparedBy}${d.approvedBy ? `, approved by ${d.approvedBy}` : ''}`, L, fy, { lineBreak: false });
    doc.text(`${i + 1} / ${range.count}`, L, fy, { width: W, align: 'right', lineBreak: false });
  }
  doc.end();
  return done;
}
