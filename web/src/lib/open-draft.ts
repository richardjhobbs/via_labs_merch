// One open reply per conversation (founder, 10 Dec 2026): until a reply of the agent's to a party about one style
// or PO is sent, every new development updates that same draft. A draft a person started (a pack, a sample
// review, questions sent from the record page) carries no agent and is never rewritten, and neither is a draft whose
// text a person has saved (22 Dec 2026).
import { agentActor } from '@/lib/agents/naming';
import type { SupabaseClient } from '@supabase/supabase-js';

type Client = SupabaseClient<any, 'merch', any>; // eslint-disable-line @typescript-eslint/no-explicit-any
export type OpenDraft = { id: string; seq: number; title: string; body: string; body_en: string | null; created_at: string };

export async function openAgentDrafts(sb: Client, tenantId: string, partyId: string, orderId: string | null, styleId: string | null): Promise<OpenDraft[]> {
  let q = sb.from('drafts').select('id, seq, title, body, body_en, created_at').eq('tenant_id', tenantId).eq('party_id', partyId).in('status', ['queued', 'escalated']).not('agent_id', 'is', null).not('edited', 'is', true);
  q = orderId ? q.eq('order_id', orderId) : styleId ? q.eq('style_id', styleId).is('order_id', null) : q.is('order_id', null).is('style_id', null);
  const { data } = await q.order('created_at', { ascending: false });
  return (data || []) as OpenDraft[];
}

// Two messages answered at the same moment can still leave two open replies: keep the newest, withdraw the rest.
export async function keepOneOpen(sb: Client, tenantId: string, partyId: string, orderId: string | null, styleId: string | null) {
  const open = await openAgentDrafts(sb, tenantId, partyId, orderId, styleId);
  if (open.length < 2) return;
  const [keep, ...rest] = open;
  await sb.from('drafts').delete().eq('tenant_id', tenantId).in('id', rest.map((d) => d.id));
  await sb.rpc('ledger_append', { p_tenant: tenantId, p_channel: 'Draft', p_actor: await agentActor(sb, tenantId), p_actor_user: null, p_counterparty: null, p_stream: null, p_order: orderId, p_what: `${rest.map((d) => `Q-${d.seq}`).join(', ')} withdrawn: replaced by Q-${keep.seq}, one open reply per conversation`, p_gate: 'AUTO', p_gated: false, p_ref: { draft_id: keep.id, withdrawn: rest.map((d) => d.id) }, p_track: orderId ? 'production' : styleId ? 'development' : 'production', p_style: styleId });
}

// An approved message to the party on the same PO or style and subject that has not gone out yet (no mailbox or
// address, or a send still pending): the agent writes no second one on its own (founder, 15 Dec 2026: Q-139 approved,
// unsent, and Q-196 drafted after it asking the same thing).
export async function approvedUnsent(sb: Client, tenantId: string, partyId: string, orderId: string | null, styleId: string | null, stream: string): Promise<{ seq: number; title: string } | null> {
  let q = sb.from('drafts').select('id, seq, title').eq('tenant_id', tenantId).eq('party_id', partyId).eq('stream', stream).eq('status', 'approved').gte('decided_at', new Date(Date.now() - 30 * 864e5).toISOString());
  q = orderId ? q.eq('order_id', orderId) : styleId ? q.eq('style_id', styleId).is('order_id', null) : q.is('order_id', null).is('style_id', null);
  const { data } = await q.order('decided_at', { ascending: false }).limit(5);
  if (!data?.length) return null;
  // one whose send failed for good is not on its way: it must not hold back the next message for 30 days
  const { data: dead } = await sb.from('messages').select('raw').eq('tenant_id', tenantId).eq('direction', 'out').eq('raw->>send', 'failed').in('raw->>draft_id', data.map((d) => d.id as string));
  const failed = new Set((dead || []).map((m) => (m.raw as { draft_id?: string } | null)?.draft_id));
  const held = data.find((d) => !failed.has(d.id as string));
  return held ? { seq: held.seq as number, title: held.title as string } : null;
}
