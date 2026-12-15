// Reads for the costing pages (migration 0051). Every query carries the company; the person's own client is used,
// so row level security decides who sees a sheet (owners, managers and merchandisers).
import type { SupabaseClient } from '@supabase/supabase-js';
import { cleanRules, DEFAULT_RULES, GROUPS, type Group, type Line, type LineSource, type Rules } from './calc';

type Client = SupabaseClient<any, 'merch', any>; // eslint-disable-line @typescript-eslint/no-explicit-any
export const COSTING_ROLES = ['owner', 'manager', 'merchandiser'];
export const RULES_ROLES = ['owner', 'manager'];

export type SheetRow = {
  id: string; style_id: string; kind: 'internal' | 'factory_quote' | 'customer_quote'; version: number; label: string | null;
  status: 'draft' | 'confirmed' | 'approved' | 'superseded'; currency: string; incoterm: string | null; quantity: number | null; sam: number | null;
  rules: Rules; totals: Record<string, unknown> | null; source: string; note: string | null;
  created_by_name: string | null; confirmed_at: string | null; confirmed_by_name: string | null; created_at: string;
  party_id: string | null; record_id: string | null; basis_sheet_id: string | null; approved_at: string | null; approved_by_name: string | null;
  party: { id: string; name: string } | null;
};
const SHEET = 'id, style_id, kind, version, label, status, currency, incoterm, quantity, sam, rules, totals, source, note, created_by_name, confirmed_at, confirmed_by_name, created_at, party_id, record_id, basis_sheet_id, approved_at, approved_by_name, party:parties!cost_sheets_party_id_fkey(id, name)';

/** The company's rules, with the customer's own on top where that customer has a row. */
export async function loadRules(sb: Client, tenantId: string, customerId?: string | null): Promise<{ rules: Rules; set: boolean; updated_at: string | null; updated_by_name: string | null }> {
  const { data } = await sb.from('cost_rules').select('customer_id, rules, updated_at, updated_by_name').eq('tenant_id', tenantId);
  const company = (data || []).find((r) => !r.customer_id), customer = customerId ? (data || []).find((r) => r.customer_id === customerId) : null;
  let rules = cleanRules(company?.rules || {}, DEFAULT_RULES);
  if (customer) rules = cleanRules(customer.rules || {}, rules);
  return { rules, set: !!company, updated_at: (company?.updated_at as string) || null, updated_by_name: (company?.updated_by_name as string) || null };
}

export async function listSheets(sb: Client, tenantId: string, styleId: string, kind: SheetRow['kind'] = 'internal'): Promise<SheetRow[]> {
  const { data } = await sb.from('cost_sheets').select(SHEET).eq('tenant_id', tenantId).eq('style_id', styleId).eq('kind', kind).order('version', { ascending: false });
  return ((data || []) as unknown as SheetRow[]).map((s) => ({ ...s, rules: cleanRules(s.rules) }));
}

export async function sheetLines(sb: Client, tenantId: string, sheetId: string): Promise<Line[]> {
  const { data } = await sb.from('cost_lines').select('grp, item, consumption, unit, wastage_pct, unit_price, amount, source, material_id, note').eq('tenant_id', tenantId).eq('sheet_id', sheetId).order('pos');
  return (data || []).filter((l) => (GROUPS as readonly string[]).includes(l.grp)).map((l) => ({ group: l.grp as Group, item: l.item, consumption: l.consumption, unit: l.unit, wastage_pct: l.wastage_pct, unit_price: l.unit_price, amount: l.amount, source: l.source as LineSource, material_id: l.material_id, note: l.note }));
}

export const lineRow = (tenantId: string, sheetId: string, l: Line, pos: number) => ({ tenant_id: tenantId, sheet_id: sheetId, pos, grp: l.group, item: l.item.slice(0, 200), consumption: l.consumption, unit: l.unit, wastage_pct: l.wastage_pct, unit_price: l.unit_price, amount: l.amount, source: l.source, material_id: l.material_id || null, note: l.note ? l.note.slice(0, 300) : null });

/** Every sheet on a style, newest version first within its kind. */
export async function allSheets(sb: Client, tenantId: string, styleId: string): Promise<SheetRow[]> {
  const { data } = await sb.from('cost_sheets').select(SHEET).eq('tenant_id', tenantId).eq('style_id', styleId).order('version', { ascending: false });
  return ((data || []) as unknown as SheetRow[]).map((s) => ({ ...s, rules: cleanRules(s.rules) }));
}

