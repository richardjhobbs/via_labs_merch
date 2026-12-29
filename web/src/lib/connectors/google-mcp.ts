// Gmail through Google's own MCP server: the same three jobs as the REST half of google.ts (new mail in,
// approved messages out, search on request), for a mailbox connected with the agent OAuth client
// (channels.config.via = 'mcp'). google.ts decides which half a mailbox uses; nothing here runs until
// GOOGLE_AGENT_CLIENT_ID is set and a person connects through it.
//
// What differs from REST, by Google's design:
// - No history cursor: a pass is one search by date, and stored message ids stop repeats. Each tool call is
//   billed or counted against 5,000 a day for the whole VIA project, so a mailbox is polled every few minutes.
// - No tool returns an attachment's bytes. File names are kept on the message. When a document came with it,
//   the message waits (raw.files_wait) and the mailbox owner is asked to save the files from Gmail and add them
//   on the conversation; it is read with them, or without them after HOLD_HOURS (releaseHeld).
// - Sending to people outside the mailbox owner's organisation can come back as a question for the owner
//   (ApprovalNeeded). outbound.ts keeps the message and the approval queue shows the owner Google's question.
import type { SupabaseClient } from '@supabase/supabase-js';
import { ingestInbound } from '@/lib/agents/inbound';
import { ReauthError, markReauth, knownSenders, newPart, type Channel, type MailConfig, type Reply, type FoundMail, type SearchInput } from './mail';
import type { OutFile } from './mime';
import { GMAIL_MCP, ApprovalNeeded, mcpHeaders, callBody, readBody, resultOf, pollQuery, arrivedSince, skipReason, displayName, whenOf, worthWaiting, HOLD_HOURS, type Confirm, type MMsg, type MThread } from './google-mcp-wire';
import { brandedHtml, sendMail } from '@/lib/mail';
import { adoptRead } from './mail-twin';

type Client = SupabaseClient<any, 'merch', any>; // eslint-disable-line @typescript-eslint/no-explicit-any
type Token = () => Promise<string>;
export type McpConfig = MailConfig & { connector: 'gmail'; via: 'mcp'; mcp_since?: number };

export async function mcp<T>(token: string, name: string, args: Record<string, unknown>, confirm?: Confirm): Promise<T> {
  const r = await fetch(GMAIL_MCP, { method: 'POST', headers: mcpHeaders(token), body: JSON.stringify(callBody(name, args, confirm)) });
  const text = await r.text();
  if (r.status === 401) throw new ReauthError('Gmail refused the token');
  if (!r.ok && !text) throw new Error(`Gmail MCP ${r.status}: ${r.statusText}`);
  return resultOf<T>(readBody(text, r.headers.get('content-type')));
}

// The mailbox address, from Google's sign-in service (the MCP has no profile tool).
export async function accountOf(token: string) {
  const r = await fetch('https://openidconnect.googleapis.com/v1/userinfo', { headers: { authorization: `Bearer ${token}` } });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || !j.email) throw new Error('Google did not return the mailbox address');
  return String(j.email).toLowerCase();
}

export async function findLabelIdMcp(token: string, name: string) {
  const r = await mcp<{ labels?: { id: string; name: string }[] }>(token, 'list_labels', {});
  return (r.labels || []).find((l) => l.name.toLowerCase() === name.trim().toLowerCase())?.id || null;
}

// ------------------------------------------------------------------ inbound

