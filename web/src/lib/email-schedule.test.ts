import { test } from 'node:test';
import assert from 'node:assert/strict';
import { daysSinceLast, emailDays, progressUpdate } from './email-schedule';
import { dayOf, orderHealth, type MilestoneRow } from './core/path';

const T = dayOf('2026-12-31');
const order = (po: string, milestones: MilestoneRow[]) => ({ po, customer: { name: 'Northline' }, health: orderHealth(milestones, T) });

test('no setting, or a bad one, keeps the daily emails', () => {
  assert.equal(emailDays(null), null);
  assert.equal(emailDays({ emails: { days: [] } }), null);
  assert.equal(emailDays({ emails: { days: [0, 9, 'x'] } }), null);
  assert.deepEqual(emailDays({ emails: { days: [4, 1, 4] } }), [1, 4]);
});

test('each update covers the days since the one before', () => {
  assert.equal(daysSinceLast([1, 4], 1), 4);
  assert.equal(daysSinceLast([1, 4], 4), 3);
  assert.equal(daysSinceLast([1, 3, 5], 1), 3);
  assert.equal(daysSinceLast([2], 2), 7);
});

test('says what was completed and what is on plan, never what is late', () => {
  const u = progressUpdate([
    order('1', [{ key: 'fabric', plan_date: '2026-12-31', actual_date: '2026-12-29' }, { key: 'pp', plan_date: '2027-01-04' }]),
    order('2', [{ key: 'cut', plan_date: '2026-12-20' }, { key: 'inline', plan_date: '2027-01-03' }]), // late, and its next step slips
    order('3', [{ key: 'fit', plan_date: '2026-12-20', actual_date: '2026-12-20' }]), // reported in an earlier update
  ], T, 3)!;
  assert.equal(u.subject, '1 order moved forward');
  assert.deepEqual(u.paragraphs, ['1 order moved forward since the last update:', 'PO 1 for Northline: fabric arrived 29 Dec, 2 days early.', 'Coming up in the next 7 days:', 'PO 1 for Northline: PP sample approval 4 Jan, on plan.']);
});

test('a step completed today waits for the next update, so none is told twice or missed', () => {
  const o = [order('1', [{ key: 'fit', plan_date: '2026-12-31', actual_date: '2026-12-31' }])];
  assert.equal(progressUpdate(o, T, 3), null);
  assert.ok(progressUpdate(o, T + 4, 4));
});

test('an order with a late step is not called on plan for a later step that has not moved yet', () => {
  assert.equal(progressUpdate([order('4', [{ key: 'exf', plan_date: '2026-12-30' }, { key: 'etd', plan_date: '2027-01-03' }])], T, 3), null);
});

test('nothing to report means no email', () => {
  assert.equal(progressUpdate([order('2', [{ key: 'cut', plan_date: '2026-12-20' }])], T, 3), null);
});