/** The lines of factory quote sheets as written (their own groups, overhead and profit included), by sheet. */
export async function quoteLines(sb: Client, tenantId: string, sheetIds: string[]): Promise<Map<string, { group: string; amount: number | null }[]>> {
  const out = new Map<string, { group: string; amount: number | null }[]>();
  if (!sheetIds.length) return out;
  const { data } = await sb.from('cost_lines').select('sheet_id, grp, amount').eq('tenant_id', tenantId).in('sheet_id', sheetIds).order('pos');
  for (const l of data || []) out.set(l.sheet_id, [...(out.get(l.sheet_id) || []), { group: l.grp, amount: l.amount }]);
  return out;
}

const tnum = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const ttext = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim() : null);
/** The newest live quote of each factory as a column for the review. */
export function quoteCols(sheets: SheetRow[], lines: Map<string, { group: string; amount: number | null }[]>) {
  const seen = new Set<string>();
  return sheets.filter((s) => s.kind === 'factory_quote' && s.status !== 'superseded' && s.status !== 'draft').filter((s) => { const k = s.party_id || s.id; if (seen.has(k)) return false; seen.add(k); return true; })
    .map((s) => ({ id: s.id, party: s.party?.name || ttext(s.totals?.supplier) || '?', version: s.version, currency: s.currency, price: tnum(s.totals?.price), quantity: s.quantity, moq: ttext(s.totals?.moq), lead_time: ttext(s.totals?.lead_time), valid_until: ttext(s.totals?.valid_until), lines: lines.get(s.id) || [], record_id: s.record_id, party_id: s.party_id, asked: null as number | null, asked_currency: null as string | null }));
}
export const quoteTotals = (s: SheetRow) => ({ price: tnum(s.totals?.price), cost: tnum(s.totals?.cost), margin_pct: tnum(s.totals?.margin_pct), valid_until: ttext(s.totals?.valid_until), lead_time: ttext(s.totals?.lead_time), payment: ttext(s.totals?.payment) });

/** The target we gave each factory when we last asked it to quote, by party (newest request wins). */
export type Asked = { party_id: string; target: number; currency: string; created_at: string; reply_by: string | null };
export async function askedTargets(sb: Client, tenantId: string, styleId: string): Promise<Map<string, Asked>> {
  const { data } = await sb.from('cost_requests').select('party_id, target, currency, created_at, reply_by').eq('tenant_id', tenantId).eq('style_id', styleId).not('party_id', 'is', null).order('created_at', { ascending: false });
  const out = new Map<string, Asked>();
  for (const r of (data || []) as Asked[]) if (!out.has(r.party_id)) out.set(r.party_id, { ...r, target: Number(r.target) });
  return out;
}

/** The figures one customer has of its own (only what differs from the company's), and when they were set. */
export async function customerRules(sb: Client, tenantId: string, customerId: string): Promise<{ own: Record<string, unknown>; updated_at: string | null; updated_by_name: string | null }> {
  const { data } = await sb.from('cost_rules').select('rules, updated_at, updated_by_name').eq('tenant_id', tenantId).eq('customer_id', customerId).maybeSingle();
  return { own: (data?.rules as Record<string, unknown>) || {}, updated_at: (data?.updated_at as string) || null, updated_by_name: (data?.updated_by_name as string) || null };
}

/** What a counter to one factory rests on (Stage D): its price, its own labour line, the target we gave it, its own
 *  earlier price for the style and the CM accepted from its quotes. Nothing of ours and nothing of another factory. */
export function counterBasis(s: SheetRow, sheets: SheetRow[], lines: Map<string, { group: string; amount: number | null }[]>, asked: Asked | null | undefined, cm: { cm: number; currency: string; samples: number } | null | undefined) {
  const lab = (lines.get(s.id) || []).filter((l) => l.group === 'labour' && l.amount != null);
  const earlier = sheets.filter((x) => x.kind === 'factory_quote' && x.party_id && x.party_id === s.party_id && x.status !== 'draft' && x.version < s.version && x.currency === s.currency).map((x) => tnum(x.totals?.price)).find((p) => p != null) ?? null;
  return { currency: s.currency, price: tnum(s.totals?.price), labour: lab.length ? Math.round(lab.reduce((a, l) => a + (l.amount || 0), 0) * 10000) / 10000 : null, asked: asked?.target ?? null, asked_currency: asked?.currency ?? null, earlier, cm: cm || null };
}
