// What the export document pages and actions read (lib/tradedocs): the document, the customer's format, the
// company's own details, and the facts the cross-check compares against (the PO, the confirmed quote, the style).
// Read with the caller's client, so a person's own access decides what they see.
import type { SupabaseClient } from '@supabase/supabase-js';
import { hasFeature, type TenantSettings } from '../features';
import { scopeOf, type Membership } from '../tenant';
import { splitOf } from '../split';
import { cleanDoc, dpOf, totalsOf, DOC_FEATURE, type DocData, type DocKind, type DocStatus, type Totals } from './types';
import { cleanFormat, defaultFormat, type Format } from './format';
import { runChecks, type Check, type OrderFacts, type QuoteFacts } from './check';
import type { OrderSeed, PartyFacts, Seller } from './build';

type Client = SupabaseClient<any, 'merch', any>; // eslint-disable-line @typescript-eslint/no-explicit-any
export const DOC_WRITERS = ['owner', 'manager', 'merchandiser', 'logistics'];
export const DOC_COLS = 'id, tenant_id, seq, kind, direction, party_id, order_id, style_id, sample_id, format_id, number, issue_date, due_date, currency, data, totals, checks, source, status, draft_id, created_by, submitted_by, submitted_at, approved_by, approved_at, decision_note, submit_note, created_at, updated_at';
export type DocRow = {
  id: string; tenant_id: string; seq: number; kind: DocKind; direction: 'customer' | 'supplier'; party_id: string | null; order_id: string | null; style_id: string | null; sample_id: string | null; format_id: string | null;
  number: string | null; issue_date: string | null; due_date: string | null; currency: string; data: DocData; totals: Totals; checks: Check[]; source: { filename?: string; read?: unknown; at?: string };
  status: DocStatus; draft_id: string | null; created_by: string | null; submitted_by: string | null; submitted_at: string | null; approved_by: string | null; approved_at: string | null; decision_note: string | null; submit_note: string | null; created_at: string; updated_at: string;
};

export async function docsOn(sb: Client, tenantId: string) {
  const { data } = await sb.from('tenants').select('settings').eq('id', tenantId).maybeSingle();
  return hasFeature((data?.settings || null) as TenantSettings | null, DOC_FEATURE);
}

// Owners and managers approve; so does a person the owner or a manager has named (the accountant).
export async function mayApprove(sb: Client, m: Pick<Membership, 'id' | 'role'>) {
  if (['owner', 'manager'].includes(m.role)) return m.id !== 'admin';
  if (!/^[0-9a-f-]{36}$/i.test(m.id) || m.role === 'partner') return false;
  const { data } = await sb.from('memberships').select('approves_documents').eq('id', m.id).maybeSingle();
  return !!data?.approves_documents;
}

export async function getDoc(sb: Client, tenantId: string, id: string): Promise<DocRow | null> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const { data } = await sb.from('trade_docs').select(DOC_COLS).eq('tenant_id', tenantId).eq('id', id).maybeSingle();
  if (!data) return null;
  const d = data as unknown as DocRow;
  return { ...d, data: cleanDoc(d.data), totals: totalsOf(cleanDoc(d.data), dpOf(d.currency)), checks: Array.isArray(d.checks) ? d.checks : [], source: d.source || {} };
}

// A person who handles some customers only sees the documents of those customers (by the addressee, the PO's
// customer or the style's customer).
export async function docInScope(sb: Client, m: Pick<Membership, 'role' | 'scopes'>, d: Pick<DocRow, 'tenant_id' | 'party_id' | 'order_id' | 'style_id'> & { created_by?: string | null }, uid?: string | null) {
  const scope = scopeOf(m);
  if (!scope) return true;
  // a charge to a supplier with no PO or style belongs to nobody's customer: the person who raised it keeps it
  if (!d.order_id && !d.style_id && d.created_by && uid && d.created_by === uid) return true;
  if (d.party_id && scope.includes(d.party_id)) return true;
  const [{ data: o }, { data: s }] = await Promise.all([
    d.order_id ? sb.from('orders').select('customer_id').eq('tenant_id', d.tenant_id).eq('id', d.order_id).maybeSingle() : Promise.resolve({ data: null }),
    d.style_id ? sb.from('styles').select('customer_id').eq('tenant_id', d.tenant_id).eq('id', d.style_id).maybeSingle() : Promise.resolve({ data: null }),
  ]);
  return !!((o?.customer_id && scope.includes(o.customer_id)) || (s?.customer_id && scope.includes(s.customer_id)));
}

