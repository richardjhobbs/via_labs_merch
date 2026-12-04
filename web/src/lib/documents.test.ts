import { test } from 'node:test';
import assert from 'node:assert/strict';
import { milestoneKey } from './documents';

test('milestone names as the model writes them', () => {
  for (const [raw, key] of [['labdip', 'labdip'], ['lab_dip', 'labdip'], ['Lab dip', 'labdip'], ['fit_sample', 'fit'], ['PP sample', 'pp'], ['pp_sample', 'pp'], ['inline_inspection', 'inline'], ['final_inspection', 'final'], ['ex-factory', 'exf'], ['ex_factory', 'exf'], ['ETD', 'etd'], ['fabric_in', 'fabric'], ['cutting', 'cut']] as const) assert.equal(milestoneKey(raw), key, raw);
  for (const raw of ['delivery', 'warehouse_delivery', 'payment', '']) assert.equal(milestoneKey(raw), null, raw);
});
