// When a PO comes in (from a document or a spreadsheet), the company agent drafts its critical path: dates the PO
// states, the ETD gaps, and the factory's closures (its own stated ones, else the holiday calendar). The milestones
// are written with the reason on each moved or flagged row, orders.meta.path says the path is provisional, a ledger
// row lists the notes, and the order agent is asked for its first brief. A merchandiser then reviews the plan dates
// on the order page and confirms the path (confirmPath in orders/actions.ts). Nothing here sends anything.
import type { SupabaseClient } from '@supabase/supabase-js';
type Client = SupabaseClient<any, 'merch', any>; // eslint-disable-line @typescript-eslint/no-explicit-any
import { MILESTONES, OWNERS, type MilestoneKey } from './core/path';
import { provisionalPath, milestoneNote, type PathMeta } from './core/provisional-path';
import { cleanClosure, type Closure } from './core/holidays';
import { queueBrief } from './agents/order-agent';
import { supabaseAdmin } from './supabase/server';

// The company agent's name (Mira unless the company renamed it).
const names = new Map<string, { name: string; at: number }>();
export async function agentNameOf(tenantId: string): Promise<string> {
  const hit = names.get(tenantId);
  if (hit && Date.now() - hit.at < 60_000) return hit.name;
  const name = await lookup(tenantId);
  names.set(tenantId, { name, at: Date.now() });
  return name;
}
async function lookup(tenantId: string): Promise<string> {
  const { data } = await supabaseAdmin().from('agents').select('name, track').eq('tenant_id', tenantId).eq('scope_kind', 'tenant').eq('enabled', true).order('created_at');
  return (data || []).find((a) => a.track === 'production')?.name || data?.[0]?.name || 'Mira';
}

// A factory's own closures, as read from its profile (parties.meta.closures).
export const closuresOf = (meta: unknown): Closure[] => (((meta as { closures?: unknown[] } | null)?.closures || []) as Closure[]).map(cleanClosure).filter((c): c is Closure => !!c);

export async function draftPath(sb: Client, o: { tenantId: string; orderId: string; po: string; etd: string; factoryId?: string | null; stated?: Partial<Record<MilestoneKey, string | null>>; source: string }) {
  const { data: f } = o.factoryId ? await sb.from('parties').select('name, country, meta').eq('id', o.factoryId).eq('tenant_id', o.tenantId).maybeSingle() : { data: null };
  const p = provisionalPath({ etd: o.etd, country: f?.country, stated: o.stated, closures: closuresOf(f?.meta) });
  const agent = await agentNameOf(o.tenantId);
  await sb.from('milestones').insert(MILESTONES.map((k) => ({ tenant_id: o.tenantId, order_id: o.orderId, key: k, owner_kind: OWNERS[k], plan_date: p.plan[k], note: milestoneNote(p, k) })));
  const { data: cur } = await sb.from('orders').select('meta').eq('id', o.orderId).maybeSingle();
  const path: PathMeta = { status: 'provisional', by: agent, at: new Date().toISOString(), notes: p.notes, closures: p.closures, stated: p.stated };
  await sb.from('orders').update({ meta: { ...((cur?.meta as Record<string, unknown>) || {}), path } }).eq('id', o.orderId);
  const risks = p.notes.filter((n) => n.kind !== 'stated');
  await sb.rpc('ledger_append', { p_tenant: o.tenantId, p_channel: 'Agent', p_actor: agent, p_actor_user: null, p_counterparty: f?.name || null, p_stream: 'Production status', p_order: o.orderId, p_what: `Provisional critical path for PO ${o.po} from ${o.source}: ETD ${o.etd}${p.stated.length ? `, ${p.stated.length} dates as the PO states` : ''}${risks.length ? `. ${risks.map((n) => n.text).join('. ')}` : ''}. Awaiting a merchandiser's review`.slice(0, 1500), p_gate: 'AUTO · draft', p_gated: false, p_ref: { path: 'provisional', closures: p.closures.length } });
  await queueBrief(supabaseAdmin(), o.tenantId, o.orderId, 'new PO');
  return p;
}
