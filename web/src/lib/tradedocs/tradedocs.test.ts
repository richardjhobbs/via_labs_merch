import { test } from 'node:test';
import assert from 'node:assert/strict';
import { amountWords, cleanDoc, emptyDoc, totalsOf, type DocData } from './types';
import { blocked, runChecks, checkText, CHECK_CODES, type CheckInput } from './check';
import { fromOrder, fillFromFactory, type OrderSeed } from './build';
import { cleanFormat, defaultFormat, invoiceView, packingView } from './format';
import { accountingCsv } from './accounting';
import { normalizeFactory } from './read';
import { tradeDocJson } from '../exchange-json';
import en from '../../../messages/en.json';

const seller = { name: 'Meridian Sourcing Ltd', address: '1 Harbour Road\nHong Kong', tax_id: '', bank: 'Bank: Example Bank\nAccount: 000-000', signatory: 'A. Person' };
const order: OrderSeed = { po: '48812', style: 'NF-204', description: 'Mens jersey tee', composition: '100% cotton', qty: 600, sizes: { S: 100, M: 200, L: 200, XL: 100 }, colours: ['Navy', 'White'], fob: 4.25, incoterm: 'FOB', pol: 'Chittagong', pod: 'Hamburg', destination: 'Germany', grid: { Navy: { S: 50, M: 100, L: 100, XL: 50 }, White: { S: 50, M: 100, L: 100, XL: 50 } }, gridSizes: ['S', 'M', 'L', 'XL'], origin: 'Bangladesh', etd: '2026-12-20', eta: null };
const facts = { po: '48812', style: 'NF-204', qty: 600, fob: 4.25, currency: 'USD', incoterm: 'FOB', pol: 'Chittagong', pod: 'Hamburg', sizes: ['S', 'M', 'L', 'XL'], grid: order.grid, colours: order.colours };
const built = () => fromOrder(order, seller, { name: 'Northfold Supply Co.', address: '5 Elbe Strasse', city: 'Hamburg', country: 'Germany' }, defaultFormat());
const packed = (d: DocData): DocData => ({ ...d, cartons: [{ from: 1, to: 5, colour: 'Navy', sizes: { S: 10, M: 20, L: 20, XL: 10 }, pcs: 60, nw: 9.5, gw: 10.8, l: 60, w: 40, h: 30 }, { from: 6, to: 10, colour: 'White', sizes: { S: 10, M: 20, L: 20, XL: 10 }, pcs: 60, nw: 9.5, gw: 10.8, l: 60, w: 40, h: 30 }] });
const input = (d: DocData, over: Partial<CheckInput> = {}): CheckInput => ({ kind: 'export', direction: 'customer', number: 'INV-0001', issue_date: '2026-12-14', due_date: null, currency: 'USD', data: d, totals: totalsOf(d), order: facts, quote: null, styleCode: 'NF-204', ...over });
const codes = (d: DocData, over: Partial<CheckInput> = {}) => runChecks(input(d, over)).map((c) => c.code);

test('a PO becomes lines by colour with the PO price, and the totals add up', () => {
  const d = packed(built()), t = totalsOf(d);
  assert.equal(d.lines.length, 2); assert.equal(d.lines[0].qty, 300); assert.equal(d.lines[0].price, 4.25); assert.equal(d.buyer.address, '5 Elbe Strasse\nHamburg, Germany');
  assert.deepEqual([t.qty, t.goods, t.total, t.cartons, t.packed, t.nw, t.gw, t.cbm], [600, 2550, 2550, 10, 600, 95, 108, 0.72]);
});

test('a document that matches the PO has nothing to stop it', () => {
  const d = { ...packed(built()), payment_terms: 'T/T 30 days', lines: packed(built()).lines.map((l) => ({ ...l, hs: '6109.10' })) };
  const cs = runChecks(input(d));
  assert.equal(blocked(cs), false); assert.deepEqual(cs.map((c) => c.code), []);
});

test('differences from the PO are shown with their figures, never assumed away', () => {
  const d = packed(built());
  d.lines[0] = { ...d.lines[0], sizes: { S: 50, M: 100, L: 100, XL: 62 }, qty: 312, price: 4.4 };
  const cs = runChecks(input(d)), by = (c: string) => cs.find((x) => x.code === c);
  assert.equal(by('qty_over')?.p.pct, 2); assert.ok(by('price_differs')); assert.ok(by('split_differs')); assert.ok(by('packed_differs'));
  assert.equal(by('packed_differs')?.level, 'stop'); assert.equal(by('qty_over')?.level, 'check');
  assert.match(checkText(by('qty_over')!), /612 pieces against 600/);
});

