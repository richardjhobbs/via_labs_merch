import { test } from 'node:test';
import assert from 'node:assert/strict';
import { seesDraft } from './draft-scope';

const NL = 'northline', OK = 'oakfield', KO = 'koen';
const priya = { role: 'merchandiser' as const, userId: 'priya', scope: [NL, OK] };
const farida = { role: 'compliance' as const, userId: 'farida', scope: null };

test('owners and managers see every draft', () => {
  assert.equal(seesDraft({ assignee_user_id: 'bernd', stream: 'QC' }, { role: 'manager', userId: 'x', scope: null }), true);
});

test('a draft routed to someone else is not theirs', () => {
  assert.equal(seesDraft({ assignee_user_id: 'bernd', stream: 'Production status', orders: { customer_id: NL } }, priya), false);
  assert.equal(seesDraft({ assignee_user_id: 'priya', stream: 'Production status', orders: { customer_id: KO } }, priya), true);
});

test('an unrouted draft shows only for their customers', () => {
  assert.equal(seesDraft({ stream: 'Production status', orders: { customer_id: NL } }, priya), true);
  assert.equal(seesDraft({ stream: 'Production status', party_id: 'factory', orders: { customer_id: KO } }, priya), false);
  assert.equal(seesDraft({ stream: 'Tech packs and specs', styles: { customer_id: OK } }, priya), true);
});

test('compliance sees only its own subjects', () => {
  assert.equal(seesDraft({ stream: 'Compliance and CSR', party_id: 'factory' }, farida), true);
  assert.equal(seesDraft({ stream: 'Production status', orders: { customer_id: NL } }, farida), false);
});
