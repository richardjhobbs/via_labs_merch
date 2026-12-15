// The pack for the factory as a PDF in the recipient's language (lib/pack.ts): one document with the customer's
// confirmed answers beside each section, set from the marked text `packText(..., true)` after translation.
// Server only. Fonts are the Noto families in web/assets/fonts; a line mixes scripts by runs, since no one font
// holds Latin, Chinese and Bengali. Scripts with no font here (Arabic, Thai, Korean and others) are not set:
// `pdfReady` says so and the caller falls back to the English text.
import path from 'node:path';
import fs from 'node:fs';
import PDFDocument from 'pdfkit';
import './pdf-std-font';

const DIR = path.join(process.cwd(), 'assets', 'fonts');
type Script = 'latin' | 'cjk' | 'bn' | 'hi' | 'ta';
const FILES: Record<string, string> = {
  latin: 'NotoSans-Regular.ttf', 'latin-b': 'NotoSans-Bold.ttf', sc: 'NotoSansSC-Regular.otf', jp: 'NotoSansJP-Regular.otf',
  bn: 'NotoSansBengali-Regular.ttf', 'bn-b': 'NotoSansBengali-Bold.ttf', hi: 'NotoSansDevanagari-Regular.ttf', 'hi-b': 'NotoSansDevanagari-Bold.ttf',
  ta: 'NotoSansTamil-Regular.ttf', 'ta-b': 'NotoSansTamil-Bold.ttf',
};
const scriptOf = (cp: number): Script | 'danda' | 'unset' | null =>
  cp === 0x964 || cp === 0x965 ? 'danda'
    : cp >= 0x980 && cp <= 0x9ff ? 'bn'
      : cp >= 0x900 && cp <= 0x97f ? 'hi'
        : cp >= 0xb80 && cp <= 0xbff ? 'ta'
          : (cp >= 0x2e80 && cp <= 0x9fff) || (cp >= 0xf900 && cp <= 0xfaff) || (cp >= 0xff00 && cp <= 0xffef) || (cp >= 0x20000 && cp <= 0x2ffff) ? 'cjk'
            : (cp >= 0x590 && cp <= 0x8ff) || (cp >= 0xa00 && cp <= 0xb7f) || (cp >= 0xc00 && cp <= 0x10ff) || (cp >= 0x1100 && cp <= 0x11ff) || (cp >= 0x1780 && cp <= 0x18af) || (cp >= 0xac00 && cp <= 0xd7af) || (cp >= 0xfb1d && cp <= 0xfeff) ? 'unset'
              : cp === 0x200c || cp === 0x200d ? null : 'latin';

// Can every character be set with the fonts here? Arabic script (Urdu), Thai, Korean and others cannot.
export const pdfReady = (text: string) => { for (const ch of text) if (scriptOf(ch.codePointAt(0) as number) === 'unset') return false; return true; };

// Split a line into runs of one script. Joiners and the danda stay with the script before them; spaces between
// two runs of the same script stay inside it, so Bengali or Chinese words are not cut at every space.
export function runs(text: string): { script: Script; text: string }[] {
  const out: { script: Script; text: string }[] = [];
  for (const ch of text) {
    const k = scriptOf(ch.codePointAt(0) as number), last = out[out.length - 1];
    const script: Script = k === null || k === 'danda' ? (last?.script ?? (k === 'danda' ? 'hi' : 'latin')) : k === 'unset' ? 'latin' : k;
    if (last && last.script === script) last.text += ch; else out.push({ script, text: ch });
  }
  // a short neutral run (space, digits, punctuation) between two runs of one script is kept apart only when the font lacks it
  return out;
}

// One font for a whole piece of text (a table cell): the first script in it that is not Latin, since every Noto
// family here also holds Latin letters and figures. Used by the export documents (lib/tradedocs/pdf.ts).
export function fontFor(text: string, bold: boolean, lang = 'en'): { key: string; file: string } {
  const s = runs(text || '').find((r) => r.script !== 'latin')?.script || 'latin';
  const key = s === 'cjk' ? (lang.startsWith('ja') ? 'jp' : 'sc') : bold ? `${s}-b` : s;
  return { key, file: path.join(DIR, FILES[key]) };
}

export type PdfMeta = { company: string; code: string; version: number | null; lang: string; date: string; extract: boolean };

