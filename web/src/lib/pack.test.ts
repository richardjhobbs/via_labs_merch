import test from 'node:test';
import assert from 'node:assert/strict';
import { buildPack, extractFor, mentions, packText, packCount, type Clarification } from './pack';
import type { TechPack } from './records';

const tp = {
  kind: 'tech_pack', style_code: 'MC-2714', style_name: 'Veste Atelier', season: 'AW27', customer: 'Maison Corvelle', version_label: 'v2', date: null, category: 'woven jacket', description: 'Unlined work jacket', gender: null, sizes: 'S-XL', fabric_summary: 'Cotton twill 280 gsm',
  colourways: [{ name: 'Navy', code: null, standard: '19-4024 TCX' }], print_colours: [{ name: 'Ecru', code: '#eee8d5', standard: null }],
  bom: [
    { kind: 'fabric', item: 'Shell fabric', description: 'twill', composition: '100% cotton', construction: '3/1', weight: '280 gsm', colour: 'Navy', supplier: 'Tessitura Bianchi', placement: null, qty: '1.9 m' },
    { kind: 'trim', item: 'Chest embroidery', description: 'logo', composition: null, construction: null, weight: null, colour: 'Ecru', supplier: null, placement: 'left chest', qty: '1' },
    { kind: 'trim', item: 'Button', description: '4 hole corozo 20L', composition: null, construction: null, weight: null, colour: 'Navy', supplier: null, placement: 'front', qty: '5' },
  ],
  poms: [{ code: 'A', name: 'Chest', tol_minus: 1, tol_plus: 1, unit: 'cm', base_size: 'M', base_value: 56, by_size: 'S:54, L:58' }],
  construction: ['Hem 3 cm, twin needle'], labelling: 'Main label at centre back', packaging: null, testing: 'REACH', notes: null, target_price: 18.5, currency: 'EUR', target_delivery: null, lang: 'fr',
} as TechPack;
const c = (area: Clarification['area'], ref: string | null, detail: string, answer: string): Clarification => ({ area, ref, detail, answer, decided_at: '2026-12-10T08:00:00Z' });
const clar = [
  c('bom', 'Shell fabric', 'Shell fabric weight is given as 280 gsm on page 1 and 300 gsm in the BOM.', '280 gsm.'),
  c('artwork', 'Chest embroidery', 'Chest embroidery has no size.', '6 cm wide, 3 cm below the shoulder seam.'),
  c('bom', 'Button', 'Sketch shows 4 buttons, BOM says 5.', '5 buttons.'),
  c('pom', 'Sleeve length', 'Sleeve length grading reverses at L.', 'L is 66 cm.'),
  c('construction', null, 'Hem is 3 cm in the notes and 2 cm on the sketch.', '3 cm.'),
];

test('the pack sets each confirmed answer beside its section and never carries the target price', () => {
  const p = buildPack({ code: 'MC-2714', name: 'Veste Atelier' }, 2, tp, clar);
  assert.equal(p.clar.materials.length, 3);
  assert.equal(p.clar.measurements.length, 1);
  assert.equal(p.clar.construction.length, 1);
  assert.equal(packCount(p), 5);
  const text = packText(p, 'Nice Tones');
  assert.ok(!/18[.,]5|target/i.test(text));
  assert.ok(text.includes('Customer: Maison Corvelle'));
  assert.ok(text.includes('Confirmed by the customer: 6 cm wide'));
  assert.ok(text.indexOf('MEASUREMENTS') < text.indexOf('L is 66 cm'));
});

test('a supplier gets only its own lines and the answers about them, without the customer', () => {
  const p = extractFor(buildPack({ code: 'MC-2714', name: null }, 2, tp, clar), [{ kind: 'trim', item: 'Chest embroidery' }]);
  assert.deepEqual(p.bom.map((b) => b.item), ['Chest embroidery']);
  assert.deepEqual(p.clar.materials.map((x) => x.answer), ['6 cm wide, 3 cm below the shoulder seam.']);
  assert.equal(p.poms.length, 0);
  assert.equal(p.construction.length, 0);
  assert.equal(p.customer, null);
  assert.equal(p.printColours.length, 1);
  const text = packText(p, null);
  assert.ok(!text.includes('Corvelle'));
  assert.ok(!text.includes('Button'));
  assert.ok(!text.includes('280 gsm'));
  assert.ok(!text.includes('Tessitura'));
});