test('the document is checked against itself', () => {
  const d = packed(built());
  assert.ok(codes(d, { number: null }).includes('no_number'));
  assert.ok(codes({ ...d, cartons: [{ ...d.cartons[0] }, { ...d.cartons[1], from: 5 }] }).includes('carton_overlap'));
  assert.ok(codes({ ...d, cartons: [{ ...d.cartons[0], gw: 5 }, d.cartons[1]] }).includes('gross_under_net'));
  assert.ok(codes(d, { currency: 'EUR' }).includes('currency_differs'));
  assert.ok(codes(d, { quote: { price: 4.1, currency: 'USD', incoterm: 'FOB', version: 2 } }).includes('quote_differs'));
  assert.ok(codes({ ...d, cartons: [] }).includes('no_cartons'));
  assert.ok(codes(d, { due_date: '2026-12-01' }).includes('due_before_date'));
});

test('every check has its sentence in the message file', () => {
  const have = Object.keys((en as unknown as { documents: { check: Record<string, string> } }).documents.check).sort();
  assert.deepEqual(have, [...CHECK_CODES].sort());
});

test('the form is cleaned: only named sizes, whole pieces, sizes win over a typed quantity', () => {
  const d = cleanDoc({ sizes: ['S', 'M'], lines: [{ description: 'Tee', sizes: { S: '10', M: 5.4, XXL: 9 }, qty: 99, price: '4.123456' }], cartons: [{ from: 3, to: 1, pcs: 12 }], charges: [{ label: 'Freight', amount: '120.456' }, { label: '', amount: 5 }], etd: 'tomorrow' });
  assert.deepEqual(d.lines[0].sizes, { S: 10, M: 5 }); assert.equal(d.lines[0].qty, 15); assert.equal(d.lines[0].price, 4.1235);
  assert.equal(d.cartons[0].to, 3); assert.equal(d.charges.length, 1); assert.equal(d.charges[0].amount, 120.46); assert.equal(d.etd, '');
  assert.equal(cleanDoc(null).title, 'COMMERCIAL INVOICE');
});

test('the factory figures fill the packing list and the pieces, never the price', () => {
  const read = normalizeFactory({ kind: 'packing_list', number: 'PL-1', date: '2026-12-10', po: '48812', style: 'NF-204', vessel: 'MV Example', bl_no: '', container: '', lines: [], total_cartons: '10', total_pcs: '588',
    cartons: [{ from: '1', to: '5', colour: 'navy', sizes: [{ size: 'S', qty: '10' }, { size: 'M', qty: '20' }, { size: 'L', qty: '20' }, { size: 'XL', qty: '10' }], pcs: '60', nw: '9.5', gw: '10.8', l: '60', w: '40', h: '30' }, { from: '6', to: '9', colour: 'White', sizes: [{ size: 'S', qty: '12' }, { size: 'M', qty: '24' }, { size: 'L', qty: '24' }, { size: 'XL', qty: '12' }], pcs: '72', nw: '', gw: '', l: '', w: '', h: '' }, { from: '10', to: '10', colour: 'Grey', sizes: [], pcs: '12', nw: '', gw: '', l: '', w: '', h: '' }] });
  const r = fillFromFactory(built(), read);
  assert.equal(r.filled, 2); assert.equal(r.data.lines[0].qty, 300); assert.equal(r.data.lines[1].qty, 288); assert.equal(r.data.lines[1].price, 4.25);
  assert.equal(r.data.cartons.length, 3); assert.deepEqual(r.unmatched, ['grey: 12']); assert.equal(r.data.vessel, 'MV Example');
});

test('a format sets the titles, the columns and their headings; sizes spread across', () => {
  const f = cleanFormat({ invoice_title: 'INVOICE', invoice_cols: [{ field: 'style', heading: 'Article' }, { field: 'sizes' }, { field: 'qty', heading: 'Qty' }, { field: 'amount' }, { field: 'bogus', heading: 'x' }, { field: 'style', heading: 'again' }], outputs: ['pdf', 'nope'], accounting: 'xero' });
  assert.deepEqual(f.invoice_cols.map((c) => c.field), ['style', 'sizes', 'qty', 'amount']); assert.deepEqual(f.outputs, ['pdf']); assert.equal(f.accounting, 'xero');
  const d = packed(built()), v = invoiceView({ number: 'INV-0001', issue_date: '2026-12-14', due_date: null, currency: 'USD', data: { ...d, title: '' } }, f);
  assert.deepEqual(v.table.head, ['Article', 'S', 'M', 'L', 'XL', 'Qty', 'Amount']); assert.deepEqual(v.table.rows[0], ['NF-204', '50', '100', '100', '50', '300', '1,275.00']);
  assert.deepEqual(v.table.foot, ['TOTAL', '100', '200', '200', '100', '600', '2,550.00']); assert.equal(v.title, 'INVOICE');
  assert.equal(v.words, 'SAY USD TWO THOUSAND FIVE HUNDRED AND FIFTY ONLY');
  const p = packingView({ number: 'INV-0001', issue_date: '2026-12-14', due_date: null, currency: 'USD', data: d }, defaultFormat());
  assert.equal(p.table.rows[0][0], '1 - 5'); assert.equal(p.sums[0][1], '10'); assert.equal(p.sums[4][1], '0.720');
});

