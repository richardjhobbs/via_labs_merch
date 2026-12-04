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
import { pickFactory, type FactoryCandidate } from './core/factory-pick';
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
  // a PO with no factory (the company is the vendor and places the work itself): the agent proposes one
  if (!o.factoryId) await proposeFactory(sb, { tenantId: o.tenantId, orderId: o.orderId, po: o.po, etd: o.etd, agent });
  await queueBrief(supabaseAdmin(), o.tenantId, o.orderId, 'new PO');
  return p;
}

// orders.meta.factory_proposal: the agent's pick for a PO with no factory, until a person places the order
export type FactoryProposal = { party_id: string | null; name: string | null; reasons: string[]; considered: number; by: string; at: string; placed?: { party_id: string; name: string; by: string; at: string } };

export async function proposeFactory(sb: Client, o: { tenantId: string; orderId: string; po: string; etd: string; agent?: string }) {
  const agent = o.agent || await agentNameOf(o.tenantId);
  const [{ data: ord }, { data: fs }] = await Promise.all([
    sb.from('orders').select('description, category, meta').eq('id', o.orderId).eq('tenant_id', o.tenantId).maybeSingle(),
    sb.from('parties').select('id, name, country, tier, meta').eq('tenant_id', o.tenantId).eq('kind', 'factory').is('archived_at', null),
  ]);
  if (!ord) return null;
  const list = (fs || []).filter((f) => f.tier == null || f.tier === 1);
  const { data: open } = list.length ? await sb.from('orders').select('factory_id').eq('tenant_id', o.tenantId).eq('status', 'open').in('factory_id', list.map((f) => f.id)) : { data: [] };
  const cands: FactoryCandidate[] = list.map((f) => ({ id: f.id, name: f.name, country: f.country, products: ((f.meta as { products?: string } | null)?.products || null), closures: closuresOf(f.meta), openOrders: (open || []).filter((x) => x.factory_id === f.id).length }));
  const r = pickFactory({ description: ord.description, category: ord.category, etd: o.etd }, cands);
  const proposal: FactoryProposal = { party_id: r.pick?.id || null, name: r.pick?.name || null, reasons: r.reasons, considered: r.considered, by: agent, at: new Date().toISOString() };
  await sb.from('orders').update({ meta: { ...((ord.meta as Record<string, unknown>) || {}), factory_proposal: proposal } }).eq('id', o.orderId).eq('tenant_id', o.tenantId);
  await sb.rpc('ledger_append', { p_tenant: o.tenantId, p_channel: 'Agent', p_actor: agent, p_actor_user: null, p_counterparty: r.pick?.name || null, p_stream: 'Production status', p_order: o.orderId, p_what: (r.pick ? `Proposed ${r.pick.name} as the factory for PO ${o.po}: ${r.reasons.join(' ')} Awaiting a merchandiser` : `No factory proposed for PO ${o.po}: ${r.reasons.join(' ')}`).slice(0, 1500), p_gate: 'AUTO · draft', p_gated: false, p_ref: { factory_proposal: r.pick?.id || null } });
  return proposal;
}

// Once a person places a PO with a factory, a path that is still provisional is redrawn with that factory's country
// and closures (dates the PO states stay as they are). A confirmed path is left alone.
export async function redraftPath(sb: Client, o: { tenantId: string; orderId: string; factoryId: string }) {
  const [{ data: ord }, { data: ms }, { data: f }] = await Promise.all([
    sb.from('orders').select('meta').eq('id', o.orderId).eq('tenant_id', o.tenantId).maybeSingle(),
    sb.from('milestones').select('key, plan_date').eq('order_id', o.orderId).eq('tenant_id', o.tenantId),
    sb.from('parties').select('country, meta').eq('id', o.factoryId).eq('tenant_id', o.tenantId).maybeSingle(),
  ]);
  const meta = (ord?.meta as Record<string, unknown> & { path?: PathMeta }) || {};
  const etd = (ms || []).find((m) => m.key === 'etd')?.plan_date as string | undefined;
  if (meta.path?.status !== 'provisional' || !etd) return null;
  const stated = Object.fromEntries((ms || []).filter((m) => meta.path!.stated.includes(m.key as MilestoneKey)).map((m) => [m.key, m.plan_date])) as Partial<Record<MilestoneKey, string>>;
  const p = provisionalPath({ etd, country: f?.country, stated, closures: closuresOf(f?.meta) });
  await Promise.all(MILESTONES.map((k) => sb.from('milestones').update({ plan_date: p.plan[k], note: milestoneNote(p, k) }).eq('order_id', o.orderId).eq('tenant_id', o.tenantId).eq('key', k)));
  await sb.from('orders').update({ meta: { ...meta, path: { ...meta.path, at: new Date().toISOString(), notes: p.notes, closures: p.closures, stated: p.stated } } }).eq('id', o.orderId).eq('tenant_id', o.tenantId);
  return p;
}