test('a mill gets the fabric line and the main fabric, no print colours', () => {
  const p = extractFor(buildPack({ code: 'MC-2714', name: null }, 2, tp, clar), [{ kind: 'fabric', item: 'shell fabric' }]);
  assert.deepEqual(p.bom.map((b) => b.item), ['Shell fabric']);
  assert.equal(p.head.fabric, 'Cotton twill 280 gsm');
  assert.equal(p.printColours.length, 0);
  assert.deepEqual(p.clar.materials.map((x) => x.answer), ['280 gsm.']);
});

test('a clarification is about a material only when it names it', () => {
  assert.equal(mentions(clar[2], 'Button'), true);
  assert.equal(mentions(clar[2], 'Zip'), false);
  assert.equal(mentions(clar[0], 'Shell'), true);
  assert.equal(mentions(clar[4], 'He'), false);
});

test('marked text sets the PDF and unmark gives the same message back', async () => {
  const { unmark } = await import('./pack');
  const { runs, pdfReady, packPdf } = await import('./pack-pdf');
  const p = buildPack({ code: 'ST-9', name: 'Polo' }, 2, { style_code: 'ST-9', bom: [{ kind: 'trim', item: 'Buttons', description: '18L' }], poms: [], construction: ['Twin needle hem'], colourways: [], print_colours: [] } as never, [{ area: 'bom', ref: 'Buttons', detail: 'Button colour?', answer: 'DTM', decided_at: '2026-12-08T00:00:00Z' }]);
  const marked = packText(p, 'Nice Tones', true);
  assert.match(marked, /^# Style ST-9/);
  assert.match(marked, /^## MATERIALS$/m);
  assert.match(marked, /^> Confirmed by the customer: DTM/m);
  assert.equal(unmark(marked), packText(p, 'Nice Tones'));
  assert.deepEqual(runs('面料 100% 棉').map((r) => r.script), ['cjk', 'latin', 'cjk']);
  assert.deepEqual(runs('গ্রাহক: ১০০।').map((r) => r.script), ['bn', 'latin', 'bn']);
  assert.equal(pdfReady('Vải chính 面料 কাপড়'), true);
  assert.equal(pdfReady('کپڑا'), false);
  const pdf = await packPdf(marked + '\n面料 কাপড়', { company: 'Nice Tones', code: 'ST-9', version: 2, lang: 'zh', date: '10 Dec 2026', extract: false });
  assert.equal(pdf.subarray(0, 5).toString(), '%PDF-');
  assert.ok(pdf.length > 3000 && pdf.length < 600000);
});

test('a handed-over file is sorted by a clear name: a company document never opens a style', async () => {
  const { sortByName } = await import('./documents');
  assert.equal(sortByName('RH-TH-Imports-company-profile.pdf'), 'company');
  assert.equal(sortByName('Proforma PI-2291.pdf'), 'company');
  assert.equal(sortByName('PO 48845.xlsx'), 'company');
  assert.equal(sortByName('RHTH-SS27-001-tech-pack.pdf'), 'style');
  assert.equal(sortByName('ST-100 BOM v2.xlsx'), 'style');
  assert.equal(sortByName('scan0042.pdf'), null);
});

test('a material specification never says the same thing twice', async () => {
  const { specParts } = await import('./pack');
  assert.deepEqual(specParts({ description: '2x2 rib', composition: '95% cotton 5% elastane', construction: '2x2 rib', weight: '380 gsm' }), ['2x2 rib', '95% cotton 5% elastane', '380 gsm']);
  assert.deepEqual(specParts({ description: '100% polyester 40/2', composition: '100% polyester', construction: null, weight: null }), ['100% polyester 40/2']);
  assert.deepEqual(specParts({ description: 'Brushed back fleece', composition: '80% cotton 20% polyester', construction: null, weight: '300 gsm' }), ['Brushed back fleece', '80% cotton 20% polyester', '300 gsm']);
});
