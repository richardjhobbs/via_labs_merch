import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_RULES, buildUp, cleanRules, cmLine, compare, fromMaterials, lineAmount, parseQty, scenarios, upliftAt, type Line, type Rules } from './calc';

const rules = (o: Partial<Rules> = {}): Rules => ({ ...DEFAULT_RULES, ...o });
const line = (o: Partial<Line>): Line => ({ group: 'fabric', item: 'x', consumption: null, unit: null, wastage_pct: null, unit_price: null, amount: null, source: 'manual', ...o });

test('a line is consumption with wastage times unit price, else the stated amount', () => {
  assert.equal(lineAmount(line({ consumption: 1.5, unit_price: 4, wastage_pct: 4 })), 6.24);
  assert.equal(lineAmount(line({ amount: 0.35 })), 0.35);
  assert.equal(lineAmount(line({ consumption: 1.5 })), null);
});

test('CM comes from minutes, minute cost and efficiency', () => {
  const l = cmLine(18, rules({ minute_cost: 0.06, efficiency_pct: 60 }))!;
  assert.equal(l.unit_price, 0.1);
  assert.equal(lineAmount(l), 1.8);
  assert.equal(cmLine(18, rules()), null);
  assert.equal(cmLine(0, rules({ minute_cost: 0.06 })), null);
});

test('the build-up: provisions on direct cost, margin on the selling price', () => {
  const lines = [line({ consumption: 1.5, unit_price: 4 }), line({ group: 'trim', amount: 1 }), line({ group: 'labour', amount: 3 })];
  const b = buildUp(lines, rules({ overhead_pct: 10, finance_pct: 2, commission_pct: 5, margin_pct: 15 }));
  assert.equal(b.direct, 10);
  assert.equal(b.overhead, 1);
  assert.equal(b.finance, 0.2);
  assert.equal(b.cost, 11.2);
  assert.equal(b.price, 14); // 11.2 / (1 - 0.20)
  assert.equal(b.at?.margin_pct, 15);
  assert.equal(b.unpriced, 0);
});

test('an export allowance lowers the price needed for the same margin', () => {
  const lines = [line({ amount: 8 })];
  const without = buildUp(lines, rules({ margin_pct: 20 })), withIt = buildUp(lines, rules({ margin_pct: 20, allowance_pct: 4 }));
  assert.equal(without.price, 10);
  assert.equal(withIt.price, 9.52);
  assert.ok(withIt.at!.margin_pct > 19.9 && withIt.at!.margin_pct < 20.1);
});

test('a given price reads the margin at that price, and may be a loss', () => {
  const b = buildUp([line({ amount: 9 })], rules({ commission_pct: 5 }), { price: 10 });
  assert.equal(b.at?.profit, 0.5);
  assert.equal(b.at?.margin_pct, 5);
  assert.equal(buildUp([line({ amount: 12 })], rules(), { price: 10 }).at?.margin_pct, -20);
});

test('percentages that leave nothing give no price, never a negative one', () => {
  assert.equal(buildUp([line({ amount: 5 })], rules({ commission_pct: 50, margin_pct: 60 })).price, null);
});

test('a line with no price is counted, not guessed', () => {
  const b = buildUp([line({ amount: 5 }), line({ consumption: 2 })], rules());
  assert.equal(b.direct, 5);
  assert.equal(b.unpriced, 1);
});

test('volume breaks: the uplift of the break the quantity falls in', () => {
  const breaks = [{ from: 0, uplift_pct: 12 }, { from: 1000, uplift_pct: 5 }, { from: 5000, uplift_pct: 0 }];
  assert.equal(upliftAt(breaks, 300), 12);
  assert.equal(upliftAt(breaks, 1000), 5);
  assert.equal(upliftAt(breaks, 9000), 0);
  assert.equal(upliftAt(breaks, null), 0);
  const s = scenarios([line({ amount: 10 })], rules({ breaks, margin_pct: 20 }), { qty: 300, price: 14 });
  assert.deepEqual(s.map((x) => x.qty), [300, 1000, 5000]);
  assert.deepEqual(s.map((x) => x.cost), [11.2, 10.5, 10]);
  assert.equal(s[2].price, 12.5);
  assert.equal(s[0].margin_at_price, 20);
});

