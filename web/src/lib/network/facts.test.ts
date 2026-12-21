import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { Draft } from './profile-db';
import { toFacts, materialsOf, categoriesOf, addToDraft, refreshProfile, removedFrom, refreshDue, newFor, NO_AUTO, bandOf, type RawFacts } from './facts';

const raw: RawFacts = {
  pos: 39, styles: 3, customers: 5,
  lines: [
    { t: 'tops heavyweight organic tee', n: 1 }, { t: 'tops long-sleeve organic tee', n: 1 }, { t: 'tops organic jersey tee, stripe', n: 1 },
    { t: 'tops oxford shirt, button-down', n: 1 }, { t: 'tops poplin shirt, long sleeve', n: 1 }, { t: 'woven shirt gs tech uv snap front shirt', n: 2 },
    { t: 'kids kids graphic tee', n: 1 }, { t: 'kids girls jersey dress', n: 1 }, { t: 'baby kids sleepsuit', n: 1 },
    { t: 'tops crew sweatshirt, 400gsm', n: 1 }, { t: 'dresses linen midi dress', n: 1 }, { t: 'dresses linen mini dress', n: 1 },
  ],
  compositions: [
    { t: '100% organic cotton jersey', n: 2 }, { t: '100% organic cotton poplin', n: 2 }, { t: '88% recycled nylon 12% elastane', n: 1 },
    { t: '98% cotton 2% elastane twill', n: 2 }, { t: '100% linen', n: 2 },
  ],
  markets: [{ v: 'GB', n: 10 }, { v: 'JP', n: 2 }, { v: 'gb', n: 9 }],
  incoterms: [{ v: 'FOB', n: 30 }, { v: 'FOB, LC AT SIGHT', n: 9 }, { v: 'CIF', n: 1 }],
  ports: [{ v: 'Yantian', n: 9 }, { v: 'Karachi', n: 2 }],
  qty_p10: 2560, qty_n: 39, month_p75: 206300, months_n: 1, lead_median: 62, lead_n: 4, dev_median: null, dev_n: 0,
  last_activity: '2026-12-15T05:33:24Z',
};

test('free text maps to the profile codes', () => {
  assert.deepEqual(materialsOf('100% organic cotton poplin').sort(), ['organic_cotton']);
  assert.deepEqual(materialsOf('80% cotton 20% recycled poly').sort(), ['cotton', 'recycled_polyester']);
  assert.deepEqual(materialsOf('98% cotton 2% elastane 11oz').sort(), ['cotton', 'denim_fabric', 'elastane_blends']);
  assert.deepEqual(materialsOf('52% merino 48% tencel').sort(), ['lyocell', 'wool']);
  assert.ok(categoriesOf('tops organic jersey tee').includes('tshirts'));
  assert.ok(!categoriesOf('crew sweatshirt').includes('shirts'));
  assert.ok(!categoriesOf('t-shirt').includes('shirts'));
  assert.ok(categoriesOf('oxford shirt').includes('shirts'));
  assert.deepEqual(categoriesOf('tops'), []);
  assert.equal(bandOf(206300), '200k_1m');
});

test('only what at least three POs or styles show is suggested, as codes and bands', () => {
  const f = toFacts(raw);
  assert.deepEqual(f.categories.map((x) => x.v).sort(), ['dresses', 'kidswear', 'shirts', 'tshirts']);
  assert.equal(f.categories.find((x) => x.v === 'shirts')!.n, 4);
  assert.deepEqual(f.materials.map((x) => x.v).sort(), ['elastane_blends', 'organic_cotton']);
  assert.deepEqual(f.segments.map((x) => x.v), ['kids']);
  assert.deepEqual(f.markets, [{ v: 'GB', n: 10 }]);
  assert.deepEqual(f.incoterms, [{ v: 'FOB', n: 39 }]);
  assert.deepEqual(f.ports, [{ v: 'Yantian', n: 9 }]);
  assert.deepEqual(f.moq_per_style, { v: 2600, n: 39 });
  assert.equal(f.capacity, undefined); // one month of orders says nothing about capacity
  assert.deepEqual(f.bulk_lead_days, { v: 60, n: 4 });
  assert.equal(f.dev_lead_days, undefined);
  // nothing but codes, bands, counts and the activity date
  assert.doesNotMatch(JSON.stringify(f), /organic jersey|poplin|oxford|LC AT SIGHT|Karachi/i);
});

test('a person adds suggestions: lists joined, a value set only where none', () => {
  const f = toFacts(raw);
  const { draft, added } = addToDraft({ categories: ['knitwear'], moq_per_style: 500 }, f, ['categories', 'moq_per_style', 'bulk_lead_days']);
  assert.deepEqual(draft.categories, ['knitwear', 'tshirts', 'shirts', 'kidswear', 'dresses']);
  assert.equal(draft.moq_per_style, 500);
  assert.equal(draft.bulk_lead_days, 60);
  assert.deepEqual(added, ['categories', 'bulk_lead_days']);
  assert.ok(!newFor(draft, f).includes('categories'));
});

test('the refresh keeps the person in charge', () => {
  const f1 = toFacts(raw);
  const start: Draft = { categories: ['knitwear'], bulk_lead_days: 45 };
  const r1 = refreshProfile(start, NO_AUTO, f1);
  assert.deepEqual(r1.profile.categories, ['knitwear', 'tshirts', 'shirts', 'kidswear', 'dresses']);
  assert.equal(r1.profile.bulk_lead_days, 45); // the person's own value stays
  assert.equal(r1.profile.moq_per_style, 2600);
  assert.deepEqual(r1.auto.lists.categories, ['tshirts', 'shirts', 'kidswear', 'dresses']);

  // the work no longer shows dresses; the person took out kidswear and set their own MOQ
  const f2 = toFacts({ ...raw, lines: raw.lines.filter((l) => !/dress/.test(l.t)), qty_p10: 3100 });
  const edited: Draft = { ...r1.profile, categories: ['knitwear', 'tshirts', 'shirts', 'dresses'], moq_per_style: 1000 };
  const gone = removedFrom(edited, r1.auto);
  assert.deepEqual(gone, ['categories:kidswear']);
  const r2 = refreshProfile(edited, r1.auto, f2, gone);
  assert.deepEqual(r2.profile.categories, ['knitwear', 'tshirts', 'shirts']);
  assert.equal(r2.profile.moq_per_style, 1000);
  assert.ok(r2.auto.dismissed.includes('categories:kidswear'));
  // and kidswear stays out on the next pass too
  const r3 = refreshProfile(r2.profile, r2.auto, toFacts(raw));
  assert.ok(!r3.profile.categories!.includes('kidswear'));
  assert.ok(r3.profile.categories!.includes('dresses'));
});

test('a refresh runs every 15 days only when the company has worked since', () => {
  const now = Date.parse('2026-12-21T00:00:00Z');
  const row = { auto_refresh: true, refreshed_at: '2026-12-01T00:00:00Z', auto_refresh_at: '2026-11-01T00:00:00Z', published_at: '2026-11-01T00:00:00Z' };
  assert.equal(refreshDue(row, '2026-12-10T00:00:00Z', now), true);
  assert.equal(refreshDue(row, '2026-11-20T00:00:00Z', now), false);
  assert.equal(refreshDue({ ...row, refreshed_at: '2026-12-10T00:00:00Z' }, '2026-12-15T00:00:00Z', now), false);
  assert.equal(refreshDue({ ...row, auto_refresh: false }, '2026-12-15T00:00:00Z', now), false);
  assert.equal(refreshDue({ ...row, refreshed_at: null }, '2026-12-15T00:00:00Z', now), true);
});
