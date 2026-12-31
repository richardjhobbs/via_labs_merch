import { test } from 'node:test';
import assert from 'node:assert/strict';
import { COLS, H, colours, num, price, toIso } from './import-parse';
import { countryCode } from './countries';

test('column names as offices write them', () => {
  for (const k of ['PO', 'PO No.', 'PO#', 'po number', 'Purchase Order', '﻿PO']) assert.equal(H({ [k]: '48900' }, ...COLS.po), '48900', k);
  for (const k of ['ETD', 'Ship Date', 'Ex-Factory', 'ETD date']) assert.equal(H({ [k]: '2026-12-20' }, ...COLS.etd), '2026-12-20', k);
  assert.equal(H({ 'Order Qty': '1200' }, ...COLS.qty), '1200');
  assert.equal(H({ 'FOB Price': '4.5' }, ...COLS.fob), '4.5');
  assert.equal(H({ Notes: 'x' }, ...COLS.po), null);
});

test('numbers in any national format', () => {
  assert.equal(num('1,200'), 1200);
  assert.equal(num('$4.50'), 4.5);
  assert.equal(num('4,50'), 4.5, 'decimal comma');
  assert.equal(num('1.200,50'), 1200.5);
  assert.equal(num('1,200.50'), 1200.5);
  assert.equal(num('12 000'), 12000);
  assert.equal(num(''), null);
  assert.equal(num(3), 3);
});

test('dates in the usual formats; impossible dates refused', () => {
  assert.equal(toIso('2026-12-20'), '2026-12-20');
  assert.equal(toIso('20/12/2026'), '2026-12-20');
  assert.equal(toIso('12/20/2026'), '2026-12-20', 'month first when the day is over 12');
  assert.equal(toIso('05/12/2026'), '2026-12-05', 'ambiguous: day first');
  assert.equal(toIso('20.12.2026'), '2026-12-20');
  assert.equal(toIso('20-Dec-26'), '2026-12-20');
  assert.equal(toIso('20 December 2026'), '2026-12-20');
  assert.equal(toIso('Dec 20, 2026'), '2026-12-20');
  assert.equal(toIso(46376), '2026-12-20', 'spreadsheet date number');
  assert.equal(toIso('31/02/2026'), null);
  assert.equal(toIso('soon'), null);
});

test('a price column that names its currency or unit is still the price', () => {
  assert.deepEqual(price({ 'Unit price USD': 6.85 }), { value: 6.85, currency: 'USD' });
  assert.deepEqual(price({ 'FOB (US$)': '3.40' }), { value: '3.40', currency: 'USD' });
  assert.deepEqual(price({ 'Price/pc EUR': '4,10' }), { value: '4,10', currency: 'EUR' });
  assert.deepEqual(price({ 'USD FOB': 2 }), { value: 2, currency: 'USD' });
  assert.deepEqual(price({ FOB: 5, 'Unit price EUR': 9 }), { value: 5, currency: null });
  assert.deepEqual(price({ 'Price per pc': 7 }), { value: 7, currency: null });
  assert.deepEqual(price({ Qty: 100, 'Custom house': 'x' }), { value: null, currency: null });
});

test('colours of a PO are read as a list', () => {
  assert.deepEqual(colours('Navy / White'), ['Navy', 'White']);
  assert.deepEqual(colours('Black, Ecru; Sage and Navy'), ['Black', 'Ecru', 'Sage', 'Navy']);
  assert.deepEqual(colours(''), []);
});

test('a country is read by name or code, never by its first two letters', () => {
  assert.equal(countryCode('China'), 'CN'); assert.equal(countryCode('Vietnam'), 'VN'); assert.equal(countryCode('Viet Nam'), 'VN');
  assert.equal(countryCode('United Kingdom'), 'GB'); assert.equal(countryCode('UK'), 'GB'); assert.equal(countryCode('usa'), 'US');
  assert.equal(countryCode('au'), 'AU'); assert.equal(countryCode('Australia'), 'AU'); assert.equal(countryCode('Türkiye'), 'TR');
  assert.equal(countryCode('Hai Phong'), null); assert.equal(countryCode('ZZ'), null); assert.equal(countryCode(''), null);
});