test('quantities as a tech pack writes them', () => {
  assert.deepEqual(parseQty('1.45 m'), { consumption: 1.45, unit: 'm' });
  assert.deepEqual(parseQty('0,35 kg'), { consumption: 0.35, unit: 'kg' });
  assert.deepEqual(parseQty('2'), { consumption: 2, unit: null });
  assert.deepEqual(parseQty('as required'), { consumption: null, unit: null });
});

test('materials become lines; another currency needs a rate a person entered', () => {
  const mats = [
    { id: 'a', kind: 'fabric', item: 'Jersey', qty: '1.2 m', price: 3, currency: 'USD', status: 'approved' },
    { id: 'b', kind: 'label', item: 'Main label', qty: '1 pc', price: 0.5, currency: 'CNY', status: 'to_source' },
    { id: 'c', kind: 'trim', item: 'Old zip', qty: '1', price: 1, currency: 'USD', status: 'rejected' },
  ];
  const noRate = fromMaterials(mats, rules(), 'USD');
  assert.equal(noRate.length, 2);
  assert.equal(noRate[0].wastage_pct, 3);
  assert.equal(lineAmount(noRate[0]), 3.708);
  assert.equal(noRate[1].group, 'trim');
  assert.equal(noRate[1].unit_price, null);
  assert.match(noRate[1].note || '', /no rate for CNY/);
  const withRate = fromMaterials(mats, rules({ fx: { CNY: 0.14 } }), 'USD');
  assert.equal(withRate[1].unit_price, 0.07);
});

test('rules from a form are bounded and unknown keys dropped', () => {
  const r = cleanRules({ margin_pct: '18', overhead_pct: -4, commission_pct: 900, minute_cost: '0.055', hack: 1, breaks: [{ from: '3000', uplift_pct: 0 }, { from: 0, uplift_pct: '10' }], fx: { cny: '0.14', dollars: 1, EUR: -2 } });
  assert.equal(r.margin_pct, 18);
  assert.equal(r.overhead_pct, 0);
  assert.equal(r.commission_pct, 50);
  assert.equal(r.minute_cost, 0.055);
  assert.deepEqual(r.breaks, [{ from: 0, uplift_pct: 10 }, { from: 3000, uplift_pct: 0 }]);
  assert.deepEqual(r.fx, { CNY: 0.14 });
  assert.equal((r as unknown as Record<string, unknown>).hack, undefined);
});

test('beside a factory quote, group by group, in our currency', () => {
  const ours = buildUp([line({ amount: 4 }), line({ group: 'labour', amount: 2 })], rules({ overhead_pct: 10, margin_pct: 20 }));
  const quote = { currency: 'USD', price: 9.5, lines: [{ group: 'fabric', amount: 4.6 }, { group: 'labour', amount: 2 }, { group: 'profit', amount: 1 }] };
  const rows = compare(ours, quote, rules(), 'USD')!;
  const fabric = rows.find((r) => r.key === 'fabric')!;
  assert.equal(fabric.diff, 0.6);
  assert.equal(fabric.diff_pct, 15);
  assert.equal(rows.find((r) => r.key === 'price')!.theirs, 9.5);
  assert.equal(compare(ours, { ...quote, currency: 'CNY' }, rules(), 'USD'), null);
});

// ---- the review before quoting (quote.ts)
import { fromCosting, review, suggestions, buyTarget } from './quote';

test('a costing file becomes quote lines and a header, groups we do not know dropped', () => {
  const q = fromCosting({ supplier: 'F', currency: 'usd', incoterm: 'FOB', quantity: 3000, moq: '1,000 pcs', lead_time: '90 days', valid_until: '2027-01-31', price: 9.5, total_cost: 8.5, margin_pct: null, lines: [{ group: 'fabric', item: 'Jersey', consumption: '1.2 m', unit_price: 3, amount: 3.6, note: null }, { group: 'mystery', item: 'x', consumption: null, unit_price: null, amount: 1, note: null }] });
  assert.equal(q.currency, 'USD');
  assert.equal(q.lines.length, 1);
  assert.equal(q.lines[0].consumption, 1.2);
  assert.equal(q.totals.price, 9.5);
});

