// Approved replies waiting on a connected mailbox go out here, oldest first, from the mailbox the
// original came in on. Shared by Gmail and Microsoft 365.
import type { SupabaseClient } from '@supabase/supabase-js';
import { ReauthError, markReauth, CHANNEL_COLS, type Channel, type Reply } from './mail';
import { sendReply as gmailReply } from './google';
import { sendReply as outlookReply } from './microsoft';
import { sendWhatsApp } from './whatsapp';
import { sendZalo } from './zalo';
import { capFor, mb, MAX_FILES, type OutFile } from './mime';
import { ApprovalNeeded, type Choice } from './google-mcp-wire';
import { brandedHtml, sendMail } from '@/lib/mail';

type Client = SupabaseClient<any, 'merch', any>; // eslint-disable-line @typescript-eslint/no-explicit-any

// The files a person put on the draft, read through the record at send time (the row holds no path of its own),
// so a file removed from the style since the draft was written stops the send instead of going out stale.
export async function draftFiles(sb: Client, tenantId: string, draftId: string): Promise<OutFile[]> {
  const { data: rows } = await sb.from('draft_attachments').select('filename, storage_path, mime, records(storage_path, mime, kind, tenant_id)').eq('tenant_id', tenantId).eq('draft_id', draftId).order('created_at').limit(MAX_FILES);
  const out: OutFile[] = [];
  for (const a of rows || []) {
    const r = a.records as unknown as { storage_path: string | null; mime: string | null; kind: string; tenant_id: string } | null;
    // a file of the style is read through its record; the pack's own PDF sits under the company's folder
    const own = !r && a.storage_path && String(a.storage_path).startsWith(`${tenantId}/`) ? String(a.storage_path) : null;
    if (!own && (!r?.storage_path || r.tenant_id !== tenantId || r.kind === 'costing')) throw new Error(`the file ${a.filename} is no longer on the style`);
    const { data: blob, error } = await sb.storage.from('merch-development').download(own || (r!.storage_path as string));
    if (error || !blob) throw new Error(`the file ${a.filename} could not be read`);
    out.push({ filename: a.filename, mime: (own ? a.mime : r!.mime) || 'application/octet-stream', data: Buffer.from(await blob.arrayBuffer()) });
  }
  return out;
}

// Google's question on a send through its MCP server, kept on the message until the mailbox owner answers it
// in the approval queue (queue/actions.ts answerGoogle). `state` is Google's and goes back unchanged.
export type GoogleAsk = { state: string; question: string; preview: string; choices: Choice[]; asked_at: string; answer?: string };

async function tellConfirm(sb: Client, ch: Channel, to: string) {
  try {
    const [{ data: t }, owner] = await Promise.all([sb.from('tenants').select('name, slug').eq('id', ch.tenant_id).maybeSingle(), ch.owner_user_id ? sb.auth.admin.getUserById(ch.owner_user_id) : Promise.resolve(null)]);
    const mail = owner?.data?.user?.email;
    if (!mail || !t) return;
    const url = `${(process.env.NEXT_PUBLIC_APP_URL || 'https://merch.getvia.xyz').replace(/\/$/, '')}/app/${t.slug}/queue`;
    const lines = [`An approved message to ${to} is waiting to go out from ${ch.account || 'your mailbox'} for ${t.name}.`, 'Google asks you, as the owner of the mailbox, to allow it before it is sent. Open the approval queue to answer; choosing an "always" option stops Google asking again.'];
    await sendMail({ to: mail, subject: 'VIA Merch: Google asks you to allow a message', text: `${lines.join('\n\n')}\n\n${url}`, html: brandedHtml({ title: 'Google asks you to allow a message', paragraphs: lines, cta: { label: 'Open the approval queue', url } }) });
  } catch (e) { console.error('[mail] confirm notice failed:', e instanceof Error ? e.message : e); }
}