export async function syncGmailMcp(sb: Client, ch: Channel, deadline: number, token: Token) {
  const out = { fetched: 0, ingested: 0, skipped: 0 };
  const cfg = (ch.config || { connector: 'gmail', via: 'mcp' }) as McpConfig;
  const save = (patch: Record<string, unknown>) => sb.from('channels').update({ last_sync_at: new Date().toISOString(), error: null, config: { ...cfg, ...patch } }).eq('id', ch.id);
  try {
    const t = await token();
    const since = Number(cfg.mcp_since) || 0;
    if (!since) { await save({ mcp_since: Date.now() }); return out; }   // a first connection reads from now, never older mail
    const byLabel = cfg.filter === 'label' && !!cfg.label;

    // 1. what arrived: sender, date and labels only (no subject, no text) until the sender is known
    const found: MMsg[] = [];
    let pageToken: string | undefined, pages = 0, complete = true;
    do {
      const r = await mcp<{ threads?: MThread[]; nextPageToken?: string }>(t, 'search_threads', { query: pollQuery(cfg, since), pageSize: 50, view: 'THREAD_VIEW_METADATA_ONLY', ...(pageToken ? { pageToken } : {}) });
      for (const th of r.threads || []) {
        let msgs = th.messages || [];
        // a long conversation shows only some of its messages here: list them all once it has something new
        if (arrivedSince(msgs, since).length && (th.messageCount || 0) > msgs.length && Date.now() < deadline - 5000) msgs = (await mcp<MThread>(t, 'get_thread', { threadId: th.id, messageFormat: 'METADATA_ONLY' })).messages || msgs;
        for (const m of arrivedSince(msgs, since)) if (!found.some((x) => x.id === m.id)) found.push({ ...m, threadId: m.threadId || th.id });
      }
      pageToken = r.nextPageToken; pages++;
    } while (pageToken && pages < 3 && found.length < 40 && Date.now() < deadline - 5000);
    if (pageToken) complete = false;
    found.sort((a, b) => whenOf(a) - whenOf(b));

    const known = await knownSenders(sb, ch.tenant_id);
    // is this person's mailbox forwarding by its own rule (a message came that way in the last 30 days)?
    const { data: fw } = ch.owner_user_id ? await sb.from('channels').select('config').eq('tenant_id', ch.tenant_id).eq('owner_user_id', ch.owner_user_id).eq('kind', 'email_inbound').eq('status', 'connected').limit(1).maybeSingle() : { data: null };
    const autoAt = Date.parse(String((fw?.config as { auto_at?: string } | null)?.auto_at || ''));
    const forwards = Number.isFinite(autoAt) && Date.now() - autoAt < 30 * 86_400_000;
    await askLate(sb, ch);
    const { data: seen } = found.length ? await sb.from('messages').select('external_id').eq('channel_id', ch.id).in('external_id', found.map((x) => x.id)) : { data: [] };
    // a message that first came in by the mailbox's forwarding rule carries its Gmail id in raw.gmail.id (adoptRead)
    const { data: adopted } = found.length ? await sb.from('messages').select('gid:raw->gmail->>id').eq('tenant_id', ch.tenant_id).in('raw->gmail->>id', found.map((x) => x.id)) : { data: [] };
    const done = new Set([...(seen || []).map((s) => s.external_id), ...((adopted || []) as unknown as { gid: string | null }[]).map((s) => s.gid)]);
    const reasons: Record<string, number> = {};   // counts only: skipped mail leaves no address or subject behind
    let reached = since;
    for (const meta of found) {
      if (Date.now() > deadline - 3000) { complete = false; break; }
      const from = (meta.sender || '').toLowerCase();
      const match = byLabel ? { party_id: known(from).party_id, known: true } : known(from);
      const why = done.has(meta.id) ? 'already' : skipReason(meta, ch.account || '', match.known);
      if (why) { if (why !== 'already') { out.skipped++; reasons[why] = (reasons[why] || 0) + 1; } reached = Math.max(reached, whenOf(meta)); continue; }
      out.fetched++;
      const m = await mcp<MMsg>(t, 'get_message', { messageId: meta.id, messageFormat: 'PLAIN_TEXT' });
      const files = (m.attachments || []).filter((a) => a.filename).map((a) => ({ name: a.filename as string, mime: a.mimeType || '' }));
      const text = newPart(m.plaintextBody || '');
      const hold = worthWaiting(files.map((a) => a.name));
      try {
        // already here by the mailbox's forwarding rule, files included: that copy takes the ids, nothing is stored twice
        if (await adoptRead(sb, ch.tenant_id, from, { subject: m.subject || null, mid: null, text }, 'gmail', { id: meta.id, thread_id: m.threadId || meta.threadId })) { out.skipped++; reached = Math.max(reached, whenOf(meta)); continue; }
        const messageId = await ingestInbound({ tenantId: ch.tenant_id, channelKind: 'email_gmail', channelId: ch.id, from, senderName: displayName(m) || displayName(meta), partyId: match.party_id, subject: m.subject || null,
          text: text || (files.length ? `(no text; attachments: ${files.map((a) => a.name).join(', ')})` : '(empty message)'), externalId: meta.id,
          // Google's MCP gives no Message-ID header and no attachment bytes: a reply is threaded by thread_id,
          // and the files are named here but not held (files_held: false; files_wait while a person is asked for them)
          raw: { gmail: { id: meta.id, thread_id: m.threadId || meta.threadId || null, message_id: null, references: null, reply_to: null, to: (m.toRecipients || []).join(', '), cc: (m.ccRecipients || []).join(', '), date: m.date || null, via: 'mcp', view_url: m.viewUrl || null }, attachments: files, ...(files.length ? { files_held: false } : {}), ...(hold ? { files_wait: '1', ...(forwards ? { files_ask: 'later' } : {}) } : {}) } }, { enqueue: false });
        // with the mailbox's forwarding rule working, the files are about to arrive by themselves: the owner is
        // asked only if they have not come by the next pass (askLate)
        if (hold && !forwards) await askForFiles(sb, ch, messageId, displayName(m) || from, files.map((a) => a.name));
        else await sb.rpc('q_send', { p_queue: 'merch_inbound', p_msg: { message_id: messageId, tenant_id: ch.tenant_id } });
        out.ingested++;
      } catch (e) { if (!/duplicate key/i.test(e instanceof Error ? e.message : '')) throw e; }
      reached = Math.max(reached, whenOf(meta));
    }
    const last_pass = { at: new Date().toISOString(), mode: byLabel ? 'label' : 'known', via: 'mcp', new: found.length, already: found.filter((x) => done.has(x.id)).length, ingested: out.ingested, skipped: reasons };
    await save({ mcp_since: complete ? Math.max(reached, since) : reached, ...(found.length ? { last_pass } : {}) });
  } catch (e) {
    const msg = e instanceof ApprovalNeeded ? 'Google asks the mailbox owner to confirm before this mailbox can be read here: a rule set by the Google Workspace administrator for AI agents.' : e instanceof Error ? e.message : String(e);
    if (e instanceof ReauthError) await markReauth(sb, ch, msg);
    else await sb.from('channels').update({ error: msg.slice(0, 300), last_sync_at: new Date().toISOString() }).eq('id', ch.id);
    throw e instanceof ApprovalNeeded ? new Error(msg) : e;
  }
  return out;
}