test('the review flags what stands out, from figures on the page only', () => {
  const lines = [line({ amount: 4 }), line({ group: 'labour', amount: 2 })];
  const r = rules({ overhead_pct: 10, margin_pct: 20, fx: { CNY: 0.14 } });
  const ours = buildUp(lines, r);
  const col = (o: object) => ({ id: 'a', party: 'A', version: 1, currency: 'USD', price: 9.5, quantity: 3000, moq: '5,000 pcs', lead_time: null, valid_until: '2026-01-01', lines: [{ group: 'fabric', amount: 4.6 }, { group: 'labour', amount: 2 }], ...o });
  const { cols, flags } = review(ours, [col({}), col({ id: 'b', party: 'B', price: 60, currency: 'CNY', moq: null, valid_until: null, lines: [] }), col({ id: 'c', party: 'C', currency: 'EUR' })], r, 'USD', { qty: 3000, target: 9, today: '2026-12-14' });
  const kinds = flags.map((f) => `${f.kind}:${'party' in f ? f.party : ''}`);
  assert.ok(kinds.includes('expired:A'));
  assert.ok(kinds.includes('moq:A'));
  assert.ok(kinds.includes('aboveTarget:A'));
  assert.ok(kinds.includes('groupHigh:A'));
  assert.ok(kinds.includes('withinTarget:B'));
  assert.ok(kinds.includes('noRate:C'));
  assert.ok(kinds.includes('lowest:B'));
  assert.equal(cols[1].price_ours, 8.4);
  assert.equal(cols[2].rows, null);
  // buying at 8.4 with 10% overhead and 20% margin: 9.24 / 0.8
  assert.equal(cols[1].buy?.price, 11.55);
  const s = suggestions(ours, lines, r, cols, { target: 9 });
  assert.deepEqual(s.map((x) => x.key), ['ourMargin', 'target', 'buyLowest']);
  assert.equal(s[0].price, 8.25);
  assert.equal(s[1].margin_pct, 26.67);
});

test('the target to the factory is the build-up read backwards', () => {
  const r = rules({ overhead_pct: 10, margin_pct: 20 });
  const lines = [line({ group: 'garment', amount: 6 }), line({ group: 'freight', amount: 0.6 })];
  // at our own price the target is the garment price we costed
  assert.equal(buyTarget(lines, r), 6);
  // at a customer target of 8: 8 x 0.8 = 6.4 cost, / 1.1 = 5.82 direct, less 0.6 freight
  assert.equal(buyTarget(lines, r, { price: 8 }), 5.22);
  assert.equal(buyTarget([line({ group: 'freight', amount: 9 })], r, { price: 8 }), null);
});

test('a quote is read against the target we gave that factory', () => {
  const r = rules({ fx: { CNY: 0.14 } });
  const q = (o: object) => ({ id: 'a', party: 'A', version: 1, currency: 'USD', price: 5.6, quantity: null, moq: null, lead_time: null, valid_until: null, lines: [], ...o });
  const { cols, flags } = review(null, [q({ asked: 5.2, asked_currency: 'USD' }), q({ id: 'b', party: 'B', price: 35, currency: 'CNY', asked: 5, asked_currency: 'USD' }), q({ id: 'c', party: 'C' })], r, 'USD');
  assert.deepEqual(flags.filter((f) => f.kind === 'aboveAsked' || f.kind === 'metAsked'), [{ kind: 'aboveAsked', party: 'A', diff: 0.4 }, { kind: 'metAsked', party: 'B', diff: 0.1 }]);
  assert.equal(cols[0].asked_ours, 5.2);
  assert.equal(cols[2].asked_ours, null);
});

