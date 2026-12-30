import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { waitedFor, waitingLines } from './access-requests';

const now = Date.parse('2026-12-29T12:00:00Z');
const row = (company: string, created_at: string) => ({ company, name: 'A Person', created_at });

test('waiting time in plain words', () => {
  assert.equal(waitedFor('2026-12-29T11:30:00Z', now), 'less than an hour');
  assert.equal(waitedFor('2026-12-29T11:00:00Z', now), '1 hour');
  assert.equal(waitedFor('2026-12-29T02:00:00Z', now), '10 hours');
  assert.equal(waitedFor('2026-12-24T12:00:00Z', now), '5 days');
});

test('the daily email names the waiting company in its subject, and says nothing when none waits', () => {
  assert.equal(waitingLines([], now), null);
  const one = waitingLines([row('Acme Ltd', '2026-12-29T02:00:00Z')], now)!;
  assert.equal(one.subject, 'Action needed: Acme Ltd is waiting for approval');
  assert.deepEqual(one.lines, ['WAITING FOR APPROVAL: Acme Ltd (A Person), for 10 hours']);
  const two = waitingLines([row('Acme Ltd', '2026-12-29T02:00:00Z'), row('Beta', '2026-12-29T03:00:00Z')], now)!;
  assert.equal(two.subject, 'Action needed: 2 companies waiting for approval (Acme Ltd and 1 more)');
  assert.equal(two.lines.length, 2);
});

test('the confirmation to the applicant exists in every app language', () => {
  for (const l of ['en', 'de', 'bn', 'zh', 'vi', 'es', 'ja']) {
    const m = JSON.parse(readFileSync(join(__dirname, '..', '..', 'messages', `${l}.json`), 'utf8')).landing.request;
    for (const k of ['mailSubject', 'mailBody', 'mailNext', 'mailFoot']) assert.ok(m[k], `${l}.${k}`);
  }
});
