// An approved invoice as a file the company's accounting system imports (Xero, Zoho Books, QuickBooks Online):
// one row per invoice line, in the columns of that system's own invoice import. This is the file route; pushing
// the invoice through the accounting system's API is the next stage and needs VIA Labs to register an app with
// each vendor. The column names follow each vendor's import sheet as known on 14 Dec 2026 and are NOT yet
// proven against a live account: all three let the person match columns at import. Pure.
import { dpOf, lineAmount, rd, type DocData } from './types';
import type { Accounting, Format } from './format';

export type AccDoc = { number: string; issue_date: string; due_date: string | null; currency: string; buyer: string; data: DocData };
// text that a spreadsheet would run as a formula is made plain text, and line breaks become spaces
const cell = (v: string | number | null | undefined) => { let s = v == null ? '' : String(v); if (typeof v === 'string') { s = s.replace(/\s*[\r\n]+\s*/g, ' '); if (/^[=+\-@\t]/.test(s)) s = `'${s}`; } return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
const csv = (rows: (string | number | null)[][]) => rows.map((r) => r.map(cell).join(',')).join('\r\n') + '\r\n';
const describe = (l: DocData['lines'][number]) => [l.style, l.description, l.colour, l.po && `PO ${l.po}`].filter(Boolean).join(' · ');
// every line of the invoice, then each charge (freight, a discount) as its own line of one unit
const rowsOf = (d: AccDoc) => { const dp = dpOf(d.currency); return [...d.data.lines.filter((l) => l.qty).map((l) => ({ code: l.style, text: describe(l), qty: l.qty, price: l.price, amount: lineAmount(l, dp) })), ...d.data.charges.map((c) => ({ code: c.label, text: c.label, qty: 1, price: rd(c.amount, dp), amount: rd(c.amount, dp) }))]; };

export function accountingCsv(system: Exclude<Accounting, 'none'>, d: AccDoc, f: Pick<Format, 'account_code' | 'tax_code'>): string {
  const due = d.due_date || d.issue_date, ref = d.data.po || d.data.ref, rows = rowsOf(d);
  if (system === 'xero') {
    const head = ['*ContactName', 'EmailAddress', 'POAddressLine1', 'POAddressLine2', 'POAddressLine3', 'POAddressLine4', 'POCity', 'PORegion', 'POPostalCode', 'POCountry', '*InvoiceNumber', 'Reference', '*InvoiceDate', '*DueDate', 'Total', 'InventoryItemCode', '*Description', '*Quantity', '*UnitAmount', 'Discount', '*AccountCode', '*TaxType', 'TaxAmount', 'TrackingName1', 'TrackingOption1', 'TrackingName2', 'TrackingOption2', 'Currency', 'BrandingTheme'];
    return csv([head, ...rows.map((r) => [d.buyer, '', '', '', '', '', '', '', '', '', d.number, ref, d.issue_date, due, '', '', r.text, r.qty, r.price, '', f.account_code, f.tax_code, '', '', '', '', '', d.currency, ''])]);
  }
  if (system === 'zoho') {
    const head = ['Invoice Date', 'Invoice Number', 'Invoice Status', 'Customer Name', 'Due Date', 'PurchaseOrder', 'Currency Code', 'Item Name', 'Item Desc', 'Quantity', 'Item Price', 'Item Total', 'Account', 'Item Tax', 'Notes'];
    return csv([head, ...rows.map((r) => [d.issue_date, d.number, 'Draft', d.buyer, due, ref, d.currency, r.code || r.text.slice(0, 100), r.text, r.qty, r.price, r.amount, f.account_code, f.tax_code, d.data.notes])]);
  }
  // the headers of QuickBooks' sample import file as third-party guides give them (15 Dec 2026, not yet checked
  // against a live account); the import screen matches columns, so a header it does not know is matched by hand
  const head = ['Invoice No.', 'Customer', 'Invoice Date', 'Due Date', 'Terms', 'Memo', 'Item (Product/Service)', 'Item Description', 'Item Quantity', 'Item Rate', 'Item Amount', 'Item Tax Code', 'Currency'];
  return csv([head, ...rows.map((r) => [d.number, d.buyer, d.issue_date, due, d.data.payment_terms, ref, r.code, r.text, r.qty, r.price, r.amount, f.tax_code, d.currency])]);
}
export const ACCOUNTING_NAME: Record<Exclude<Accounting, 'none'>, string> = { xero: 'Xero', zoho: 'Zoho Books', quickbooks: 'QuickBooks Online' };