export async function packPdf(marked: string, meta: PdfMeta): Promise<Buffer> {
  const doc = new PDFDocument({ size: 'A4', margins: { top: 54, bottom: 60, left: 50, right: 50 }, bufferPages: true, info: { Title: `${meta.code}${meta.version ? ` v${meta.version}` : ''}`, Author: meta.company, Creator: 'VIA Merch' } });
  const chunks: Buffer[] = [];
  doc.on('data', (c: Buffer) => chunks.push(c));
  const done = new Promise<Buffer>((res, rej) => { doc.on('end', () => res(Buffer.concat(chunks))); doc.on('error', rej); });
  const loaded = new Set<string>();
  const cjk = meta.lang.startsWith('ja') ? 'jp' : 'sc';
  const setFont = (script: Script, bold: boolean) => {
    const key = script === 'cjk' ? cjk : bold ? `${script}-b` : script;
    if (!loaded.has(key)) { doc.registerFont(key, fs.readFileSync(path.join(DIR, FILES[key]))); loaded.add(key); }
    doc.font(key);
  };
  const L = doc.page.margins.left, W = doc.page.width - L - doc.page.margins.right;
  const INK = '#1a1a1a', SOFT = '#666666', ACCENT = '#0b6b52';
  // one line of mixed scripts, wrapped inside `width` from `x`
  const write = (text: string, o: { x?: number; width?: number; size?: number; bold?: boolean; color?: string; gap?: number } = {}) => {
    const x = o.x ?? L, width = o.width ?? W - (x - L), rs = runs(text || ' ');
    doc.fontSize(o.size ?? 9.5).fillColor(o.color ?? INK);
    rs.forEach((r, i) => { setFont(r.script, !!o.bold); if (i === 0) doc.text(r.text, x, doc.y, { width, continued: i < rs.length - 1, lineGap: 2 }); else doc.text(r.text, { width, continued: i < rs.length - 1, lineGap: 2 }); });
    if (o.gap) doc.y += o.gap;
  };
  const room = (h: number) => { if (doc.y + h > doc.page.height - doc.page.margins.bottom) doc.addPage(); };

  write(meta.company, { size: 9, color: SOFT });
  let first = true;
  for (const raw of marked.replace(/\r/g, '').split('\n')) {
    const line = raw.trimEnd();
    if (!line.trim()) { doc.y += 5; continue; }
    let m: RegExpMatchArray | null;
    if ((m = line.match(/^\s*#\s+(.*)$/)) || first) { write(m ? m[1] : line.replace(/^\s*#+\s*/, ''), { size: 16, bold: true, gap: 4 }); first = false; continue; }
    if ((m = line.match(/^\s*##\s+(.*)$/))) {
      room(46); doc.y += 6;
      doc.moveTo(L, doc.y).lineTo(L + W, doc.y).lineWidth(0.6).strokeColor('#cccccc').stroke(); doc.y += 6;
      write(m[1], { size: 11, bold: true, gap: 3 }); continue;
    }
    if ((m = line.match(/^\s*###\s+(.*)$/))) { room(40); doc.y += 4; write(m[1], { size: 9.5, bold: true, color: ACCENT, gap: 2 }); continue; }
    if ((m = line.match(/^\s*>\s?(.*)$/))) {
      room(24); const y0 = doc.y;
      write(m[1], { x: L + 22, bold: true, color: ACCENT, gap: 3 });
      // the bar beside a confirmed answer (only when the answer stayed on one page)
      if (doc.y > y0) doc.rect(L + 14, y0, 2, doc.y - y0 - 4).fill(ACCENT);
      continue;
    }
    if ((m = line.match(/^\s*-\s+(.*)$/))) { room(16); const y = doc.y; write('•', { x: L + 2, width: 10 }); doc.y = y; write(m[1], { x: L + 14, gap: 1.5 }); continue; }
    if ((m = line.match(/^\s*(\d{1,2}[.)])\s+(.*)$/))) { room(16); const y = doc.y; write(m[1], { x: L, width: 18, color: SOFT }); doc.y = y; write(m[2], { x: L + 20, gap: 1.5 }); continue; }
    room(16); write(line.trim(), { gap: 1.5 });
  }
  // footer on every page: who, what, when, page n of m
  const range = doc.bufferedPageRange();
  for (let i = 0; i < range.count; i++) {
    doc.switchToPage(range.start + i);
    const y = doc.page.height - 40; doc.page.margins.bottom = 0;
    setFont('latin', false); doc.fontSize(7.5).fillColor(SOFT);
    const left = runs(`${meta.company} · ${meta.code}${meta.version ? ` v${meta.version}` : ''} · ${meta.date}`);
    let x = L; for (const r of left) { setFont(r.script, false); doc.fontSize(7.5).text(r.text, x, y, { lineBreak: false }); x += doc.widthOfString(r.text); }
    setFont('latin', false); doc.text(`${i + 1} / ${range.count}`, L, y, { width: W, align: 'right', lineBreak: false });
  }
  doc.end();
  return done;
}