export async function sendPending(sb: Client, deadline: number) {
  const out = { sent: 0, failed: 0 };
  const { data: rows } = await sb.from('messages').select('id, tenant_id, channel_id, thread_id, order_id, stream, text, sender_name, raw').eq('direction', 'out').is('sent_at', null).not('channel_id', 'is', null).eq('raw->>send', 'pending').is('raw->>google_wait', null).order('created_at').limit(25);   // google_wait: Google's question is with the mailbox owner
  let tried = 0;
  for (const m of rows || []) {
    if (Date.now() > deadline - 5000 || tried >= 5) break;
    const raw = (m.raw || {}) as { reply?: Reply; draft_id?: string; attempts?: number; google?: GoogleAsk; google_wait?: string };
    const { data: ch } = await sb.from('channels').select(CHANNEL_COLS).eq('id', m.channel_id).maybeSingle();
    const fail = async (why: string, final: boolean) => {
      const attempts = (raw.attempts || 0) + 1, give = final || attempts >= 3;
      await sb.from('messages').update({ raw: { ...raw, attempts, send: give ? 'failed' : 'pending', send_error: why.slice(0, 300) } }).eq('id', m.id);
      if (give) { out.failed++; await sb.rpc('ledger_append', { p_tenant: m.tenant_id, p_channel: 'Email', p_actor: ch?.account || 'Mailbox', p_actor_user: null, p_counterparty: raw.reply?.to || null, p_stream: m.stream, p_order: m.order_id, p_what: `Send failed: ${why.slice(0, 160)}`, p_gate: 'NOT SENT', p_gated: true, p_ref: { message_id: m.id, draft_id: raw.draft_id || null } }); }
    };
    if (!ch || !['email_gmail', 'email_m365', 'whatsapp', 'zalo'].includes(ch.kind)) { await fail('the channel is no longer connected', true); continue; }
    // a mailbox that needs signing in again keeps its approved messages: they go out when its owner reconnects,
    // and the owner has been told (markReauth). They are not counted as tries and do not hold the others up.
    if (ch.status !== 'connected') continue;
    tried++;
    if (!raw.reply?.to) { await fail('no address to reply to', true); continue; }
    let files: OutFile[] = [];
    if (raw.draft_id) {
      try { files = await draftFiles(sb, m.tenant_id, raw.draft_id); } catch (e) { await fail(e instanceof Error ? e.message : String(e), true); continue; }
      const size = files.reduce((n, f) => n + f.data.length, 0);
      if (files.length && !['email_gmail', 'email_m365'].includes(ch.kind)) { await fail('files go by email only; this conversation is on WhatsApp or Zalo', true); continue; }
      if (size > capFor(ch.kind)) { await fail(`the files are ${mb(size)}; this mailbox carries up to ${mb(capFor(ch.kind))} from VIA Merch`, true); continue; }
    }
    const withFiles = files.length ? ` with ${files.length} file${files.length === 1 ? '' : 's'} (${files.map((f) => f.filename).join(', ').slice(0, 200)})` : '';
    try {
      const s = ch.kind === 'email_m365' ? await outlookReply(sb, ch as Channel, raw.reply, m.text, files) : ch.kind === 'whatsapp' ? await sendWhatsApp(sb, ch as Channel, raw.reply, m.text) : ch.kind === 'zalo' ? await sendZalo(sb, ch as Channel, raw.reply, m.text) : await gmailReply(sb, ch as Channel, raw.reply, m.text, files, raw.google?.answer ? { state: raw.google.state, choice: raw.google.answer } : undefined);
      const at = new Date().toISOString();
      await sb.from('messages').update({ sent_at: at, external_id: s.id || null, from_addr: ch.account, to_addr: [raw.reply.to, ...(raw.reply.cc || [])], raw: { ...raw, google: undefined, google_wait: undefined, send: 'sent', sent: s } }).eq('id', m.id);
      if (raw.draft_id) await sb.from('drafts').update({ status: 'sent' }).eq('id', raw.draft_id);
      await sb.rpc('ledger_append', { p_tenant: m.tenant_id, p_channel: 'Email', p_actor: m.sender_name || ch.account, p_actor_user: null, p_counterparty: raw.reply.to, p_stream: m.stream, p_order: m.order_id, p_what: `Sent from ${ch.account} to ${raw.reply.to}: ${raw.reply.subject || '(no subject)'}${withFiles}`, p_gate: 'SENT', p_gated: true, p_ref: { message_id: m.id, draft_id: raw.draft_id || null, files: files.map((f) => f.filename) } });
      out.sent++;
    } catch (e) {
      if (e instanceof ReauthError) { await markReauth(sb, ch as Channel, e.message); continue; }
      // Google wants the mailbox owner to allow this send: the message waits, untried, with Google's question
      if (e instanceof ApprovalNeeded) {
        const ask: GoogleAsk = { state: e.state, question: e.question, preview: e.preview.slice(0, 2000), choices: e.choices, asked_at: new Date().toISOString() };
        await sb.from('messages').update({ raw: { ...raw, google: ask, google_wait: '1' } }).eq('id', m.id);
        if (!raw.google) {
          await tellConfirm(sb, ch as Channel, raw.reply.to);
          await sb.rpc('ledger_append', { p_tenant: m.tenant_id, p_channel: 'Email', p_actor: ch.account || 'Mailbox', p_actor_user: null, p_counterparty: raw.reply.to, p_stream: m.stream, p_order: m.order_id, p_what: `Waiting: Google asks the owner of ${ch.account} to allow the message to ${raw.reply.to}`, p_gate: 'NOT SENT', p_gated: true, p_ref: { message_id: m.id, draft_id: raw.draft_id || null } });
        }
        continue;
      }
      await fail(e instanceof Error ? e.message : String(e), false);
    }
  }
  return out;
}
