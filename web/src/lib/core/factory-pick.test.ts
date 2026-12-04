import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pickFactory, closureOverlap, type FactoryCandidate } from './factory-pick';

const order = { description: "Chemise Oxford homme / Men's Oxford button-down shirt, long sleeve", etd: '2027-02-27' };
const ningbo: FactoryCandidate = { id: 'f1', name: 'Ningbo Chengjiang Garment Co., Ltd.', country: 'CN', products: "Men's and women's woven shirts (Oxford, poplin, linen), 180,000 pcs a month", closures: [{ from: '2027-01-30', to: '2027-02-15', name: 'Spring Festival closure', source: 'factory' }], openOrders: 0 };
const knit: FactoryCandidate = { id: 'f2', name: 'Dhaka Knit Ltd', country: 'BD', products: 'Knit tops and T-shirts, jersey and fleece', closures: [], openOrders: 0 };

test('no factory on file: nothing proposed, a reason says what to do', () => {
  const r = pickFactory(order, []);
  assert.equal(r.pick, null);
  assert.match(r.reasons[0], /No garment factory/);
});

test('the only factory is proposed, with its closure in the production window', () => {
  const r = pickFactory(order, [ningbo]);
  assert.equal(r.pick?.id, 'f1');
  assert.ok(r.reasons.some((x) => /only garment factory/.test(x)));
  assert.ok(r.reasons.some((x) => /Matches the order on .*shirt/.test(x)));
  assert.ok(r.reasons.some((x) => /Spring Festival closure .* takes 17 days/.test(x)));
});

test('the factory that makes the product wins over one that does not', () => {
  const r = pickFactory(order, [knit, ningbo]);
  assert.equal(r.pick?.id, 'f1');
  assert.ok(r.reasons.some((x) => /next best Dhaka Knit Ltd/.test(x)));
});

test('calendar closure counts when the factory states none', () => {
  const o = closureOverlap({ ...ningbo, closures: [] }, '2027-02-27');
  assert.equal(o.closure?.source, 'calendar');
  assert.ok(o.days > 10);
});
