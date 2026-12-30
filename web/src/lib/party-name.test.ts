import test from 'node:test';
import assert from 'node:assert/strict';
import { shortName } from './party-name';

test('a short name keeps what tells companies apart and drops the legal form', () => {
  assert.equal(shortName('Dong Nam Garment Joint Stock Company'), 'Dong Nam Garment');
  assert.equal(shortName('Dong Nam Garment JSC'), 'Dong Nam Garment');
  assert.equal(shortName('Ningbo Hengli Knitting Co Ltd'), 'Ningbo Hengli');
  assert.equal(shortName('Calder & Finch Ltd'), 'Calder & Finch');
  assert.equal(shortName('Tidewater Outfitters Pty Ltd'), 'Tidewater');
  assert.equal(shortName('Marlowe Street Clothing Ltd'), 'Marlowe Street');
  assert.equal(shortName('Zara'), 'Zara');
  assert.equal(shortName('The Limited'), 'The');
});