export async function sellerOf(sb: Client, tenant: { id: string; name: string }): Promise<Seller & { prefix: string; next: number }> {
  const { data } = await sb.from('trade_settings').select('seller, bank, signatory, number_prefix, next_number').eq('tenant_id', tenant.id).maybeSingle();
  const s = (data?.seller || {}) as { name?: string; address?: string; tax_id?: string };
  return { name: s.name || tenant.name, address: s.address || '', tax_id: s.tax_id || '', bank: data?.bank || '', signatory: data?.signatory || '', prefix: data?.number_prefix ?? 'INV-', next: data?.next_number || 1 };
}
export const nextNumber = (s: { prefix: string; next: number }) => `${s.prefix}${String(s.next).padStart(4, '0')}`;

export type FormatRow = { id: string; party_id: string | null; name: string; spec: Format; checked: boolean };
export async function listFormats(sb: Client, tenantId: string): Promise<FormatRow[]> {
  const { data } = await sb.from('doc_formats').select('id, party_id, name, spec, checked').eq('tenant_id', tenantId).order('name');
  return ((data || []) as unknown as FormatRow[]).map((f) => ({ ...f, spec: cleanFormat(f.spec) }));
}
// The format a document is set in: the one chosen on it, else the customer's, else the company's own, else ours.
export function pickFormat(all: FormatRow[], formatId: string | null, partyId: string | null): { id: string | null; spec: Format } {
  const ok = all.filter((f) => f.checked);
  const f = ok.find((x) => x.id === formatId) || (partyId ? ok.find((x) => x.party_id === partyId) : null) || ok.find((x) => !x.party_id) || null;
  return f ? { id: f.id, spec: f.spec } : { id: null, spec: defaultFormat() };
}

export async function partyFacts(sb: Client, tenantId: string, id: string | null): Promise<(PartyFacts & { id: string; kind: string; lang: string | null }) | null> {
  if (!id || !/^[0-9a-f-]{36}$/i.test(id)) return null;
  const { data } = await sb.from('parties').select('id, name, kind, city, country, lang, meta').eq('tenant_id', tenantId).eq('id', id).is('archived_at', null).maybeSingle();
  if (!data) return null;
  let country = data.country as string | null;
  try { if (country && /^[A-Z]{2}$/.test(country)) country = new Intl.DisplayNames(['en'], { type: 'region' }).of(country) || country; } catch { /* keep the code */ }
  return { id: data.id, name: data.name, kind: data.kind, lang: data.lang, address: ((data.meta as { address?: string } | null)?.address || null), city: data.city, country };
}

const ORDER = 'id, po, style, description, composition, qty, sizes, colours, fob, currency, incoterm, pol, pod, destination, style_id, customer_id, meta, factory:parties!orders_factory_id_fkey(country), milestones(key, plan_date, expected_date, actual_date)';
type OrderRaw = { id: string; po: string; style: string | null; description: string | null; composition: string | null; qty: number | null; sizes: Record<string, number> | null; colours: string[] | null; fob: number | null; currency: string | null; incoterm: string | null; pol: string | null; pod: string | null; destination: string | null; style_id: string | null; customer_id: string | null; meta: unknown; factory: { country: string | null } | null; milestones: { key: string; plan_date: string | null; expected_date: string | null; actual_date: string | null }[] };
const regionName = (c: string | null | undefined) => { try { return c && /^[A-Z]{2}$/.test(c) ? new Intl.DisplayNames(['en'], { type: 'region' }).of(c) || c : c || null; } catch { return c || null; } };