test('the library recognises a material again and reads the brand row first', async () => {
  const { libKey, libraryPrices, learnCm, trend } = await import('./library');
  assert.equal(libKey('  100% Cotton  Piqué, 220gsm '), libKey('100% cotton piqué 220GSM'));
  const row = (o: object) => ({ id: 'c', customer_id: null, linked_id: null, grp: 'fabric', key: 'pique', item: 'Pique', unit: 'm', currency: 'USD', price: 3.2, price_at: null, price_party: 'Mill A', ...o });
  const rows = [row({}), row({ id: 'b', customer_id: 'X', price: 3.5 }), row({ id: 'l', customer_id: 'Y', price: null, linked_id: 'c' }), row({ id: 't', key: 'zip', grp: 'trim', price: null })];
  assert.equal(libraryPrices(rows, null).get('fabric:pique')?.price, 3.2);
  assert.equal(libraryPrices(rows, 'X').get('fabric:pique')?.price, 3.5);
  assert.equal(libraryPrices(rows, 'Y').get('fabric:pique')?.price, 3.2);
  assert.equal(libraryPrices(rows, 'X').has('trim:zip'), false);
  assert.equal(learnCm([1.9]), null);
  assert.deepEqual(learnCm([2.1, 1.7, 1.9]), { cm: 1.9, low: 1.7, high: 2.1, samples: 3 });
  assert.deepEqual(learnCm([2, 1.8]), { cm: 1.9, low: 1.8, high: 2, samples: 2 });
  assert.deepEqual(trend([{ price: 3.3, currency: 'USD' }, { price: 3, currency: 'USD' }, { price: 20, currency: 'CNY' }]), { last: 3.3, prev: 3, change_pct: 10, low: 3, high: 3.3 });
});

test('a tech pack material is set against the library: approved, on file, possible, new', async () => {
  const { crossRef, libKey, libraryPrices } = await import('./library');
  const row = (o: Record<string, unknown>) => ({ id: '', customer_id: null, linked_id: null, grp: 'fabric', key: '', aliases: [], item: '', unit: 'm', currency: 'USD', price: null, price_at: null, price_party: null, quality: 'unapproved', quality_source: null, quality_by_name: null, quality_at: null, ...o }) as Parameters<typeof crossRef>[1][number];
  const rows = [
    row({ id: 'a', key: libKey('Cotton twill 240gsm'), item: 'Cotton twill 240gsm', quality: 'approved', quality_source: 'us', price: 3.1, aliases: [libKey('Shell fabric A')] }),
    row({ id: 'b', key: libKey('Poly lining 60gsm'), item: 'Poly lining 60gsm' }),
    row({ id: 'c', customer_id: 'cust', linked_id: 'a', key: libKey('Cotton twill 240gsm'), item: 'Cotton twill 240gsm' }),
    row({ id: 'd', customer_id: 'other', key: libKey('Secret jersey'), item: 'Secret jersey', quality: 'approved' }),
    row({ id: 'e', grp: 'trim', key: libKey('Metal zipper 5'), item: 'Metal zipper 5', quality: 'rejected', quality_source: 'customer' }),
  ];
  const lines = [{ kind: 'fabric', item: 'cotton twill, 240GSM' }, { kind: 'fabric', item: 'Poly lining 60gsm' }, { kind: 'fabric', item: 'Cotton twill 260gsm' }, { kind: 'fabric', item: 'Secret jersey' }, { kind: 'trim', item: 'Metal zipper 5' }, { kind: 'fabric', item: 'Shell fabric A' }];
  const r = crossRef(lines, rows, 'cust');
  assert.deepEqual(r.map((x) => x.state), ['approved', 'on_file', 'possible', 'new', 'rejected', 'approved']);
  assert.equal(r[0].row?.id, 'c'); assert.equal(r[0].via_company, true); assert.equal(r[0].source, 'us'); // the brand row takes its linked company decision
  assert.equal(r[2].row?.id, 'a');                                  // a near name is offered, never taken
  assert.equal(r[3].row, null);                                     // another customer's quality is never matched
  assert.equal(r[4].source, 'customer');
  assert.equal(r[5].row?.id, 'a');                                  // a recorded other name is recognised
  assert.equal(crossRef(lines, rows, null)[0].row?.id, 'a');
  assert.equal(libraryPrices(rows, null).get(`fabric:${libKey('Shell fabric A')}`)?.price, 3.1);
});
