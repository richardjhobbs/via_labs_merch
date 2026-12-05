import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pickOrder, fuzzyPo, type PoMatch } from './orders';

const m = (id: string, name: string | null, short: string | null = null): PoMatch => ({ id, po: '1', customer: name ? { id: `c-${id}`, name, short } : null, factory: null });

test('one order with the PO is picked without a customer', () => {
  assert.deepEqual(pickOrder([m('a', 'Roaming Stogie')], '1'), { id: 'a', po: '1' });
});

test('a PO two customers share needs the customer', () => {
  const L = [m('a', 'Roaming Stogie', 'RS'), m('b', 'Northline')];
  assert.match((pickOrder(L, '1') as { error: string }).error, /more than one customer.*Roaming Stogie, Northline/);
  assert.deepEqual(pickOrder(L, '1', 'northline'), { id: 'b', po: '1' });
  assert.deepEqual(pickOrder(L, '1', 'RS'), { id: 'a', po: '1' });
  assert.match((pickOrder(L, '1', 'Acme') as { error: string }).error, /not on file for Acme/);
});

test('no order gives a plain error', () => {
  assert.match((pickOrder([], '9') as { error: string }).error, /No PO 9/);
});

test('fuzzyPo finds a PO as spoken', () => {
  const rows = [{ po: 'PO-CRV-27-0042' }, { po: 'PO-CRV-27-0043' }, { po: '48812' }];
  assert.deepEqual(fuzzyPo(rows, '270042').map((r) => r.po), ['PO-CRV-27-0042']);
  assert.deepEqual(fuzzyPo(rows, '0042').map((r) => r.po), ['PO-CRV-27-0042']);
  assert.deepEqual(fuzzyPo(rows, 'crv 27 0042').map((r) => r.po), ['PO-CRV-27-0042']);
  assert.deepEqual(fuzzyPo(rows, 'po-crv-27-0042').map((r) => r.po), ['PO-CRV-27-0042']);
  assert.deepEqual(fuzzyPo(rows, '27-004').map((r) => r.po), ['PO-CRV-27-0042', 'PO-CRV-27-0043']);
  assert.deepEqual(fuzzyPo(rows, '9999'), []);
});

test('pickOrder lists several matching POs', () => {
  assert.match((pickOrder([{ ...m('a', 'X'), po: 'PO-1' }, { ...m('b', 'X'), po: 'PO-2' }], '1') as { error: string }).error, /Several POs match 1: PO-1, PO-2/);
});
