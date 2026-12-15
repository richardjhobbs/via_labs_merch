import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pickContact, ccFor, regreet } from './contact-route';

const cs = [
  { id: 'a', name: 'Anna Lee', email: 'anna@x.com', is_primary: true, streams: ['General enquiries'] },
  { id: 'b', name: 'Ben Wu', email: 'ben@x.com', is_primary: false, streams: ['QC', 'Testing'] },
  { id: 'c', name: 'Cai Lin', email: 'cai@x.com', is_primary: false, streams: ['QC'] },
  { id: 'd', name: 'Dee', email: null, is_primary: false, streams: ['Logistics'] },
];

test('subject picks the person who handles it', () => {
  assert.equal(pickContact(cs, 'QC')?.id, 'b');
  assert.equal(pickContact(cs, 'Testing')?.id, 'b');
});
test('no one on the subject, or no address: the main contact', () => {
  assert.equal(pickContact(cs, 'Costing and quotes')?.id, 'a');
  assert.equal(pickContact(cs, 'Logistics')?.id, 'a');
  assert.equal(pickContact(cs, null)?.id, 'a');
});
test('the others on the subject are offered as CC', () => {
  assert.deepEqual(ccFor(cs, 'QC', 'b').map((c) => c.id), ['c']);
  assert.deepEqual(ccFor(cs, 'Logistics', 'a'), []);
});
test('greeting follows the new recipient', () => {
  assert.equal(regreet('Dear Anna,\nText', 'Anna Lee', 'Ben Wu'), 'Dear Ben,\nText');
  assert.equal(regreet('Hi Anna\nText', 'Anna', 'Ben'), 'Hi Ben\nText');
  assert.equal(regreet('Hello,\nAnna said', 'Anna', 'Ben'), 'Hello,\nAnna said');
});

import { addressesIn, rankCc } from './contact-route';
test('addresses from a header', () => {
  assert.deepEqual(addressesIn('Anna Lee <Anna@x.com>, "Ben" <ben@x.com>; tom@us.com'), ['anna@x.com', 'ben@x.com', 'tom@us.com']);
});
test('copy list: thread first, then earlier mail, then subject; only known people, never the To or our mailbox', () => {
  const r = rankCc({
    thread: ['ben@x.com', 'stranger@z.com', 'me@us.com', 'anna@x.com'], before: ['tom@us.com', 'ben@x.com'], subject: ['cai@x.com'],
    party: [{ email: 'anna@x.com', name: 'Anna' }, { email: 'ben@x.com', name: 'Ben' }, { email: 'cai@x.com', name: 'Cai' }],
    team: [{ email: 'tom@us.com', name: 'Tom' }, { email: 'me@us.com', name: 'Me' }], to: 'anna@x.com', from: 'me@us.com',
  });
  assert.deepEqual(r.map((x) => [x.email, x.why, x.team]), [['ben@x.com', 'thread', false], ['tom@us.com', 'before', true], ['cai@x.com', 'subject', false]]);
});
