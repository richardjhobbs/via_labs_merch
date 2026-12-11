import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sizesFrom, parseRatio, spread, fill, totalOf, sizeTotals, cleanSplit } from './split';

test('size range and list', () => {
  assert.deepEqual(sizesFrom('S-XL'), ['S', 'M', 'L', 'XL']);
  assert.deepEqual(sizesFrom('XS to 2XL'), ['XS', 'S', 'M', 'L', 'XL', 'XXL']);
  assert.deepEqual(sizesFrom('S, M, L, XL'), ['S', 'M', 'L', 'XL']);
  assert.deepEqual(sizesFrom('8-12'), []);
});

test('300 per colour at 1:2:2:1', () => {
  assert.deepEqual(parseRatio('1:2:2:1'), [1, 2, 2, 1]);
  assert.deepEqual(spread(300, [1, 2, 2, 1]), [50, 100, 100, 50]);
  const g = fill(['Washed black', 'Sage'], ['S', 'M', 'L', 'XL'], [1, 2, 2, 1], 300);
  assert.equal(totalOf(g), 600);
  assert.deepEqual(sizeTotals(['S', 'M', 'L', 'XL'], g), { S: 100, M: 200, L: 200, XL: 100 });
});

test('uneven split still adds up', () => {
  const q = spread(250, [1, 2, 2, 1]);
  assert.equal(q.reduce((a, b) => a + b, 0), 250);
});

test('server keeps only named cells and whole pieces', () => {
  const s = cleanSplit({ colours: ['Black'], sizes: ['S', 'M'], ratio: [1, 1], grid: { Black: { S: '10.4', M: -3, X: 99 }, Red: { S: 5 } } });
  assert.deepEqual(s?.grid, { Black: { S: 10, M: 0 } });
  assert.equal(cleanSplit({ colours: ['Black'], sizes: ['S'], grid: {} }), null);
});
