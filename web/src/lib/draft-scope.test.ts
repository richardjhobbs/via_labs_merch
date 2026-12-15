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

test('waitingFor names the assignee, the managers, or the people whose view it sits in', async () => {
  const { waitingFor } = await import('./draft-scope');
  const ms = [
    { user_id: 'p', display_name: 'Priya', role: 'merchandiser' as const, scopes: { parties: ['c1'] } },
    { user_id: 't', display_name: 'Tom', role: 'merchandiser' as const, scopes: { parties: ['c2'] } },
    { user_id: 'b', display_name: 'Bernd', role: 'manager' as const },
  ];
  assert.deepEqual(waitingFor({ assignee_user_id: 't', stream: 'Production status' }, ms), { kind: 'person', ids: ['t'] });
  assert.deepEqual(waitingFor({ status: 'escalated', stream: 'Production status', party_id: 'c1' }, ms), { kind: 'managers' });
  assert.deepEqual(waitingFor({ status: 'queued', stream: 'Production status', party_id: 'c1' }, ms), { kind: 'person', ids: ['p'] });
  assert.deepEqual(waitingFor({ status: 'queued', stream: 'Production status', party_id: 'x' }, ms), { kind: 'managers' });
});

test('onBehalf: a manager deciding a draft that waits for a merchandiser decides for them', async () => {
  const { onBehalf } = await import('./draft-scope');
  const ms = [
    { user_id: 'p', display_name: 'Priya', role: 'merchandiser' as const, scopes: { parties: ['c1'] } },
    { user_id: 'b', display_name: 'Bernd', role: 'manager' as const },
  ];
  assert.deepEqual(onBehalf({ assignee_user_id: 'p', stream: 'Production status' }, ms, 'b'), ['p']);
  assert.deepEqual(onBehalf({ assignee_user_id: 'p', stream: 'Production status' }, ms, 'p'), []);
  assert.deepEqual(onBehalf({ status: 'escalated', stream: 'Production status' }, ms, 'b'), []);
  assert.deepEqual(onBehalf({ status: 'queued', stream: 'Production status', party_id: 'c1' }, ms, 'b'), ['p']);
});
