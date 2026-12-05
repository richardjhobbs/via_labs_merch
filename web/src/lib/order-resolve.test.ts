import { test } from 'node:test';
import assert from 'node:assert/strict';
import { rankOrders, clearWinner, suggestOrders, type OrderCand } from './order-resolve';

const O: OrderCand[] = [
  { id: '1', po: 'PO-CRV-27-0042', style: 'CRV-OX-01', description: "Chemise Oxford homme / Men's Oxford button-down shirt, long sleeve", qty: 600, status: 'open', created_at: '2026-12-05', customer: { name: 'Maison Corvelle SAS', short: 'CRV' }, factory: { name: 'Ningbo Chengjiang Garment Co., Ltd.' } },
  { id: '2', po: 'PO-CRV-27-0043', style: 'CRV-CH-02', description: 'Chino trouser, stretch twill', qty: 1200, status: 'open', created_at: '2026-12-04', customer: { name: 'Maison Corvelle SAS', short: 'CRV' }, factory: { name: 'Dhaka Apparel Ltd' } },
  { id: '3', po: '48812', style: 'NL-TEE', description: 'Organic cotton tee', qty: 3000, status: 'open', created_at: '2026-11-20', customer: { name: 'Northline', short: 'NL' }, factory: { name: 'Tirupur Knits' } },
  { id: '4', po: '48813', style: 'NL-POLO', description: 'Pique polo', qty: 800, status: 'shipped', created_at: '2026-10-01', customer: { name: 'Northline', short: 'NL' }, factory: { name: 'Tirupur Knits' } },
];
const pick = (said: string) => clearWinner(rankOrders(O, said))?.po ?? null;

test('PO in the forms people say or dictate', () => {
  for (const s of ['270042', 'PO 27-0042', 'po-crv-27-0042', '0042', 'crv 27 0042', 'order 27 0042', 'PO number 270042', 'the 0042 order']) assert.equal(pick(s), 'PO-CRV-27-0042', s);
  assert.equal(pick('48812'), '48812');
  assert.equal(pick('812'), '48812');
});

test('words about the order', () => {
  assert.equal(pick('the Corvelle Oxford shirts'), 'PO-CRV-27-0042');
  assert.equal(pick('600 shirts'), 'PO-CRV-27-0042');
  assert.equal(pick('Corvelle chinos'), 'PO-CRV-27-0043');
  assert.equal(pick('the Dhaka order'), 'PO-CRV-27-0043');
  assert.equal(pick('Northline organic tee'), '48812');
  assert.equal(pick('polo'), '48813');
});

test('ambiguous references give the closest orders, never nothing', () => {
  assert.equal(pick('Corvelle'), null);
  const r = suggestOrders(O, rankOrders(O, 'Corvelle'), 'Corvelle') as { closest: { po: string; order: string }[] };
  assert.deepEqual(r.closest.map((c) => c.po).slice(0, 2).sort(), ['PO-CRV-27-0042', 'PO-CRV-27-0043']);
  assert.match(r.closest.find((c) => c.po === 'PO-CRV-27-0042')!.order, /Maison Corvelle SAS, 600 Chemise Oxford homme/);
  assert.equal(pick('4881'), null);
  const none = suggestOrders(O, rankOrders(O, 'PO 9999'), 'PO 9999') as { closest: { po: string }[] };
  assert.ok(none.closest.length >= 3);
  assert.equal(none.closest.at(-1)!.po, '48813');
});
