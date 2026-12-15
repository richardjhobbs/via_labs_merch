import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cleanRef, counterPoints, counterText, relevant, seriesOf, standing, type MarketRow } from './market';

const row = (o: Partial<MarketRow>): MarketRow => ({ id: Math.random().toString(36), series: 'x', kind: 'fibre', name: 'X', region: null, unit: 'per kg', currency: 'USD', value: 1, note: null, match: [], as_of: '2026-01-01', source: 'Test source', source_url: null, licence: 'public', status: 'published', ...o });

test('a series keeps its history and reads its move against the figure before', () => {
  const s = seriesOf([row({ series: 'cotton', name: 'Cotton', value: 1.8, as_of: '2026-10-01' }), row({ series: 'cotton', name: 'Cotton', value: 1.62, as_of: '2026-11-01' }), row({ series: 'wage-bd', kind: 'wage', name: 'Minimum wage', region: 'BD', value: 12500, currency: 'BDT', unit: 'per month' })]);
  const c = s.find((x) => x.series === 'cotton')!;
  assert.equal(c.latest.value, 1.62); assert.equal(c.prev?.as_of, '2026-10-01'); assert.equal(c.change_pct, -10);
  assert.equal(s.find((x) => x.series === 'wage-bd')!.change_pct, null);
});

test('only the references that bear on the style are shown', () => {
  const all = seriesOf([
    row({ series: 'cotton', name: 'Cotton lint', match: ['cotton', 'cvc'] }), row({ series: 'poly', name: 'Polyester staple fibre' }),
    row({ series: 'wage-bd', kind: 'wage', name: 'Wage', region: 'BD' }), row({ series: 'wage-vn', kind: 'wage', name: 'Wage', region: 'VN' }),
    row({ series: 'fx-cny', kind: 'fx', name: 'USD/CNY', currency: 'CNY' }), row({ series: 'frt', kind: 'freight', name: 'Container index' }),
  ]);
  const got = relevant(all, { countries: ['BD'], currencies: ['USD'], materials: ['100% Cotton single jersey 180gsm'] }).map((s) => s.series).sort();
  assert.deepEqual(got, ['cotton', 'frt', 'wage-bd']);
  assert.ok(relevant(all, { countries: [], currencies: ['USD', 'CNY'], materials: [] }).some((s) => s.series === 'fx-cny'));
});

test('a counter argues only from the factory\'s own figures and published falls', () => {
  const market = seriesOf([row({ series: 'cotton', name: 'Cotton lint', value: 1.8, as_of: '2026-10-01' }), row({ series: 'cotton', name: 'Cotton lint', value: 1.62, as_of: '2026-11-01' }),
    row({ series: 'yarn', kind: 'yarn', name: 'Yarn 30s', value: 3, as_of: '2026-10-01' }), row({ series: 'yarn', kind: 'yarn', name: 'Yarn 30s', value: 3.3, as_of: '2026-11-01' }),
    row({ series: 'wage', kind: 'wage', name: 'Wage', region: 'BD', value: 90, as_of: '2026-10-01' }), row({ series: 'wage', kind: 'wage', name: 'Wage', region: 'BD', value: 80, as_of: '2026-11-01' })]);
  const p = counterPoints({ currency: 'USD', price: 6.4, labour: 1.5, asked: 5.9, asked_currency: 'USD', earlier: 6.1, cm: { cm: 1.2, currency: 'USD', samples: 3 } }, market);
  assert.deepEqual(p.map((x) => x.key), ['asked', 'earlier', 'cm', 'market:cotton']); // a rise and a wage are no argument
  assert.match(p[0].text, /USD 0\.50 above the target of USD 5\.90/);
  assert.match(p[3].text, /10% lower than on 2026-10-01 \(source: Test source\)/);
  assert.deepEqual(counterPoints({ currency: 'CNY', price: 40, labour: null, asked: 5.9, asked_currency: 'USD', earlier: null, cm: { cm: 1.2, currency: 'USD', samples: 3 } }, []), []);
  assert.deepEqual(counterPoints({ currency: 'USD', price: 5.9, labour: 1.2, asked: 5.9, asked_currency: 'USD', earlier: 6.1, cm: { cm: 1.2, currency: 'USD', samples: 3 } }, []), []);
});

test('the message states the target and never the limit', () => {
  const m = counterText({ code: 'ST-101', name: 'Polo', currency: 'USD', quoted: 6.4, counter: 5.9, incoterm: 'FOB', points: ['Point one.'], replyBy: '2026-12-20', note: null });
  assert.match(m, /Your price: USD 6\.40 per piece FOB\nOur target: USD 5\.90 per piece FOB\n\n- Point one\.\n\nPlease review and send us your revised price with its breakdown by 2026-12-20\./);
  assert.doesNotMatch(m, /limit|walk|accept|agree/i);
  assert.equal(standing(5.9, { counter: 5.9, walk_away: 6.1 }), 'met'); assert.equal(standing(6.05, { counter: 5.9, walk_away: 6.1 }), 'within');
  assert.equal(standing(6.4, { counter: 5.9, walk_away: 6.1 }), 'over'); assert.equal(standing(null, { counter: 5.9, walk_away: 6.1 }), 'none');
});

test('no reference goes in without a date, a source and a licence', () => {
  const ok = { series: 'Cotton A Index', kind: 'fibre', name: 'Cotton', value: '1,820.5', currency: 'usd', unit: 'per tonne', as_of: '2026-11-01', source: 'Some publisher', licence: 'public', match: 'Cotton, CVC' };
  const c = cleanRef(ok); assert.ok('row' in c);
  if ('row' in c) { assert.equal(c.row.series, 'cotton-a-index'); assert.equal(c.row.value, 1820.5); assert.equal(c.row.currency, 'USD'); assert.deepEqual(c.row.match, ['cotton', 'cvc']); }
  for (const k of ['source', 'licence', 'as_of', 'name']) assert.ok('error' in cleanRef({ ...ok, [k]: '' }), k);
  assert.ok('error' in cleanRef({ ...ok, value: '' })); assert.ok('row' in cleanRef({ ...ok, value: '', note: 'A note.' }));
  assert.ok('error' in cleanRef({ ...ok, source_url: 'http://x' })); assert.ok('error' in cleanRef({ ...ok, as_of: '2999-01-01' }));
});
