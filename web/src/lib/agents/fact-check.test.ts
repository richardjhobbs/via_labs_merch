import { test } from 'node:test';
import assert from 'node:assert/strict';
import { flagText, readFactCheck, refusalText, sourcesText } from './fact-check';

test('only well-formed unsupported statements are kept, one line each, eight at most', () => {
  assert.deepEqual(readFactCheck({ unsupported: [{ claim: ' The proto is\nwith you ', why: 'sources say sent to us' }, { why: 'no claim' }, 'x', { claim: 7 }] }), [{ claim: 'The proto is with you', why: 'sources say sent to us' }]);
  assert.deepEqual(readFactCheck(null), []);
  assert.deepEqual(readFactCheck({ unsupported: 'none' }), []);
  assert.equal(readFactCheck({ unsupported: Array.from({ length: 20 }, (_, i) => ({ claim: `c${i}` })) }).length, 8);
});

test('the newest sources are kept when there are too many to fit', () => {
  const t = sourcesText(['old '.repeat(50), 'get_samples returned: sent 10 December, not received'], 60);
  assert.ok(t.includes('not received'));
  assert.ok(!t.includes('old old old old old old old old old old old old old'));
});

test('the agent is told each statement and the approver sees them named', () => {
  const u = [{ claim: 'The proto carries a blank label', why: 'the sources say nothing about its label' }];
  assert.match(refusalText(u), /Not queued/);
  assert.match(refusalText(u), /blank label/);
  assert.match(flagText(u), /^CHECK BEFORE SENDING/);
});
