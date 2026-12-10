import { test } from 'node:test';
import assert from 'node:assert/strict';
import { assessTechPack, gradedValues, isSizeRange, findingCounts, querySheet } from './assess';
import type { TechPack } from './records';

const base = (over: Partial<TechPack> = {}): TechPack => ({
  kind: 'tech_pack', style_code: 'TM-101', style_name: 'Camo tee', season: 'SS27', customer: 'Acme', version_label: 'v1', date: null,
  category: 'knit tee', description: null, gender: null, sizes: 'S-XL', fabric_summary: null,
  colourways: [{ name: 'Navy', code: null, standard: '19-4024 TPX' }], print_colours: [],
  bom: [{ kind: 'fabric', item: 'Shell fabric', description: 'single jersey', composition: '100% cotton', construction: null, weight: '180 gsm', colour: 'Navy', supplier: null, placement: 'body', qty: null }, { kind: 'label', item: 'Main label', description: 'woven, 40 x 15 mm', composition: null, construction: null, weight: null, colour: null, supplier: null, placement: 'centre back neck', qty: '1' }],
  poms: [{ code: 'A', name: 'Chest width', tol_minus: 1, tol_plus: 1, unit: 'cm', base_size: 'M', base_value: 52, by_size: 'S:50, M:52, L:54, XL:56' }],
  construction: ['Twin needle hem 2 cm'], labelling: 'Main label at centre back neck', packaging: 'Single polybag', testing: 'Per customer manual', notes: null,
  target_price: null, currency: null, target_delivery: null, lang: 'en', ...over,
});
const codes = (tp: TechPack) => assessTechPack(tp).map((f) => f.code);

test('a complete tech pack raises nothing', () => { assert.deepEqual(codes(base()), []); });

test('graded values in the forms tech packs use', () => {
  assert.deepEqual(gradedValues('S:50, M:52, L:54'), [{ size: 'S', value: 50 }, { size: 'M', value: 52 }, { size: 'L', value: 54 }]);
  assert.deepEqual(gradedValues('34=68,5; 36=70'), [{ size: '34', value: 68.5 }, { size: '36', value: 70 }]);
  assert.deepEqual(gradedValues(''), []);
  assert.equal(isSizeRange('XS-XL'), true); assert.equal(isSizeRange('One size'), false); assert.equal(isSizeRange('S, M, L'), true); assert.equal(isSizeRange(null), false);
});

test('missing essentials block', () => {
  const fs = assessTechPack(base({ bom: [], poms: [], fabric_summary: null }));
  assert.equal(fs.find((f) => f.code === 'bom_empty')?.severity, 'blocker');
  assert.equal(fs.find((f) => f.code === 'pom_empty')?.severity, 'blocker');
  assert.ok(codes(base({ bom: [base().bom[1]] })).includes('no_fabric'));
  assert.ok(!codes(base({ bom: [base().bom[1]], fabric_summary: '100% cotton jersey 180 gsm' })).includes('no_fabric'));
});

test('fabric, colour and trim gaps are questions', () => {
  const tp = base({ colourways: [{ name: 'Navy', code: null, standard: null }], bom: [{ ...base().bom[0], composition: null, weight: null }, { kind: 'trim', item: 'Zip', description: null, composition: null, construction: null, weight: null, colour: null, supplier: null, placement: null, qty: null }] });
  const c = codes(tp);
  for (const k of ['colour_no_standard', 'fabric_no_composition', 'fabric_no_weight', 'trim_unspecified']) assert.ok(c.includes(k), k);
  // composition or weight written in the description counts
  assert.ok(!codes(base({ bom: [{ ...base().bom[0], composition: null, weight: null, description: '95% cotton 5% elastane jersey 200gsm' }] })).some((k) => k.startsWith('fabric_no')));
});

