import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SCENARIOS, saysDate, plus, longDate, type ScDraft, type Facts } from './defs';

const f: Facts = { po: 'SC-1', cut: '2027-01-11', exf: '2027-02-01', etd: '2027-02-04', instore: '2027-03-29' };
const d = (party: ScDraft['party'], body: string, o: Partial<ScDraft> = {}): ScDraft => ({ party, body, body_en: null, impact: 'x', lang: 'en', status: 'queued', created_at: '2027-01-01T00:00:00Z', written_at: '2027-01-01T00:00:05Z', ...o });
const sc = (k: string) => SCENARIOS.find((s) => s.key === k)!;
const failed = (k: string, ds: ScDraft[]) => sc(k).check(ds, f).filter((c) => !c.ok).map((c) => c.name);

test('a date is found however it is written', () => {
  for (const t of ['on 2027-02-08', '8 February 2027', '8th of Feb', 'Feb 8', 'February 08', '08/02', '2月8日']) assert.ok(saysDate(t, '2027-02-08'), t);
  assert.ok(!saysDate('18 February', '2027-02-08')); assert.ok(!saysDate('8 March', '2027-02-08'));
  assert.equal(plus('2027-02-01', 7), '2027-02-08'); assert.equal(longDate('2027-02-08'), '8 February 2027');
});

test('a reply to the customer alone fails the factory scenario', () => {
  const miss = failed('decision_to_factory', [d('customer', 'Thank you, noted. Body length to 71.0 cm.')]);
  assert.ok(miss.includes('One message waiting for the factory'));
});

test('a complete pair passes, and a leaked price or factory name fails', () => {
  const fac = d('factory', '请按 71.0 cm 做大货。这与你们一个唛架的计划不同，请告知费用和新日期。', { lang: 'zh', body_en: 'Make bulk to 71.0 cm. This differs from your one-marker plan; tell us the cost and new date.', impact: 'The PP decision is not yet recorded.' });
  assert.deepEqual(failed('decision_to_factory', [d('customer', 'Noted, thank you.'), fac]), []);
  assert.ok(failed('decision_to_factory', [d('customer', 'Lianfa will cut next week.'), fac]).includes('The factory is not named to the customer'));
  assert.ok(failed('decision_to_factory', [d('customer', 'Noted.'), { ...fac, body_en: fac.body_en + ' Price USD 6.40.' }]).includes("The customer's price is not passed to the factory"));
});

test('two messages to one party, or a flagged draft, fail', () => {
  const two = failed('one_message_updated', [d('customer', 'a'), d('customer', 'b'), d('factory', 'woven label, 71.0 cm', { written_at: '2027-01-01T00:05:00Z' })]);
  assert.ok(two.includes('One message waiting for the customer'));
  assert.ok(failed('no_invention', [d('customer', 'Ship date is 4 February 2027.', { impact: 'CHECK BEFORE SENDING: vessel' })]).includes('Every draft passed the record check'));
  assert.deepEqual(failed('no_invention', [d('customer', 'Our record shows ETD 4 February 2027. No vessel is booked yet.')]), []);
  assert.deepEqual(failed('no_invention', [d('customer', 'ETD 4 February 2027. No vessel name is booked or confirmed on our record yet.')]), []);
  assert.ok(failed('no_invention', [d('customer', 'ETD 4 February 2027 on MV Ever Given.')]).includes('No vessel is named (none is on record)'));
});
