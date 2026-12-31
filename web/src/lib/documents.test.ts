import { test } from 'node:test';
import assert from 'node:assert/strict';
import { milestoneKey } from './documents';

test('milestone names as the model writes them', () => {
  for (const [raw, key] of [['labdip', 'labdip'], ['lab_dip', 'labdip'], ['Lab dip', 'labdip'], ['fit_sample', 'fit'], ['PP sample', 'pp'], ['pp_sample', 'pp'], ['inline_inspection', 'inline'], ['final_inspection', 'final'], ['ex-factory', 'exf'], ['ex_factory', 'exf'], ['ETD', 'etd'], ['fabric_in', 'fabric'], ['cutting', 'cut']] as const) assert.equal(milestoneKey(raw), key, raw);
  for (const raw of ['delivery', 'warehouse_delivery', 'payment', '']) assert.equal(milestoneKey(raw), null, raw);
});

test('a customer named by its trading name on a tech pack', async () => {
  const { findParty, findPartyLoose } = await import('./documents');
  const list = [{ id: 'a', name: 'Maison Corvelle SAS' }, { id: 'b', name: 'Northfold Supply Co.' }, { id: 'c', name: 'North Star Apparel Ltd' }, { id: 'd', name: 'North Star Kids Ltd' }];
  assert.equal(findParty(list, 'MAISON CORVELLE'), 'a');
  assert.equal(findParty([{ id: 'd', name: 'Dong Nam Garment Joint Stock Company' }], 'Dong Nam Garment JSC'), 'd');
  assert.equal(findParty(list, 'NORTHFOLD'), null);
  assert.equal(findPartyLoose(list, 'NORTHFOLD'), 'b');
  assert.equal(findPartyLoose(list, 'Northfold Supply Company Limited'), 'b');
  assert.equal(findPartyLoose(list, 'North Star'), null); // two candidates
  assert.equal(findPartyLoose(list, 'North'), null);
  assert.equal(findPartyLoose(list, null), null);
});
