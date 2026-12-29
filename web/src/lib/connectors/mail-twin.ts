// One message can reach VIA Merch twice: read from the mailbox through the provider's API, and forwarded by the
// mailbox's own rule to the member's forwarding address (docs/google-workspace.md). The two copies are told
// apart here, in plain code, so the message is stored once: the copy that arrives second gives the first what
// it lacks (the files, or the provider's ids for threading a reply) and is not stored.
import type { SupabaseClient } from '@supabase/supabase-js';

type Client = SupabaseClient<any, 'merch', any>; // eslint-disable-line @typescript-eslint/no-explicit-any

export type Mail = { subject: string | null; mid: string | null; text: string };
const idOf = (v: string | null | undefined) => String(v || '').replace(/[<>\s]/g, '').toLowerCase();
const subjOf = (v: string | null | undefined) => String(v || '').replace(/^\s*((re|fwd?|fw|aw|wg|tr|回复|转发)\s*[:：]\s*)+/i, '').replace(/\s+/g, ' ').trim().toLowerCase();
const headOf = (v: string) => v.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '').slice(0, 120);

// Same message: the same Message-ID when both copies carry one, else the same subject and the same opening text.
export function sameMail(a: Mail, b: Mail) {
  if (idOf(a.mid) && idOf(b.mid)) return idOf(a.mid) === idOf(b.mid);
  const ha = headOf(a.text), hb = headOf(b.text);
  return subjOf(a.subject) === subjOf(b.subject) && ha.length >= 12 && ha === hb;
}

type Row = { id: string; text: string | null; processed_at: string | null; raw: { subject?: string | null; forward?: { auto?: boolean }; gmail?: { message_id?: string | null }; m365?: { message_id?: string | null }; files_held?: boolean; files_wait?: string } | null };
// want 'forwarded': the copy the mailbox's rule sent; 'read': the copy read through the provider's API
export async function findTwin(sb: Client, tenantId: string, from: string, m: Mail, want: 'forwarded' | 'read') {
  const { data } = await sb.from('messages').select('id, text, raw, processed_at').eq('tenant_id', tenantId).eq('direction', 'in').eq('from_addr', from).gt('created_at', new Date(Date.now() - 36 * 3_600_000).toISOString()).order('created_at', { ascending: false }).limit(25);
  for (const r of (data || []) as Row[]) {
    const auto = !!r.raw?.forward?.auto, read = !r.raw?.forward && !!(r.raw?.gmail || r.raw?.m365);
    if (want === 'forwarded' ? !auto : !read) continue;
    if (sameMail(m, { subject: r.raw?.subject || null, mid: r.raw?.gmail?.message_id || r.raw?.m365?.message_id || null, text: r.text || '' })) return r;
  }
  return null;
}

// The API copy arrived after the forwarded one: the stored message takes the provider's ids (so a reply threads
// in the mailbox) and nothing else. Returns true when a forwarded copy was there, and the caller stores nothing.
export async function adoptRead(sb: Client, tenantId: string, from: string, m: Mail, key: 'gmail' | 'm365', ids: Record<string, unknown>) {
  const t = await findTwin(sb, tenantId, from, m, 'forwarded');
  if (!t) return false;
  const raw = (t.raw || {}) as Record<string, unknown>;
  await sb.from('messages').update({ raw: { ...raw, [key]: { ...(raw[key] as Record<string, unknown> | undefined), ...Object.fromEntries(Object.entries(ids).filter(([, v]) => v != null && v !== '')) } } }).eq('id', t.id);
  return true;
}
