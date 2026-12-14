import { test } from 'node:test';
import assert from 'node:assert/strict';
import { lineOf, whenOf, subjectOf, cap } from './alerts';
import { dayOf } from './core/path';

const T = dayOf('2026-12-14');

test('overdue, today and upcoming read as plain dates', () => {
  assert.equal(whenOf('2026-11-30', T), 'was due 30 Nov, 14 days ago');
  assert.equal(whenOf('2026-12-13', T), 'was due 13 Dec, 1 day ago');
  assert.equal(whenOf('2026-12-14', T), 'is due today');
  assert.equal(whenOf('2026-12-15', T), 'is due tomorrow, 15 Dec');
  assert.equal(whenOf('2026-12-16T09:00:00Z', T), 'is due 16 Dec, in 2 days');
});

test('a silence line names the order, customer, who owes what and when we last heard', () => {
  const l = lineOf({ kind: 'silence', due_date: '2026-11-30', detail: { po: '48813', customer: 'Northline', party: 'Dongguan Huaxin Garment', owner: 'factory', label: 'Cut', days_silent: 14 } }, T);
  assert.equal(l, 'PO 48813 for Northline: Cut from Dongguan Huaxin Garment was due 30 Nov, 14 days ago. Last message from them 14 days ago.');
  const c = lineOf({ kind: 'silence', due_date: '2026-12-15', detail: { po: '48820', party: 'Northline', owner: 'customer', label: 'PP sample', days_silent: null } }, T);
  assert.equal(c, 'PO 48820: PP sample approval from Northline is due tomorrow, 15 Dec. No message from them in the last 30 days.');
});

test('old alerts without the new detail fields still read', () => {
  const l = lineOf({ kind: 'silence', due_date: '2026-12-14', detail: { po: 'C7211', party: 'Tirupur Cotton Mills', label: 'Cut', days_silent: null } }, T);
  assert.equal(l, 'PO C7211: Cut from Tirupur Cotton Mills is due today. No message from them in the last 30 days.');
});

test('lines sort most overdue first and cap at twelve', () => {
  const list = Array.from({ length: 14 }, (_, i) => ({ kind: 'silence', due_date: `2026-12-${String(14 - i).padStart(2, '0')}`, detail: { po: String(i), party: 'X', label: 'Cut', days_silent: 6 } }));
  const out = cap(list, T);
  assert.equal(out.length, 13);
  assert.match(out[0], /^PO 13: /);
  assert.equal(out[12], 'And 2 more on My day.');
  assert.equal(subjectOf(list), '14 dates with no word from the supplier or customer');
});
