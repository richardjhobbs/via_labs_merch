// Agent names, database side (rules in soul.ts). A company's named agent must differ from every other company's
// and from the names inside its own company. The answer never says who holds a name.
import type { SupabaseClient } from '@supabase/supabase-js';
import { sameName } from './soul';

type Client = SupabaseClient<any, 'merch', any>; // eslint-disable-line @typescript-eslint/no-explicit-any

// Is this name free for the company's own agent? `agentId` is the agent being renamed (null for a new company).
export async function agentNameFree(sb: Client, tenantId: string | null, agentId: string | null, name: string) {
  // company agents of every company: the name is the same across companies only by this one read, which returns names and nothing else
  const { data } = await sb.from('agents').select('id, tenant_id, name, layer').neq('layer', 'order').ilike('name', name.replace(/[%_\\]/g, '\\$&'));
  return !(data || []).some((a) => a.id !== agentId && sameName(a.name as string, name) && (a.layer === 'manager' || a.tenant_id === tenantId));
}

// A desk's name must not be the company agent's name, nor another desk's.
export async function deskNameFree(sb: Client, tenantId: string, deskId: string | null, name: string) {
  const { data } = await sb.from('agents').select('id, name').eq('tenant_id', tenantId).neq('layer', 'order');
  return !(data || []).some((a) => a.id !== deskId && sameName(a.name as string, name));
}

// The desk a person runs, if any: who they are in the structure when they talk to the company's agent.
export async function deskOfPerson(sb: Client, tenantId: string, userId: string | null | undefined) {
  if (!userId) return null;
  const { data: m } = await sb.from('memberships').select('id').eq('tenant_id', tenantId).eq('user_id', userId).maybeSingle();
  if (!m) return null;
  const { data: d } = await sb.from('agents').select('id, name').eq('tenant_id', tenantId).eq('layer', 'desk').eq('status', 'active').eq('person_id', m.id).order('created_at').limit(1).maybeSingle();
  return (d as { id: string; name: string } | null) || null;
}

// The company's own agent as a ledger actor: its name, never "VIA", which a person reads as VIA Labs staff.
export async function agentActor(sb: Client, tenantId: string): Promise<string> {
  const { data } = await sb.from('agents').select('name').eq('tenant_id', tenantId).eq('scope_kind', 'tenant').order('track', { ascending: true }).limit(1).maybeSingle();
  return (data?.name as string | undefined) || 'Agent';
}
