// Approval of an export document (founder, 14 Dec 2026): a merchandiser prepares, an owner, a manager or a person
// named as approver (the accountant) approves, and only then does anything leave. One decision, wherever it is
// taken: on the document's page, in the approval queue or in the chat, since the message that carries the
// document is an ordinary gated draft and `decideDraft` calls in here. An approved document is fixed.
import { supabaseAdmin } from '../supabase/server';
import type { SupabaseClient } from '@supabase/supabase-js';
import { DOC_STREAM } from './types';
import { blocked } from './check';
import { checksFor, getDoc } from './load';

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
  if (status === 'rejected' && !note) return { ok: false, error: 'Say why it is sent back, so the person who prepared it can put it right.' };
  const admin = supabaseAdmin(), now = new Date().toISOString();
  // the PO or the costing may have changed since it was sent for approval: checked again at the decision
  let fresh: unknown = undefined;
  if (status === 'approved') {
    const full = await getDoc(admin, tenant.id, d.id);
    if (!full) return { ok: false, error: 'document not found' };
    const checks = await checksFor(admin, full, admin);
    if (blocked(checks)) { await admin.from('trade_docs').update({ checks }).eq('tenant_id', tenant.id).eq('id', d.id).eq('status', 'submitted'); return { ok: false, error: 'The cross-check now stops this document (something on file changed since it was sent for approval). Send it back to be put right.' }; }
    fresh = checks;
  }
  const patch = status === 'approved' ? { status: 'approved', approved_by: user.id, approved_at: now, decision_note: note || null, ...(fresh ? { checks: fresh } : {}) } : { status: 'draft', decision_note: note || null, draft_id: null, submitted_by: null, submitted_at: null };
  // one decision only: whoever changes the row from submitted has decided, a second click finds nothing to change
  const { data: won, error } = await admin.from('trade_docs').update(patch).eq('tenant_id', tenant.id).eq('id', d.id).eq('status', 'submitted').select('id');
  if (error) return { ok: false, error: error.message };
  if (!won?.length) return { ok: false, error: 'this document has already been decided' };
  if (status === 'rejected') await clearSent(admin, tenant.id, d.id);
  const hh = new Date().toLocaleTimeString('en-GB', { timeZone: tenant.tz, hour: '2-digit', minute: '2-digit' });
  await admin.rpc('ledger_append', { p_tenant: tenant.id, p_channel: 'Console', p_actor: who, p_actor_user: user.id, p_counterparty: partyName, p_stream: DOC_STREAM, p_order: d.order_id, p_what: `${status === 'approved' ? 'Approved' : 'Sent back'} document ${docName(d)}${note ? ` (${note})` : ''}`, p_gate: `${status === 'approved' ? 'APPROVED' : 'SENT BACK'} ${hh} · ${who}`, p_gated: true, p_ref: { trade_doc: d.id }, p_track: 'production', p_style: d.style_id });
  return { ok: true };
}

// A document sent back takes its message's generated files with it (the next round makes new ones) and frees its
// uploaded papers, so they can be changed and travel again.
async function clearSent(admin: Client, tenantId: string, docId: string) {
  const prefix = `${tenantId}/docs/${docId}/`;
  const { data: rows } = await admin.from('draft_attachments').select('id, storage_path').eq('tenant_id', tenantId).like('storage_path', `${prefix}%`);
  const made = ((rows || []) as { id: string; storage_path: string }[]).filter((r) => !r.storage_path.startsWith(`${prefix}papers/`));
  if (made.length) { await admin.from('draft_attachments').delete().in('id', made.map((r) => r.id)); await admin.storage.from('merch-development').remove(made.map((r) => r.storage_path)); }
  await admin.from('trade_doc_files').update({ draft_id: null }).eq('tenant_id', tenantId).eq('doc_id', docId);
}

// Voiding a document stops what has not left yet: its own message if it is still waiting to go, and any message
// of papers still waiting for approval. Returns the queue numbers it stopped.
export async function stopUnsent(tenantId: string, docId: string, draftId: string | null, note: string): Promise<number[]> {
  const admin = supabaseAdmin();
  const { data: papers } = await admin.from('trade_doc_files').select('draft_id').eq('tenant_id', tenantId).eq('doc_id', docId).not('draft_id', 'is', null);
  const ids = [...new Set([draftId, ...((papers || []) as { draft_id: string | null }[]).map((p) => p.draft_id)].filter((x): x is string => !!x))];
  if (!ids.length) return [];
  const { data: stopped } = await admin.from('drafts').update({ status: 'rejected', decided_at: new Date().toISOString(), decision_note: `Document voided: ${note}`.slice(0, 300) }).eq('tenant_id', tenantId).in('id', ids).in('status', ['queued', 'escalated']).select('seq');
  // an approved message still waiting to go (its mailbox needed signing in again) does not go either
  const { data: waiting } = await admin.from('messages').select('id, raw').eq('tenant_id', tenantId).eq('direction', 'out').is('sent_at', null).eq('raw->>send', 'pending').in('raw->>draft_id', ids);
  for (const m of (waiting || []) as { id: string; raw: Record<string, unknown> }[]) await admin.from('messages').update({ raw: { ...m.raw, send: 'failed', send_error: 'the document was voided before this was sent' } }).eq('id', m.id);
  return ((stopped || []) as { seq: number }[]).map((x) => x.seq);
}
