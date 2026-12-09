import test from 'node:test';
import assert from 'node:assert/strict';
import { fileState } from './draft-record-job';

test('a file from a message is settled only when its reading and its assessment are done', () => {
  assert.equal(fileState({ kind: 'tech_pack', read_status: 'pending', assessment: null }, false), 'waiting');
  assert.equal(fileState({ kind: 'tech_pack', read_status: 'done', assessment: null }, false), 'waiting');
  assert.equal(fileState({ kind: 'spec', read_status: 'done', assessment: {} }, false), 'assessed');
  assert.equal(fileState({ kind: 'tech_pack', read_status: 'failed', assessment: null }, false), 'unread');
  assert.equal(fileState({ kind: 'photo', read_status: 'skipped', assessment: null }, false), 'unread');
  assert.equal(fileState({ kind: 'costing', read_status: 'done', assessment: null }, false), 'read');
});

test('a brief waits for its proposed tech pack only when the company has that add-on', () => {
  assert.equal(fileState({ kind: 'brief', read_status: 'done', assessment: null }, false), 'read');
  assert.equal(fileState({ kind: 'brief', read_status: 'done', assessment: null }, true), 'waiting');
  assert.equal(fileState({ kind: 'brief', read_status: 'done', assessment: { developed: 'x' } }, true), 'proposed');
  assert.equal(fileState({ kind: 'brief', read_status: 'done', assessment: { error: 'x' } }, true), 'read');
});
