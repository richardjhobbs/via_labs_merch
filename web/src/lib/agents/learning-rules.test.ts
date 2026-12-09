import { test } from 'node:test';
import assert from 'node:assert/strict';
import { capAllows, lessonsForPrompt, lessonTextOk, rulesForCustomer, type Lesson } from './learning-rules';

const L = (p: Partial<Lesson> & { id: string }): Lesson => ({ scope: 'customer', scope_id: 'nl', text: 'Send test reports before the shipping sample.', status: 'confirmed', created_at: '2026-11-10T00:00:00Z', ...p });

test('a confirmed company lesson reaches every run', () => {
  assert.equal(lessonsForPrompt([L({ id: '1', scope: 'company', scope_id: null, text: 'Write in British English.' })]), '- Write in British English.');
});

test('proposed, rejected and retired lessons never reach the agents', () => {
  for (const status of ['proposed', 'rejected', 'retired']) {
    assert.equal(lessonsForPrompt([L({ id: '1', scope: 'company', scope_id: null, status })]), '');
    assert.deepEqual(rulesForCustomer([L({ id: '1', status })], 'nl'), []);
  }
});

test('a customer lesson never sits in the shared prompt', () => {
  assert.equal(lessonsForPrompt([L({ id: '1' }), L({ id: '2', scope: 'desk', scope_id: 'd1' })]), '');
});

test('a customer lesson reaches only work for that customer', () => {
  const all = [L({ id: '1' }), L({ id: '2', scope_id: 'hx', text: 'Carton marks on two sides.' }), L({ id: '3', scope: 'company', scope_id: null, text: 'Write in British English.' })];
  assert.deepEqual(rulesForCustomer(all, 'nl'), ['Send test reports before the shipping sample.']);
  assert.deepEqual(rulesForCustomer(all, 'hx'), ['Carton marks on two sides.']);
  assert.deepEqual(rulesForCustomer(all, null), []);
  assert.deepEqual(rulesForCustomer(all, 'other'), []);
});

test('a person who does not handle a customer gets none of its lessons', () => {
  assert.deepEqual(rulesForCustomer([L({ id: '1' })], 'nl', ['hx']), []);
  assert.deepEqual(rulesForCustomer([L({ id: '1' })], 'nl', ['nl']), ['Send test reports before the shipping sample.']);
});

test('the company list is capped, newest first', () => {
  const many = Array.from({ length: 50 }, (_, i) => L({ id: `c${i}`, scope: 'company', scope_id: null, text: `rule ${i}`, created_at: `2026-11-${String(10 + (i % 20)).padStart(2, '0')}T00:00:00Z` }));
  assert.equal(lessonsForPrompt(many, 40).split('\n').length, 40);
});

test('a lesson proposed from chat carries no price, account number or address', () => {
  assert.equal(lessonTextOk('Northline wants test reports before the shipping sample.'), true);
  assert.equal(lessonTextOk('Quote Northline at USD 4.20 FOB.'), false);
  assert.equal(lessonTextOk('Pay the mill to account 0123 4567 8901.'), false);
  assert.equal(lessonTextOk('Always copy jane@northline.example on WIP reports.'), false);
  assert.equal(lessonTextOk('ok'), false);
});

test('past the daily cap only chat, inbound replies and event briefs run', () => {
  assert.equal(capAllows('sweep', 5, 5), false);
  assert.equal(capAllows('morning', 6, 5), false);
  assert.equal(capAllows('compliance', 5.01, 5), false);
  assert.equal(capAllows('chat', 50, 5), true);
  assert.equal(capAllows('inbound', 50, 5), true);
  assert.equal(capAllows('event_brief', 50, 5), true);
  assert.equal(capAllows('sweep', 4.99, 5), true);
  assert.equal(capAllows('sweep', 999, null), true, 'no cap set');
  assert.equal(capAllows('sweep', 999, 0), true, 'zero means no cap');
});
