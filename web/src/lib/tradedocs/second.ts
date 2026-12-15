// The additional language of an export document (founder, 15 Dec 2026): every document is in English, and the
// person who prepares it may add one more language. Each file then carries the English first and a translated
// copy after it, marked as a translation for reference, the English prevailing.
//
// What is translated: titles, labels, column headings, descriptions, colours, compositions, payment terms, charge
// labels, the declaration and the notes. What never is: names, addresses, figures, dates, codes (PO, style, HS),
// ports, shipping marks (they must match the cartons) and payment instructions (they must match the bank). The
// amount in words stays in English. The translation is kept on the document (`data.second`, English text to
// translated text), so it is made once, checked, and fixed with the document once approved. Pure.
import { UI_EN, type DocView, type Ui } from './format';

// Languages the PDF can set with the fonts it carries (lib/pack-pdf.ts): no Arabic script, Thai or Korean yet.
export const SECOND_LANGS = ['zh', 'ja', 'vi', 'bn', 'hi', 'ta', 'tr', 'de', 'fr', 'es', 'it', 'pt'] as const;
export type SecondLang = (typeof SECOND_LANGS)[number];
// the same list as cleanDoc's in types.ts (the test checks they agree)
export const isSecond = (x: unknown): x is SecondLang => (SECOND_LANGS as readonly string[]).includes(String(x));

const TEXT_FIELDS = new Set(['description', 'colour', 'composition']);
const KEEP_NOTES = new Set(['Shipping marks', 'Payment instructions']);
const TRANSLATED_FACTS = new Set(['Payment terms']);
export const NOTICE_EN = (language: string) => `Translation into ${language} for reference. The English version prevails.`;

// every piece of English text the translated copy needs, once each
export function textsOf(views: DocView[], language: string): string[] {
  const out = new Set<string>();
  const add = (s: string | null | undefined) => { const t = (s || '').trim(); if (t && /\p{L}/u.test(t)) out.add(t); };
  for (const v of views) {
    add(v.title);
    v.parties.forEach((p) => add(p.label));
    v.facts.forEach(([k, val]) => { add(k); if (TRANSLATED_FACTS.has(k)) add(val); });
    v.table.head.forEach((h, i) => { if (v.table.fields[i] !== 'size') add(h); });
    v.table.rows.forEach((r) => r.forEach((c, i) => { if (TEXT_FIELDS.has(v.table.fields[i])) add(c); }));
    if (v.table.foot) add(v.table.foot[0]);
    v.sums.forEach(([k]) => add(k));
    v.notes.forEach((n) => { add(n.label); if (!KEEP_NOTES.has(n.label)) add(n.text); });
  }
  Object.values(UI_EN).forEach(add);
  add(NOTICE_EN(language));
  return [...out];
}

// The same document with the translated text in place. A text with no translation stays in English.
export function localView(v: DocView, map: Record<string, string>, lang: string, language: string): DocView {
  const tr = (s: string) => { const t = s.trim(); return (t && map[t]) || s; };
  const ui = Object.fromEntries(Object.entries(UI_EN).map(([k, s]) => [k, tr(s)])) as Ui;
  return {
    ...v,
    title: tr(v.title), lang,
    notice: `${tr(NOTICE_EN(language))}\n${NOTICE_EN(language)}`,
    parties: v.parties.map((p) => ({ ...p, label: tr(p.label) })),
    facts: v.facts.map(([k, val]) => [tr(k), TRANSLATED_FACTS.has(k) ? tr(val) : val] as [string, string]),
    table: {
      ...v.table,
      head: v.table.head.map((h, i) => (v.table.fields[i] === 'size' ? h : tr(h))),
      rows: v.table.rows.map((r) => r.map((c, i) => (TEXT_FIELDS.has(v.table.fields[i]) ? tr(c) : c))),
      foot: v.table.foot ? v.table.foot.map((c, i) => (i === 0 ? tr(c) : c)) : null,
    },
    sums: v.sums.map(([k, val]) => [tr(k), val] as [string, string]),
    notes: v.notes.map((n) => ({ label: tr(n.label), text: KEEP_NOTES.has(n.label) ? n.text : tr(n.text) })),
    ui,
  };
}

// A translation is taken only if it keeps every figure and code of the English: the digits, in order, and any
// word in capitals with a digit in it (a PO, style or HS code). Otherwise the English stays.
const marks = (s: string) => [...(s.match(/\d+(?:[.,]\d+)*/g) || []).map((x) => x.replace(/,/g, '')), ...(s.match(/\b[A-Z0-9][A-Z0-9-/]*\d[A-Z0-9-/]*\b/g) || [])].sort().join('|');
export function keepsFigures(en: string, local: string) { return marks(en) === marks(local); }

// what is still to translate, and the map pruned to what the document now holds
export function missing(texts: string[], map: Record<string, string>) { return texts.filter((t) => !map[t]); }
export function pruned(texts: string[], map: Record<string, string>) { const keep = new Set(texts); return Object.fromEntries(Object.entries(map).filter(([k]) => keep.has(k))); }