export async function orderFor(sb: Client, tenantId: string, id: string | null): Promise<{ seed: OrderSeed; facts: OrderFacts; currency: string; customer_id: string | null; style_id: string | null; id: string } | null> {
  if (!id || !/^[0-9a-f-]{36}$/i.test(id)) return null;
  const { data } = await sb.from('orders').select(ORDER).eq('tenant_id', tenantId).eq('id', id).maybeSingle();
  if (!data) return null;
  const o = data as unknown as OrderRaw, split = splitOf(o.meta);
  const ms = (k: string) => { const m = (o.milestones || []).find((x) => x.key === k); return m ? m.actual_date || m.expected_date || m.plan_date : null; };
  const fob = o.fob == null ? null : Number(o.fob);
  return {
    id: o.id, currency: o.currency || 'USD', customer_id: o.customer_id, style_id: o.style_id,
    seed: { po: o.po, style: o.style, description: o.description, composition: o.composition, qty: o.qty, sizes: o.sizes || {}, colours: o.colours || [], fob, incoterm: o.incoterm, pol: o.pol, pod: o.pod, destination: regionName(o.destination), grid: split?.grid || null, gridSizes: split?.sizes || [], origin: regionName(o.factory?.country), etd: ms('etd'), eta: ms('eta') },
    facts: { po: o.po, style: o.style, qty: o.qty, fob, currency: o.currency, incoterm: o.incoterm, pol: o.pol, pod: o.pod, sizes: split?.sizes || Object.keys(o.sizes || {}), grid: split?.grid || null, colours: o.colours || [] },
  };
}

// The price the invoice is held against: the newest quote to the customer that an owner or manager approved
// (cost_sheets kind customer_quote). A costing file on the style is not it: that may be the factory's own price,
// and an invoice to the customer never matches that. Only the quoted price, currency and term are read, never a
// cost or margin, and by the service role where given, since the people who write documents do not read sheets.
export async function quoteFor(sb: Client, tenantId: string, styleId: string | null): Promise<QuoteFacts | null> {
  if (!styleId) return null;
  const { data } = await sb.from('cost_sheets').select('price:totals->price, currency, incoterm, version').eq('tenant_id', tenantId).eq('style_id', styleId).eq('kind', 'customer_quote').eq('status', 'approved').order('version', { ascending: false }).limit(1).maybeSingle();
  const q = data as { price: number | string | null; currency: string | null; incoterm: string | null; version: number | null } | null;
  const price = q?.price == null ? NaN : Number(q.price);
  return q && Number.isFinite(price) ? { price, currency: q.currency || null, incoterm: q.incoterm || null, version: q.version ?? null } : null;
}

// The cross-check of a document as it stands, against what is on file now.
export async function checksFor(sb: Client, d: Pick<DocRow, 'tenant_id' | 'kind' | 'direction' | 'number' | 'issue_date' | 'due_date' | 'currency' | 'data' | 'order_id' | 'style_id'> & { id?: string }, admin?: Client): Promise<Check[]> {
  const o = await orderFor(sb, d.tenant_id, d.order_id);
  const styleId = d.style_id || o?.style_id || null;
  const [quote, style, own, others] = await Promise.all([
    d.direction === 'customer' ? quoteFor(admin || sb, d.tenant_id, styleId) : Promise.resolve(null),
    styleId ? sb.from('styles').select('code').eq('tenant_id', d.tenant_id).eq('id', styleId).maybeSingle().then((r) => r.data) : Promise.resolve(null),
    // the company's own saved payment text, read by its owners and managers only: the service role compares, nobody is shown it
    admin ? admin.from('trade_settings').select('bank').eq('tenant_id', d.tenant_id).maybeSingle().then((r) => r.data) : Promise.resolve(undefined),
    // pieces on the other invoices of this PO that are not void, so part shipments are added up
    d.order_id && d.direction === 'customer' && d.kind === 'export' ? (admin || sb).from('trade_docs').select('id, totals').eq('tenant_id', d.tenant_id).eq('order_id', d.order_id).eq('kind', 'export').eq('direction', 'customer').neq('status', 'void').then((r) => r.data) : Promise.resolve(null),
  ]);
  const before = ((others || []) as { id: string; totals: { qty?: number } | null }[]).filter((x) => x.id !== d.id).reduce((a, x) => a + (Number(x.totals?.qty) || 0), 0);
  return runChecks({ kind: d.kind, direction: d.direction, number: d.number, issue_date: d.issue_date, due_date: d.due_date, currency: d.currency, data: d.data, totals: totalsOf(d.data, dpOf(d.currency)), sellerBank: own === undefined ? null : ((own as { bank?: string } | null)?.bank || ''), shippedBefore: before, order: d.direction === 'customer' && d.kind === 'export' ? o?.facts || null : null, quote, styleCode: (style as { code?: string } | null)?.code || null });
}
