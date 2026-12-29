'use server';
// Files Google's MCP connection named but did not hand over (lib/connectors/google-mcp.ts): a person saves them
// from Gmail and adds them to the message here. They are stored as that message's attachments, exactly as a
// connector would have stored them, so the inbound pipeline files, reads and answers them as usual. A message
// that was waiting for its files is then read; one already read shows the files for filing on a style by hand.
import { createHash } from 'node:crypto';
import { revalidatePath } from 'next/cache';
import { requireTenant } from '@/lib/tenant';
import { supabaseAdmin, supabaseServer } from '@/lib/supabase/server';
import { ATTACHMENTS_BUCKET, MAX_ATTACHMENT_BYTES, readableAttachment } from '@/lib/connectors/attachments';
import { releaseHeld } from '@/lib/connectors/google-mcp';

const CAN_WRITE = ['owner', 'manager', 'merchandiser', 'qc', 'compliance', 'logistics'];
type Raw = { files_held?: boolean; files_wait?: string; channel?: string };

// the message as this person may see it (their own client, so RLS and their customer scope decide)
async function mine(slug: string, messageId: string) {
  const me = await requireTenant(slug);
  if (!CAN_WRITE.includes(me.membership.role) || me.membership.id === 'admin' || !/^[0-9a-f-]{36}$/i.test(messageId)) return null;
  const sb = await supabaseServer();
  const { data: m } = await sb.from('messages').select('id, thread_id, raw, processed_at, stream, order_id').eq('tenant_id', me.tenant.id).eq('id', messageId).eq('direction', 'in').maybeSingle();
  if (!m || (m.raw as Raw | null)?.files_held !== false) return null;
  return { me, m, who: me.membership.display_name || me.user.email || 'member' };
}

export type FileLink = { ok: true; url: string; path: string } | { ok: false; error: 'notAllowed' | 'fileBad' };
export async function prepareMessageFile(slug: string, messageId: string, filename: string, size: number): Promise<FileLink> {
  const c = await mine(slug, messageId);
  if (!c) return { ok: false, error: 'notAllowed' };
  if (!readableAttachment(filename, size)) return { ok: false, error: 'fileBad' };
  const ext = (filename.split('.').pop() || 'bin').toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 8);
  const path = `${c.me.tenant.id}/${messageId}/up-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}.${ext}`;
  const { data, error } = await supabaseAdmin().storage.from(ATTACHMENTS_BUCKET).createSignedUploadUrl(path);
  if (error || !data) return { ok: false, error: 'notAllowed' };
  return { ok: true, url: data.signedUrl, path };
}

export async function addMessageFile(slug: string, messageId: string, path: string, filename: string, mime: string): Promise<{ ok: boolean }> {
  const c = await mine(slug, messageId);
  if (!c || !path.startsWith(`${c.me.tenant.id}/${messageId}/up-`)) return { ok: false };
  const admin = supabaseAdmin();
  const { data: blob } = await admin.storage.from(ATTACHMENTS_BUCKET).download(path);
  const buf = blob ? Buffer.from(await blob.arrayBuffer()) : null;
  if (!buf || !readableAttachment(filename, buf.length) || buf.length > MAX_ATTACHMENT_BYTES) { await admin.storage.from(ATTACHMENTS_BUCKET).remove([path]); return { ok: false }; }
  const name = filename.slice(0, 200);
  const { error } = await admin.from('attachments').insert({ tenant_id: c.me.tenant.id, message_id: messageId, storage_path: path, filename: name, mime: mime || null, bytes: buf.length, sha256: createHash('sha256').update(buf).digest('hex'), source: 'email_gmail' });
  if (error) return { ok: false };
  await admin.rpc('ledger_append', { p_tenant: c.me.tenant.id, p_channel: 'Email', p_actor: c.who, p_actor_user: c.me.user.id, p_counterparty: null, p_stream: c.m.stream || 'Setup', p_order: c.m.order_id || null, p_what: `File added to a received message by hand (Google did not pass it on): ${name}`, p_gate: 'PERSON', p_gated: true, p_ref: { message_id: messageId } });
  return { ok: true };
}

// The files are in, or the person goes on without them: a waiting message is read now.
export async function readHeldMessage(slug: string, messageId: string, withFiles: boolean): Promise<{ ok: boolean; wasWaiting: boolean }> {
  const c = await mine(slug, messageId);
  if (!c) return { ok: false, wasWaiting: false };
  const admin = supabaseAdmin();
  const wasWaiting = await releaseHeld(admin, c.me.tenant.id, messageId);
  if (wasWaiting && !withFiles) await admin.rpc('ledger_append', { p_tenant: c.me.tenant.id, p_channel: 'Email', p_actor: c.who, p_actor_user: c.me.user.id, p_counterparty: null, p_stream: c.m.stream || 'Setup', p_order: c.m.order_id || null, p_what: 'A received message is read without its files, which Google did not pass on', p_gate: 'PERSON', p_gated: true, p_ref: { message_id: messageId } });
  revalidatePath(`/app/${slug}/threads/${c.m.thread_id}`);
  return { ok: true, wasWaiting };
}