test('measurement chart checks', () => {
  const pom = base().poms[0];
  assert.ok(codes(base({ poms: [{ ...pom, tol_minus: null, tol_plus: null }] })).includes('pom_no_tolerance'));
  assert.ok(codes(base({ poms: [{ ...pom, by_size: null }] })).includes('pom_no_grading'));
  assert.ok(!codes(base({ sizes: 'One size', poms: [{ ...pom, by_size: null }] })).includes('pom_no_grading'));
  assert.ok(codes(base({ poms: [{ ...pom, base_value: null, by_size: null }] })).includes('pom_no_value'));
  assert.ok(codes(base({ poms: [pom, { ...pom, code: 'B', name: 'Body length', unit: 'in' }] })).includes('pom_units_mixed'));
  assert.ok(codes(base({ poms: [pom, { ...pom, base_value: 54 }] })).includes('pom_duplicate'));
  assert.ok(codes(base({ poms: [{ ...pom, tol_plus: 10 }] })).includes('pom_tolerance_wide'));
  assert.ok(codes(base({ poms: [{ ...pom, by_size: 'S:50, M:52, L:51, XL:56' }] })).includes('pom_grade_reverses'));
  assert.ok(codes(base({ poms: [{ ...pom, by_size: 'S:50, M:52, L:54, XL:65' }] })).includes('pom_grade_jump'));
  assert.ok(!codes(base({ poms: [{ ...pom, by_size: 'S:2, M:2, L:2, XL:2' }] })).some((k) => k.startsWith('pom_grade')));
});

test('artwork without a placement, and what is not stated', () => {
  assert.ok(codes(base({ print_colours: [{ name: 'C1', code: '#445533', standard: null }] })).includes('artwork_no_placement'));
  assert.ok(!codes(base({ print_colours: [{ name: 'C1', code: '#445533', standard: null }], construction: ['Chest print 8 cm below neck seam, centred, 28 cm wide'] })).includes('artwork_no_placement'));
  const f = assessTechPack(base({ labelling: null, packaging: null, testing: null, bom: [base().bom[0]] })).find((x) => x.code === 'not_stated');
  assert.equal(f?.severity, 'note'); assert.equal(f?.ref, 'labelling, packaging, testing');
});

test('a spec sheet is not asked for a BOM, a BOM not for measurements, a brief for nothing', () => {
  assert.ok(!codes(base({ kind: 'spec', bom: [] })).some((k) => k.startsWith('bom') || k === 'no_fabric'));
  assert.ok(!codes(base({ kind: 'bom', poms: [] })).some((k) => k.startsWith('pom')));
  assert.deepEqual(codes(base({ kind: 'brief', bom: [], poms: [] })), []);
});

test('counts and the query sheet', () => {
  assert.deepEqual(findingCounts([{ severity: 'blocker', status: 'open' }, { severity: 'query', status: 'asked' }, { severity: 'note' }]), { blocker: 1, query: 0, note: 1, open: 2, total: 3 });
  const s = querySheet({ code: 'TM-101', name: 'Camo tee' }, 'tech pack v1', ['Which fabric weight?', ' Which tolerance? ']);
  assert.ok(s.startsWith('Style TM-101 Camo tee, tech pack v1')); assert.ok(s.includes('1. Which fabric weight?\n\n2. Which tolerance?')); assert.ok(s.includes('how we will proceed unless you advise otherwise')); assert.ok(s.includes('Nothing here stops us starting')); assert.ok(!/please confirm/i.test(s));  const p = querySheet({ code: 'TM-101', name: null }, null, ['Hem 2 or 3 cm?', { text: 'Send the logo file.', blocker: true }]);
  assert.ok(p.indexOf('NEEDED BEFORE WE CAN START THE SAMPLE\n\n1. Send the logo file.') < p.indexOf('HOW WE WILL PROCEED UNLESS YOU ADVISE OTHERWISE\n\n2. Hem 2 or 3 cm?')); assert.ok(p.includes('We need your answer on one point before we can start')); assert.ok(!p.includes('Nothing here stops us'));
});
