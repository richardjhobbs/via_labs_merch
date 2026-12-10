import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fillFromReport } from './measure-fill';

const R = (code: string | null, name: string, measured: number) => ({ code, name, spec: null, tol: null, measured, comment: null });

test('matches by code when names agree, and by name when codes differ', () => {
  const grid = [{ code: 'A', name: 'Chest width, 2 cm below armhole' }, { code: 'E', name: 'Cuff width, relaxed' }, { code: 'H', name: 'Hem width' }];
  const { fills, unmatched } = fillFromReport(grid, [R('A', 'Chest width 2cm below armhole', 57.4), R('7', 'Cuff width relaxed', 10.2), R('X', 'Pocket height', 12)]);
  assert.equal(fills[0]?.measured, 57.4);
  assert.equal(fills[1]?.measured, 10.2);
  assert.equal(fills[2], null);
  assert.deepEqual(unmatched.map((u) => u.name), ['Pocket height']);
});

test('a code that matches but names another point is not taken', () => {
  const { fills } = fillFromReport([{ code: 'B', name: 'Body length, HPS to hem' }], [R('B', 'Shoulder width', 48)]);
  assert.equal(fills[0], null);
});