test('amounts in words', () => {
  assert.equal(amountWords(12450.5, 'usd'), 'SAY USD TWELVE THOUSAND FOUR HUNDRED AND FIFTY AND CENTS FIFTY ONLY');
  assert.equal(amountWords(1000001, 'EUR'), 'SAY EUR ONE MILLION ONE ONLY'); assert.equal(amountWords(0, 'USD'), 'SAY USD ZERO ONLY');
});

test('the accounting file has one row per line and each charge, in the system\'s columns', () => {
  const d = { ...packed(built()), charges: [{ label: 'Freight', amount: 120 }] };
  const doc = { number: 'INV-0001', issue_date: '2026-12-14', due_date: '2027-01-13', currency: 'USD', buyer: 'Northfold Supply Co.', data: d };
  const xero = accountingCsv('xero', doc, { account_code: '200', tax_code: 'Tax Exempt' }).trim().split('\r\n');
  assert.equal(xero.length, 4); assert.ok(xero[0].startsWith('*ContactName,')); assert.ok(xero[1].includes('INV-0001,48812,2026-12-14,2027-01-13')); assert.ok(xero[3].includes('Freight,1,120'));
  assert.ok(accountingCsv('zoho', doc, { account_code: '', tax_code: '' }).startsWith('Invoice Date,Invoice Number'));
  assert.ok(accountingCsv('quickbooks', doc, { account_code: '', tax_code: '' }).startsWith('InvoiceNo,Customer'));
});

test('the JSON holds the figures of the invoice and the packing list', () => {
  const d = packed(built());
  const j = tradeDocJson({ kind: 'export', number: 'INV-0001', issue_date: '2026-12-14', due_date: null, currency: 'USD', approved: true, data: d }, { from: 'Meridian Sourcing Ltd', to: 'Northfold Supply Co.', generated_at: '2026-12-14T00:00:00Z' });
  assert.equal(j.format, 'via.merch.commercial_invoice'); assert.equal(j.format_version, 1); assert.equal(j.totals.total, 2550); assert.equal(j.packing_list?.totals.cartons, 10); assert.equal(j.lines[0].quantity_by_size.M, 100);
  assert.equal(tradeDocJson({ kind: 'other', number: null, issue_date: null, due_date: null, currency: 'USD', approved: false, data: emptyDoc() }, { from: 'a', to: 'b', generated_at: 'x' }).packing_list, null);
});

test('a paper is recognised from its file name, typed by its extension, and stored under the document', async () => {
  const { guessPaper, paperMime, paperKey, paperFixed } = await import('./papers');
  assert.deepEqual(['Form A CO 48812.pdf', 'HBL-SGN1234.pdf', 'telex release.jpg', 'MAWB 176-1234.pdf', 'Final inspection report.pdf', 'fumigation cert.pdf', 'scan0001.pdf', 'colour test report.xlsx'].map(guessPaper), ['co', 'bl', 'bl', 'awb', 'inspection', 'fumigation', 'other', 'test']);
  assert.equal(paperMime('BL.PDF'), 'application/pdf'); assert.equal(paperMime('run.exe'), null); assert.equal(paperMime('page.html'), null);
  assert.equal(paperKey('t1', 'd1', '../../提单 copy.pdf', 'x'), 't1/docs/d1/papers/x-copy.pdf');
  const p = { id: '1', kind: 'bl' as const, filename: 'a.pdf', storage_path: '', mime: '', bytes: 1, draft_id: 'q', created_at: '' };
  assert.equal(paperFixed({ ...p, draft: { seq: 1, status: 'sent' } }), true); assert.equal(paperFixed({ ...p, draft: { seq: 1, status: 'rejected' } }), false); assert.equal(paperFixed({ ...p, draft: null }), false);
});
