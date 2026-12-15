// The files of one document, made from the document as it stands and the customer's format: the invoice and the
// packing list as PDFs, both in one Excel workbook, the JSON for a receiving system, and the accounting import.
// Server only. Used by the download route (made on request) and by the draft that carries the document (stored).
import { invoiceView, packingView, safeName, type Format, type Output } from './format';
import { docPdf } from './pdf';
import { docXlsx } from './xlsx';
import { accountingCsv } from './accounting';
import { tradeDocJson, jsonBytes } from '../exchange-json';
import type { DocRow } from './load';

export type DocFile = { filename: string; mime: string; data: Buffer; role: string };
export const FILE_KINDS = ['invoice', 'packing', 'xlsx', 'json', 'accounting'] as const;
export type FileKind = (typeof FILE_KINDS)[number];
const XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

export async function docFile(kind: FileKind, d: DocRow, f: Format, o: { company: string; buyer: string }): Promise<DocFile | null> {
  const meta = { number: d.number, issue_date: d.issue_date, due_date: d.due_date, currency: d.currency, data: d.data };
  const name = safeName(d.number || `D-${d.seq}`), draft = d.status === 'draft' || d.status === 'submitted', isVoid = d.status === 'void';
  if (kind === 'invoice') return { filename: `${name}-invoice.pdf`, mime: 'application/pdf', role: 'invoice_pdf', data: await docPdf(invoiceView(meta, f), { draft: d.status === 'draft', void: isVoid, company: o.company }) };
  if (kind === 'packing') return d.data.cartons.length ? { filename: `${name}-packing-list.pdf`, mime: 'application/pdf', role: 'packing_list_pdf', data: await docPdf(packingView(meta, f), { draft: d.status === 'draft', void: isVoid, company: o.company }) } : null;
  if (kind === 'xlsx') return { filename: `${name}.xlsx`, mime: XLSX, role: 'workbook', data: await docXlsx(invoiceView(meta, f), d.data.cartons.length ? packingView(meta, f) : null, { company: o.company, mark: isVoid ? 'VOID' : d.status === 'draft' ? 'DRAFT, NOT APPROVED' : null }) };
  if (kind === 'json') return { filename: `${name}.json`, mime: 'application/json', role: 'data', data: jsonBytes(tradeDocJson({ kind: d.kind, number: d.number, issue_date: d.issue_date, due_date: d.due_date, currency: d.currency, approved: !draft && !isVoid, data: d.data }, { from: o.company, to: o.buyer, generated_at: new Date().toISOString() })) };
  // the accounting file exists only for an approved document: nothing unapproved is booked
  if (kind === 'accounting') return d.status === 'approved' && f.accounting !== 'none' && d.number && d.issue_date ? { filename: `${name}-${f.accounting}.csv`, mime: 'text/csv', role: 'accounting', data: Buffer.from('﻿' + accountingCsv(f.accounting, { number: d.number, issue_date: d.issue_date, due_date: d.due_date, currency: d.currency, buyer: d.data.buyer.name, data: d.data }, f), 'utf8') } : null;
  return null;
}

// The files that travel with the message, by the outputs the format asks for.
export async function sendFiles(d: DocRow, f: Format, o: { company: string; buyer: string }): Promise<DocFile[]> {
  const want = (k: Output) => f.outputs.includes(k);
  const kinds: FileKind[] = [...(want('pdf') ? (['invoice', 'packing'] as FileKind[]) : []), ...(want('xlsx') ? (['xlsx'] as FileKind[]) : []), ...(want('json') ? (['json'] as FileKind[]) : [])];
  const out: DocFile[] = [];
  for (const k of kinds) { const file = await docFile(k, d, f, o); if (file) out.push(file); }
  return out;
}
