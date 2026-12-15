// Approval of an export document (founder, 14 Dec 2026): a merchandiser prepares, an owner, a manager or a person
// named as approver (the accountant) approves, and only then does anything leave. One decision, wherever it is
// taken: on the document's page, in the approval queue or in the chat, since the message that carries the
// document is an ordinary gated draft and `decideDraft` calls in here. An approved document is fixed.
import { supabaseAdmin } from '../supabase/server';
import type { SupabaseClient } from '@supabase/supabase-js';
import { DOC_STREAM } from './types';

type Client = SupabaseClient<any, 'merch', any>; // eslint-disable-line @typescript-eslint/no-explicit-any
export type DocRef = { id: string; seq: number; number: string | null; status: string; order_id: string | null; style_id: string | null; party_id: string | null };

export async function docOfDraft(sb: Client, tenantId: string, draftId: string): Promise<DocRef | null> {
  const { data } = await sb.from('trade_docs').select('id, seq, number, status, order_id, style_id, party_id').eq('tenant_id', tenantId).eq('draft_id', draftId).maybeSingle();
  return (data as DocRef | null) || null;
}

export const docName = (d: { seq: number; number: string | null }) => (d.number ? `${d.number} (D-${d.seq})` : `D-${d.seq}`);

// Record the decision on the document. Service role: members cannot write merch.trade_docs.
export async function docDecided(tenant: { id: string; tz: string }, user: { id: string }, who: string, d: DocRef, status: 'approved' | 'rejected', note: string, partyName: string | null): Promise<{ ok: boolean; error?: string }> {
  if (d.status !== 'submitted') return { ok: false, error: `this document is ${d.status}, not waiting for approval` };
  const admin = supabaseAdmin(), now = new Date().toISOString();
  const patch = status === 'approved' ? { status: 'approved', approved_by: user.id, approved_at: now, decision_note: note || null } : { status: 'draft', decision_note: note || null, draft_id: null, submitted_by: null, submitted_at: null };
  const { error } = await admin.from('trade_docs').update(patch).eq('tenant_id', tenant.id).eq('id', d.id).eq('status', 'submitted');
  if (error) return { ok: false, error: error.message };
  const hh = new Date().toLocaleTimeString('en-GB', { timeZone: tenant.tz, hour: '2-digit', minute: '2-digit' });
  await admin.rpc('ledger_append', { p_tenant: tenant.id, p_channel: 'Console', p_actor: who, p_actor_user: user.id, p_counterparty: partyName, p_stream: DOC_STREAM, p_order: d.order_id, p_what: `${status === 'approved' ? 'Approved' : 'Sent back'} document ${docName(d)}${note ? ` (${note})` : ''}`, p_gate: `${status === 'approved' ? 'APPROVED' : 'SENT BACK'} ${hh} · ${who}`, p_gated: true, p_ref: { trade_doc: d.id }, p_track: 'production', p_style: d.style_id });
  return { ok: true };
}