// The files could not be fetched: the owner of the mailbox is told at once what to do, with the conversation
// to do it on. One email per message.
async function askForFiles(sb: Client, ch: Channel, messageId: string, sender: string, names: string[]) {
  try {
    const [{ data: t }, { data: msg }, owner] = await Promise.all([sb.from('tenants').select('name, slug').eq('id', ch.tenant_id).maybeSingle(), sb.from('messages').select('thread_id').eq('id', messageId).maybeSingle(), ch.owner_user_id ? sb.auth.admin.getUserById(ch.owner_user_id) : Promise.resolve(null)]);
    const to = owner?.data?.user?.email;
    if (!to || !t || !msg?.thread_id) return;
    const url = `${(process.env.NEXT_PUBLIC_APP_URL || 'https://merch.getvia.xyz').replace(/\/$/, '')}/app/${t.slug}/threads/${msg.thread_id}`;
    const lines = [`${sender} sent ${names.length === 1 ? 'a file' : `${names.length} files`} to ${ch.account || 'your mailbox'}: ${names.join(', ').slice(0, 300)}.`, 'Google does not pass attachments to VIA Merch through its connection for AI agents. Open the message in Gmail, save the files, and add them on the conversation in VIA Merch.', `The message is read and the reply drafted as soon as the files are added. After ${HOLD_HOURS} hours it is read without them.`];
    await sendMail({ to, subject: `VIA Merch: add the files ${sender} sent`, text: `${lines.join('\n\n')}\n\n${url}`, html: brandedHtml({ title: 'Files to add from Gmail', paragraphs: lines, cta: { label: 'Open the conversation', url } }) });
  } catch (e) { console.error('[gmail mcp] files notice failed:', e instanceof Error ? e.message : e); }
}

// A message that waited for its files to come by the forwarding rule and still has none after three minutes:
// the rule did not cover this sender, so the owner is asked after all.
async function askLate(sb: Client, ch: Channel) {
  const { data } = await sb.from('messages').select('id, raw, sender_name, from_addr').eq('channel_id', ch.id).is('processed_at', null).eq('raw->>files_wait', '1').eq('raw->>files_ask', 'later').lt('created_at', new Date(Date.now() - 180_000).toISOString()).limit(5);
  for (const m of data || []) {
    const raw = (m.raw || {}) as { attachments?: { name?: string }[] } & Record<string, unknown>;
    const { data: won } = await sb.from('messages').update({ raw: { ...raw, files_ask: undefined } }).eq('id', m.id).eq('raw->>files_ask', 'later').select('id');
    if (won?.length) await askForFiles(sb, ch, m.id as string, (m.sender_name as string) || (m.from_addr as string) || 'A sender', (raw.attachments || []).map((a) => String(a.name || '')).filter(Boolean));
  }
}

