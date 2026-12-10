import { test } from 'node:test';
import assert from 'node:assert/strict';
import { matchStyle, codeKey, type StyleRef } from './style-match';

const C1 = 'c1', C2 = 'c2';
const S: StyleRef[] = [
  { id: 'a', code: 'MC-2701', name: 'Chemise Oxford', customer_id: C1, season: 'SS27' },
  { id: 'b', code: 'MC-2714', name: 'Veste Atelier', customer_id: C1, season: 'SS27' },
  { id: 'c', code: 'KV-2701', name: 'Polo pique', customer_id: C2, season: 'SS27' },
];
const doc = (code: string, o: Partial<{ name: string; customer_id: string; season: string }> = {}) => ({ code, name: o.name ?? null, customer_id: o.customer_id ?? null, season: o.season ?? null });

test('code formats read as one code', () => {
  for (const c of ['MC-2701', 'mc 2701', 'MC2701', 'Style no. MC/2701', 'MC-02701']) assert.equal(codeKey(c), 'MC2701', c);
});
test('same code in another format is filed', () => {
  assert.equal(matchStyle(doc('mc2701', { customer_id: C1 }), S).sure?.id, 'a');
  assert.equal(matchStyle(doc('Style No: MC 2701'), S).sure?.id, 'a');
});
test('a revision suffix needs the customer or the name', () => {
  assert.equal(matchStyle(doc('MC-2701A', { customer_id: C1 }), S).sure?.id, 'a');
  const m = matchStyle(doc('MC-2701A'), S);
  assert.equal(m.sure, null); assert.equal(m.possible[0]?.id, 'a');
});
test('a bare number is filed only with customer and name, else asked', () => {
  assert.equal(matchStyle(doc('2701', { customer_id: C1, name: 'Oxford chemise' }), S).sure?.id, 'a');
  const m = matchStyle(doc('2701'), S);
  assert.equal(m.sure, null); assert.deepEqual(m.possible.map((p) => p.id).sort(), ['a', 'c']);
});
test('another season is asked, not merged', () => {
  const m = matchStyle(doc('MC-2701', { customer_id: C1, season: 'AW 2027' }), S);
  assert.equal(m.sure, null); assert.equal(m.possible[0]?.id, 'a');
  assert.equal(matchStyle(doc('MC-2701', { customer_id: C1, season: 'Spring/Summer 2027' }), S).sure?.id, 'a');
});
test('the same number at another customer is another style', () => {
  const m = matchStyle(doc('2701', { customer_id: C2, name: 'Polo pique' }), S);
  assert.equal(m.sure?.id, 'c');
});
test('no match', () => { const m = matchStyle(doc('MC-2733', { customer_id: C1 }), S); assert.equal(m.sure, null); assert.equal(m.possible.length, 0); });
test('the next number in a run is another style, not a revision', () => {
  const run = [{ id: 'x', code: 'RHTH-SS27-001', name: 'Heavyweight pocket tee', customer_id: C1, season: 'SS27' }];
  const m = matchStyle({ code: 'RHTH-SS27-002', name: 'Loopback crew sweatshirt', customer_id: C1, season: 'SS27' }, run);
  assert.equal(m.sure, null); assert.equal(m.possible.length, 0);
  assert.equal(matchStyle({ code: 'RHTH-SS27-001 V2', name: null, customer_id: C1, season: 'SS27' }, run).sure?.id, 'x');
  assert.equal(matchStyle({ code: 'MC-2702', name: null, customer_id: C1, season: null }, [{ id: 'y', code: 'MC-2701', name: null, customer_id: C1, season: null }]).sure, null);
});
