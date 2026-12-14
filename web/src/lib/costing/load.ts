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
};
const SHEET = 'id, style_id, kind, version, label, status, currency, incoterm, quantity, sam, rules, totals, source, note, created_by_name, confirmed_at, confirmed_by_name, created_at';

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