// Hand a waiting message to the inbound pipeline: when a person added its files or chose to go on without
// them (threads/held-actions.ts), or here when the wait has run out. Claimed once.
export async function releaseHeld(sb: Client, tenantId: string, messageId: string) {
  const { data: m } = await sb.from('messages').select('id, raw').eq('tenant_id', tenantId).eq('id', messageId).is('processed_at', null).eq('raw->>files_wait', '1').maybeSingle();
  if (!m) return false;
  const { data: won } = await sb.from('messages').update({ raw: { ...(m.raw as Record<string, unknown>), files_wait: undefined } }).eq('id', m.id).eq('raw->>files_wait', '1').select('id');
  if (!won?.length) return false;
  await sb.rpc('q_send', { p_queue: 'merch_inbound', p_msg: { message_id: m.id, tenant_id: tenantId } });
  return true;
}
export async function releaseOverdue(sb: Client) {
  const { data } = await sb.from('messages').select('id, tenant_id').eq('direction', 'in').is('processed_at', null).eq('raw->>files_wait', '1').lt('created_at', new Date(Date.now() - HOLD_HOURS * 3_600_000).toISOString()).limit(50);
  let n = 0;
  for (const m of data || []) if (await releaseHeld(sb, m.tenant_id as string, m.id as string)) n++;
  return n;
}

// ------------------------------------------------------------------ outbound

// One approved message. A reply joins the conversation of the original by its thread id; `fresh` is new mail.
// Throws ApprovalNeeded when Google wants the mailbox owner to allow it; `confirm` replays with their choice.
export async function sendReplyMcp(token: string, r: Reply, body: string, files: OutFile[] = [], confirm?: Confirm) {
  const subject = r.fresh ? (r.subject || '(no subject)') : r.subject ? (/^re:/i.test(r.subject) ? r.subject : `Re: ${r.subject}`) : 'Re:';
  const args = { to: [r.to], ...(r.cc?.length ? { cc: r.cc } : {}), subject, body,
    ...(files.length ? { attachments: files.map((f) => ({ filename: f.filename, mimeType: f.mime || 'application/octet-stream', content: f.data.toString('base64') })) } : {}),
    ...(r.thread_id && !r.fresh ? { replyThreadId: r.thread_id } : {}) };
  const m = await mcp<{ id?: string; threadId?: string }>(token, 'send_message', args, confirm);
  return { id: m.id || '', threadId: m.threadId || r.thread_id || '' };
}

// ------------------------------------------------------------------ search (older mail, on demand)

// The member's own mailbox, bounded to the given correspondents: sender and recipients are checked before
// any text is fetched. Nothing is stored.
export async function searchGmailMcp(token: string, account: string, s: SearchInput, allowed: (addr: string) => boolean): Promise<FoundMail[]> {
  const who = s.terms.slice(0, 30).flatMap((x) => [`from:${x}`, `to:${x}`, `cc:${x}`]).join(' ');
  const clean = (s.words || '').replace(/[{}()"]/g, ' ').trim();
  const query = [`{${who}}`, clean, s.after ? `after:${s.after.replace(/-/g, '/')}` : '', s.before ? `before:${s.before.replace(/-/g, '/')}` : ''].filter(Boolean).join(' ');
  const r = await mcp<{ threads?: MThread[] }>(token, 'search_threads', { query, pageSize: Math.min(50, s.max * 2), view: 'THREAD_VIEW_METADATA_ONLY' });
  const hits = (r.threads || []).flatMap((th) => (th.messages || []).slice(-1)).filter((m) => [m.sender || '', ...(m.toRecipients || []), ...(m.ccRecipients || [])].some((a) => allowed(a.toLowerCase())));
  const out: FoundMail[] = [];
  for (const h of hits.sort((a, b) => whenOf(b) - whenOf(a)).slice(0, s.max)) {
    const m = await mcp<MMsg>(token, 'get_message', { messageId: h.id, messageFormat: 'PLAIN_TEXT' });
    out.push({ mailbox: account, date: new Date(whenOf(m) || whenOf(h)).toISOString().slice(0, 16).replace('T', ' '), from: m.sender || '', to: (m.toRecipients || []).join(', '), subject: m.subject || '', text: newPart(m.plaintextBody || '').slice(0, 2500), attachments: (m.attachments || []).map((a) => a.filename || '').filter(Boolean) });
  }
  return out;
}
