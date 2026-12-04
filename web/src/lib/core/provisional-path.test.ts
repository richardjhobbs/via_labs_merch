import { test } from 'node:test';
import assert from 'node:assert/strict';
import { provisionalPath } from './provisional-path';
import { calendarClosures, cleanClosure } from './holidays';

test('calendar closures by country and window', () => {
  const cn = calendarClosures('CN', '2026-12-01', '2027-02-27');
  assert.deepEqual(cn.map((c) => [c.from, c.to]), [['2027-01-30', '2027-02-16']]);
  assert.equal(calendarClosures('PT', '2026-12-01', '2027-02-27').length, 0);
  assert.equal(calendarClosures('cn', '2027-09-20', '2027-10-20')[0].name, 'National Day Golden Week');
  assert.equal(calendarClosures(null, '2027-01-01', '2027-03-01').length, 0);
});

test('a factory-stated closure is cleaned', () => {
  assert.deepEqual(cleanClosure({ from: '2027-01-30', to: '2027-02-15', name: 'Spring Festival' }), { from: '2027-01-30', to: '2027-02-15', name: 'Spring Festival', source: 'factory' });
  assert.equal(cleanClosure({ from: '2027-02-15', to: '2027-01-30' }), null);
  assert.equal(cleanClosure({ from: '2027-01-01', to: '2027-06-01' }), null, 'too long to be a closure');
  assert.equal(cleanClosure({ from: '', to: '2027-02-01' }), null);
});

test('demo PO: ETD 27 Feb 2027 from China, factory closed 30 Jan to 15 Feb', () => {
  const p = provisionalPath({ etd: '2027-02-27', country: 'CN', closures: [{ from: '2027-01-30', to: '2027-02-15', name: 'Spring Festival', source: 'factory' }], today: '2026-12-04' });
  assert.equal(p.plan.labdip, '2027-01-03');
  assert.equal(p.plan.cut, '2027-01-26');
  assert.equal(p.plan.inline, '2027-02-16', 'inline QC moves to the first day back');
  assert.equal(p.plan.final, '2027-02-21');
  assert.equal(p.plan.eta, '2027-03-29');
  assert.equal(p.closures.length, 1, 'the calendar closure overlapping the factory one is dropped');
  assert.ok(p.notes.some((n) => n.kind === 'moved' && n.key === 'inline'));
  assert.ok(p.notes.some((n) => n.kind === 'risk' && n.key === null && /17 of the 29 days/.test(n.text)), JSON.stringify(p.notes));
  assert.ok(!p.notes.some((n) => n.kind === 'past'));
});

test('dates the PO states win and are not moved', () => {
  const p = provisionalPath({ etd: '2027-02-27', country: 'CN', stated: { fit: '2027-01-08', pp: '2027-02-01', etd: '2027-03-30' }, today: '2026-12-04' });
  assert.equal(p.plan.fit, '2027-01-08');
  assert.equal(p.plan.pp, '2027-02-01');
  assert.equal(p.plan.etd, '2027-02-27', 'ETD comes from the order, not the stated list');
  assert.deepEqual(p.stated.sort(), ['fit', 'pp']);
  assert.ok(p.notes.some((n) => n.key === 'pp' && n.kind === 'risk'), 'a stated date inside the closure is flagged, not moved');
});

test('no room to move: flagged as a risk', () => {
  // ETD 20 Feb: final QC 14 Feb and ex-factory 16 Feb sit inside the calendar closure (30 Jan to 16 Feb)
  const p = provisionalPath({ etd: '2027-02-20', country: 'CN', today: '2026-12-04' });
  assert.ok(p.notes.some((n) => n.key === 'exf' && n.kind === 'moved') || p.notes.some((n) => n.key === 'exf' && n.kind === 'risk'));
  assert.ok(p.notes.some((n) => n.kind === 'risk'));
});

test('milestones already past on receipt', () => {
  const p = provisionalPath({ etd: '2027-01-10', country: 'PT', today: '2026-12-04' });
  assert.ok(p.notes.some((n) => n.kind === 'past' && n.key === 'labdip'));
});
