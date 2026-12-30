// The shape of an update's text. Bodies stay plain text (they are translated as text), written to a small convention
// that the desk, the email and the support agent all read the same way:
//   - blocks are separated by a blank line; the first block is the summary
//   - a block whose first line is not a list item and is followed by "- " lines is a section: that line is its headline
//     ("## Headline" also works, on its own line)
//   - "- Lead. The rest of the sentence." is a list item; the text up to the first full stop is shown as its headline
//   - "![caption](url)" on its own line is an image; one before the first section is the update's lead image
//   - "[Label](https://...)" on its own line is a button; the first is drawn solid, the rest outlined
export type UpdateImage = { url: string; caption: string };
export type UpdateItem = { lead: string; text: string };
export type UpdateSection = { heading: string | null; paras: string[]; items: UpdateItem[]; images: UpdateImage[] };
export type UpdateButton = { label: string; url: string };
export type ParsedUpdate = { summary: string; hero: UpdateImage | null; sections: UpdateSection[]; buttons: UpdateButton[] };

const IMG = /^!\[([^\]]*)\]\((\S+?)\)\s*$/;
const BTN = /^\[([^\]]{1,60})\]\((https:\/\/[^\s)]+)\)\s*$/;
const ITEM = /^\s*[-•*]\s+/;

export function splitLead(s: string): UpdateItem {
  const m = s.match(/^(.{2,90}?[.。:：])\s+([\s\S]+)$/) || s.match(/^(.{2,90}?[。：])([\s\S]+)$/);
  return m ? { lead: m[1].replace(/[.:：。]$/, '').trim(), text: m[2].trim() } : { lead: '', text: s.trim() };
}

export function parseUpdate(body: string): ParsedUpdate {
  const blocks = body.replace(/\r/g, '').split(/\n\s*\n/).map((b) => b.split('\n').map((l) => l.trimEnd()).filter((l) => l.trim())).filter((b) => b.length);
  const out: ParsedUpdate = { summary: '', hero: null, sections: [], buttons: [] };
  let cur: UpdateSection = { heading: null, paras: [], items: [], images: [] };
  const flush = () => { if (cur.heading || cur.paras.length || cur.items.length || cur.images.length) out.sections.push(cur); };
  const start = (heading: string | null) => { flush(); cur = { heading, paras: [], items: [], images: [] }; };
  for (const lines of blocks) {
    let i = 0;
    const first = lines[0].trim();
    if (/^#{1,3}\s+/.test(first)) { start(first.replace(/^#{1,3}\s+/, '')); i = 1; }
    else if (!ITEM.test(first) && !IMG.test(first) && lines.length > 1 && lines.slice(1).some((l) => ITEM.test(l)) && first.length <= 90) { start(first.replace(/[:：]$/, '')); i = 1; }
    else if (!ITEM.test(first) && !IMG.test(first) && !BTN.test(first) && cur.items.length) start(null); // a paragraph after a list closes that section
    let para: string[] = [];
    const endPara = () => { if (para.length) { cur.paras.push(para.join(' ')); para = []; } };
    for (; i < lines.length; i++) {
      const l = lines[i].trim(), img = l.match(IMG), btn = l.match(BTN);
      if (btn) { endPara(); out.buttons.push({ label: btn[1].trim(), url: btn[2] }); }
      else if (img) {
        endPara();
        const im = { caption: img[1].trim(), url: img[2] };
        if (!out.hero && !out.sections.length && !cur.heading) out.hero = im; else cur.images.push(im);
      } else if (ITEM.test(l)) { endPara(); cur.items.push(splitLead(l.replace(ITEM, ''))); }
      else if (cur.items.length && !para.length && /^\s{2,}/.test(lines[i])) cur.items[cur.items.length - 1].text += ' ' + l; // continuation of an item
      else para.push(l);
    }
    endPara();
  }
  flush();
  // the summary is the opening paragraph; it is not repeated in the first section
  const s0 = out.sections[0];
  if (s0 && !s0.heading && s0.paras.length) { out.summary = s0.paras.shift()!; if (!s0.paras.length && !s0.items.length && !s0.images.length) out.sections.shift(); }
  return out;
}

// the first sentence, for short views (the email, the desk's latest three); with several, as many whole sentences as fit
export function firstSentence(s: string, max = 220, several = false): string {
  const parts = s.match(/[^.!?。！？]+[.!?。！？]+(\s+|$)|[^.!?。！？]+$/g) || [s];
  let t = parts[0].trim();
  if (several) for (const p of parts.slice(1)) { if ((t + ' ' + p.trim()).length > max) break; t += ' ' + p.trim(); }
  return t.length > max ? t.slice(0, max - 1).replace(/\s+\S*$/, '') + '…' : t;
}

// Image lines are kept out of translation so their addresses cannot be changed: each becomes a numbered marker,
// and restore puts the original lines back (a marker the translation lost is appended at the end). A button line
// keeps its address the same way, and its label is translated: "[[BTN1]] Label".
export function protectImages(body: string): { text: string; restore: (t: string) => string } {
  const lines: string[] = [], btns: { label: string; url: string }[] = [];
  const text = body.split('\n').map((l) => {
    const b = l.trim().match(BTN);
    if (b) { btns.push({ label: b[1].trim(), url: b[2] }); return `[[BTN${btns.length}]] ${b[1].trim()}`; }
    return IMG.test(l.trim()) ? (lines.push(l.trim()), `[[IMG${lines.length}]]`) : l;
  }).join('\n');
  return {
    text,
    restore: (t) => {
      let r = t;
      lines.forEach((l, i) => { const k = `[[IMG${i + 1}]]`; r = r.includes(k) ? r.replace(k, l) : `${r}\n\n${l}`; });
      btns.forEach((b, i) => {
        const re = new RegExp(`^.*\\[\\[BTN${i + 1}\\]\\](.*)$`, 'm'), m = r.match(re);
        const label = (m?.[1] || '').replace(/[\[\]()]/g, '').trim().slice(0, 60) || b.label;
        const line = `[${label}](${b.url})`;
        r = m ? r.replace(re, () => line) : `${r}\n\n${line}`;
      });
      return r;
    },
  };
}
