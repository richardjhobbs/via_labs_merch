// Gmail connector: OAuth sign-in, the minute sync and sending approved replies.
// Runtime half of the 'gmail' manifest in catalog.ts.
//
// - A merchandiser connects their own mailbox (merch.channels, kind email_gmail, owner_user_id).
// - Only mail that arrives after connecting is read (no historic import), and only from known
//   customers and suppliers (contact emails and their company domains) or under one chosen label.
//   Anything else is never fetched in full and never stored.
// - A reply goes out only after a person approved it, or the stream's gate approved it (L2+ uncapped),
//   from the mailbox the original arrived in, threaded under it.
import type { SupabaseClient } from '@supabase/supabase-js';
import { open, hasTokenKey } from '@/lib/crypto';
import { storeAttachments, readableAttachment, type IncomingFile } from './attachments';
import { ingestInbound } from '@/lib/agents/inbound';
import { adoptRead } from './mail-twin';
import { ReauthError, markReauth, channelToken, knownSenders, newPart, addresses, type Auth, type Channel, type MailConfig, type Reply, type FoundMail, type SearchInput } from './mail';
export type { Channel } from './mail';
import { buildMime, type OutFile } from './mime';
import { syncGmailMcp, sendReplyMcp, searchGmailMcp, findLabelIdMcp } from './google-mcp';
import type { Confirm } from './google-mcp-wire';

export { sealAuth } from './mail';
type Client = SupabaseClient<any, 'merch', any>; // eslint-disable-line @typescript-eslint/no-explicit-any

export const GMAIL_SCOPES = ['https://www.googleapis.com/auth/gmail.readonly', 'https://www.googleapis.com/auth/gmail.send'];
const API = 'https://gmail.googleapis.com/gmail/v1/users/me';

export type GmailConfig = MailConfig & { connector: 'gmail'; history_id?: string };

// Gmail through Google's MCP server (google-mcp.ts). Google asks for a separate OAuth client marked "Use this
// client for an AI-powered agent"; a mailbox connected through it carries config.via = 'mcp' and never calls
// the Gmail REST API. Without these two variables nothing changes: every mailbox stays on REST.
// The send permission stays gmail.send (the MCP's send_message accepts it with a thread id); the address
// comes from Google's sign-in service, so the one added permission is the person's email address.
export const GMAIL_MCP_SCOPES = [...GMAIL_SCOPES, 'https://www.googleapis.com/auth/userinfo.email'];
export function agentConfigured() { return !!process.env.GOOGLE_AGENT_CLIENT_ID && !!process.env.GOOGLE_AGENT_CLIENT_SECRET && hasTokenKey(); }
export const viaMcp = (ch: Pick<Channel, 'kind' | 'config'>) => ch.kind === 'email_gmail' && (ch.config as { via?: string } | null)?.via === 'mcp';
// The MCP counts every call (5,000 a day free for the whole project, then paid), so such a mailbox is read
// every few minutes, not every minute.
const MCP_POLL_MS = Math.max(1, Number(process.env.GMAIL_MCP_POLL_MIN) || 5) * 60_000;
export const mailDue = (ch: Pick<Channel, 'kind' | 'config' | 'last_sync_at'>) => !viaMcp(ch) || !ch.last_sync_at || Date.now() - new Date(ch.last_sync_at).getTime() >= MCP_POLL_MS - 10_000;
const clientOf = (agent: boolean) => (agent ? { client_id: process.env.GOOGLE_AGENT_CLIENT_ID!, client_secret: process.env.GOOGLE_AGENT_CLIENT_SECRET! } : { client_id: process.env.GOOGLE_CLIENT_ID!, client_secret: process.env.GOOGLE_CLIENT_SECRET! });

export function googleConfigured() { return !!process.env.GOOGLE_CLIENT_ID && !!process.env.GOOGLE_CLIENT_SECRET && hasTokenKey(); }

export const DRIVE_SCOPES = ['https://www.googleapis.com/auth/drive.file'];

// Gmail asks for the mail scopes; Drive asks for drive.file alone, as its own grant, so each connection
// holds only the permission it uses.
export function authUrl(o: { state: string; challenge: string; redirectUri: string; loginHint?: string; scopes?: string[]; agent?: boolean }) {
  const u = new URL('https://accounts.google.com/o/oauth2/v2/auth');
  u.search = new URLSearchParams({ client_id: clientOf(!!o.agent).client_id, redirect_uri: o.redirectUri, response_type: 'code', scope: (o.scopes || (o.agent ? GMAIL_MCP_SCOPES : GMAIL_SCOPES)).join(' '), access_type: 'offline', prompt: 'consent', include_granted_scopes: 'false', state: o.state, code_challenge: o.challenge, code_challenge_method: 'S256', ...(o.loginHint ? { login_hint: o.loginHint } : {}) }).toString();
  return u.toString();
}

export async function googleToken(params: Record<string, string>) { return tokenCall(params); }
async function tokenCall(params: Record<string, string>, agent = false) {
  const r = await fetch('https://oauth2.googleapis.com/token', { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ ...clientOf(agent), ...params }) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) { if (j.error === 'invalid_grant') throw new ReauthError(j.error_description || 'invalid_grant'); throw new Error(`Google token: ${j.error || r.status} ${j.error_description || ''}`.trim()); }
  return j as { access_token: string; expires_in: number; refresh_token?: string; scope?: string };
}

export async function exchangeCode(code: string, verifier: string, redirectUri: string, agent = false) {
  return tokenCall({ grant_type: 'authorization_code', code, code_verifier: verifier, redirect_uri: redirectUri }, agent);
}

export async function revoke(stored: string | null) {
  const a = open<Auth>(stored);
  if (a?.refresh_token) await fetch('https://oauth2.googleapis.com/revoke', { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ token: a.refresh_token }) }).catch(() => null);
}

// a token is refreshed by the client that issued it: the agent client for a mailbox on the MCP
const accessToken = (sb: Client, ch: Channel) => channelToken(sb, ch, (refresh_token) => tokenCall({ grant_type: 'refresh_token', refresh_token }, viaMcp(ch)));

export async function gmail<T = any>(token: string, path: string, init: RequestInit = {}): Promise<T> { // eslint-disable-line @typescript-eslint/no-explicit-any
  const r = await fetch(API + path, { ...init, headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json', ...(init.headers || {}) } });
  const j = await r.json().catch(() => ({}));
  if (r.status === 401) throw new ReauthError('Gmail refused the token');
  if (!r.ok) { const e = new Error(`Gmail ${r.status}: ${j?.error?.message || r.statusText}`) as Error & { status?: number }; e.status = r.status; throw e; }
  return j as T;
}

export async function profile(token: string) { return gmail<{ emailAddress: string; historyId: string }>(token, '/profile'); }

export async function findLabelId(sb: Client, ch: Channel, name: string) {
  const token = await accessToken(sb, ch);
  if (viaMcp(ch)) return findLabelIdMcp(token, name);
  const { labels } = await gmail<{ labels: { id: string; name: string }[] }>(token, '/labels');
  return (labels || []).find((l) => l.name.toLowerCase() === name.trim().toLowerCase())?.id || null;
}

// ------------------------------------------------------------------ inbound

type Header = { name: string; value: string };
type Part = { mimeType?: string; filename?: string; body?: { data?: string; size?: number; attachmentId?: string }; parts?: Part[]; headers?: Header[] };
type GMsg = { id: string; threadId: string; labelIds?: string[]; internalDate?: string; payload?: Part };

const hdr = (p: Part | undefined, n: string) => p?.headers?.find((h) => h.name.toLowerCase() === n.toLowerCase())?.value || '';
export const addrOf = (v: string) => (v.match(/<([^>]+)>/)?.[1] || v).trim().toLowerCase();
export const nameOf = (v: string) => v.replace(/<[^>]*>/, '').replace(/"/g, '').trim() || null;
const b64 = (s: string) => Buffer.from(s.replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf8');

export function bodyText(p: Part | undefined): string {
  if (!p) return '';
  const walk = (x: Part, mime: string): string | null => {
    if (x.mimeType === mime && x.body?.data && !x.filename) return b64(x.body.data);
    for (const c of x.parts || []) { const r = walk(c, mime); if (r) return r; }
    return null;
  };
  const plain = walk(p, 'text/plain');
  if (plain) return plain;
  const html = walk(p, 'text/html');
  if (!html) return '';
  return html.replace(/<(style|script)[\s\S]*?<\/\1>/gi, '').replace(/<br\s*\/?>|<\/(p|div|tr|li|h\d)>/gi, '\n').replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/\n{3,}/g, '\n\n').trim();
}

function attachmentsOf(p: Part | undefined, out: { name: string; mime: string; bytes: number; id?: string }[] = []) {
  if (!p) return out;
  if (p.filename && p.body?.attachmentId) out.push({ name: p.filename, mime: p.mimeType || '', bytes: p.body.size || 0, id: p.body.attachmentId });
  for (const c of p.parts || []) attachmentsOf(c, out);
  return out;
}

export async function syncGmail(sb: Client, ch: Channel, deadline: number) {
  if (viaMcp(ch)) return syncGmailMcp(sb, ch, deadline, () => accessToken(sb, ch));
  const out = { fetched: 0, ingested: 0, skipped: 0 };
  try {
    const token = await accessToken(sb, ch);
    const cfg = (ch.config || { connector: 'gmail' }) as GmailConfig;
    if (!cfg.history_id) { const p = await profile(token); await saveConfig(sb, ch, { history_id: p.historyId }); return out; }
    const labelId = cfg.filter === 'label' && cfg.label_id ? cfg.label_id : 'INBOX';

    // collect new message ids in history order, up to a cap
    type H = { id: string; messagesAdded?: { message: { id: string; labelIds?: string[] } }[]; labelsAdded?: { message: { id: string }; labelIds?: string[] }[] };
    const byLabel = labelId !== 'INBOX';
    const ids: { id: string; hid: string }[] = [];
    let pageToken: string | undefined, latest = cfg.history_id, complete = true;
    try {
      do {
        // with a chosen label, a message labelled by hand later counts too (labelAdded), not only one labelled on arrival
        const q = new URLSearchParams({ startHistoryId: cfg.history_id, labelId, maxResults: '100', ...(pageToken ? { pageToken } : {}) });
        q.append('historyTypes', 'messageAdded'); if (byLabel) q.append('historyTypes', 'labelAdded');
        const r = await gmail<{ history?: H[]; historyId: string; nextPageToken?: string }>(token, `/history?${q}`);
        for (const h of r.history || []) {
          const added = [...(h.messagesAdded || []).map((a) => a.message.id), ...(h.labelsAdded || []).filter((a) => (a.labelIds || []).includes(labelId)).map((a) => a.message.id)];
          for (const id of added) if (!ids.some((x) => x.id === id)) ids.push({ id, hid: h.id });
        }
        latest = r.historyId; pageToken = r.nextPageToken;
      } while (pageToken && ids.length < 300 && Date.now() < deadline - 6000);
      if (pageToken) complete = false;
    } catch (e) {
      // history id too old (Gmail keeps about a week): start again from now
      if ((e as { status?: number }).status === 404) { const p = await profile(token); await saveConfig(sb, ch, { history_id: p.historyId }); return out; }
      throw e;
    }

    // known senders decide what is read in 'known' mode; in label mode they only link the sender to a party
    const known = await knownSenders(sb, ch.tenant_id);
    const { data: seen } = ids.length ? await sb.from('messages').select('external_id').eq('channel_id', ch.id).in('external_id', ids.map((x) => x.id)) : { data: [] };
    const done = new Set((seen || []).map((s) => s.external_id));
    let lastDone: string | null = null;
    // counts only, never addresses or subjects: skipped mail leaves no trace beyond a reason code
    const reasons: Record<string, number> = {};
    // the sender of each new message is looked up twelve at a time: one at a time, a mailbox that carries on after
    // days away (a reconnect) clears about fifteen messages a minute and today's mail waits hours behind the backlog
    const metas = new Map<string, GMsg | null>();
    const todo = ids.filter((x) => !done.has(x.id));
    for (let i = 0; i < todo.length; i += 12) {
      if (Date.now() > deadline - 4000) break;
      await Promise.all(todo.slice(i, i + 12).map(async ({ id }) => {
        metas.set(id, await gmail<GMsg>(token, `/messages/${id}?format=metadata&metadataHeaders=From&metadataHeaders=Reply-To`).catch((e) => { if ((e as { status?: number }).status === 404) return null; throw e; }));
      }));
    }
    for (const { id, hid } of ids) {
      if (Date.now() > deadline - 3000) { complete = false; break; }
      if (done.has(id)) { lastDone = hid; continue; }
      if (!metas.has(id)) { complete = false; break; }
      out.fetched++;
      const meta = metas.get(id) ?? null;
      const labels = meta?.labelIds || [];
      const from = addrOf(hdr(meta?.payload, 'From'));
      const match = byLabel ? { party_id: known(from).party_id, known: true } : known(from);
      const why = !meta ? 'gone' : labels.some((l) => ['SENT', 'DRAFT', 'SPAM', 'TRASH'].includes(l)) ? 'sent_or_spam' : from === (ch.account || '').toLowerCase() ? 'own_address' : !match.known ? 'unknown_sender' : null;
      if (why) { out.skipped++; reasons[why] = (reasons[why] || 0) + 1; lastDone = hid; continue; }

      const m = await gmail<GMsg>(token, `/messages/${id}?format=full`);
      const p = m.payload;
      const text = newPart(bodyText(p));
      const subject = hdr(p, 'Subject') || null;
      const attachments = attachmentsOf(p);
      try {
        // already here by the mailbox's forwarding rule: that copy takes the ids, nothing is stored twice
        if (await adoptRead(sb, ch.tenant_id, from, { subject, mid: hdr(p, 'Message-ID') || hdr(p, 'Message-Id') || null, text }, 'gmail', { id: m.id, thread_id: m.threadId })) { out.skipped++; lastDone = hid; continue; }
        const messageId = await ingestInbound({ tenantId: ch.tenant_id, channelKind: 'email_gmail', channelId: ch.id, from, senderName: nameOf(hdr(p, 'From')), partyId: match.party_id, subject, text: text || (attachments.length ? `(no text; attachments: ${attachments.map((a) => a.name).join(', ')})` : '(empty message)'), externalId: m.id,
          raw: { gmail: { id: m.id, thread_id: m.threadId, message_id: hdr(p, 'Message-ID') || hdr(p, 'Message-Id'), references: hdr(p, 'References'), reply_to: addrOf(hdr(p, 'Reply-To')) || null, to: hdr(p, 'To'), cc: hdr(p, 'Cc'), date: hdr(p, 'Date') }, attachments: attachments.map(({ name, mime, bytes }) => ({ name, mime, bytes })) } }, { enqueue: false });
        // readable attachments (tech packs, sheets, photos) are stored against the message before it is processed
        const files: IncomingFile[] = [];
        for (const a of attachments) {
          if (!a.id || !readableAttachment(a.name, a.bytes) || Date.now() > deadline - 4000) continue;
          try { const att = await gmail<{ data: string }>(token, `/messages/${m.id}/attachments/${a.id}`); files.push({ name: a.name, mime: a.mime || null, data: Buffer.from(att.data.replace(/-/g, '+').replace(/_/g, '/'), 'base64') }); } catch (e) { console.error('[gmail] attachment', a.name, e instanceof Error ? e.message : String(e)); }
        }
        if (files.length) await storeAttachments(sb, ch.tenant_id, messageId, 'email_gmail', files);
        await sb.rpc('q_send', { p_queue: 'merch_inbound', p_msg: { message_id: messageId, tenant_id: ch.tenant_id } });
        out.ingested++;
      } catch (e) { if (!/duplicate key/i.test(e instanceof Error ? e.message : '')) throw e; }
      lastDone = hid;
    }
    const next = complete ? latest : lastDone;
    const last_pass = { at: new Date().toISOString(), mode: byLabel ? 'label' : 'known', new: ids.length, already: ids.filter((x) => done.has(x.id)).length, ingested: out.ingested, skipped: reasons };
    await sb.from('channels').update({ last_sync_at: new Date().toISOString(), error: null, config: { ...cfg, ...(next ? { history_id: next } : {}), ...(ids.length ? { last_pass } : {}) } }).eq('id', ch.id);
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    if (e instanceof ReauthError) await markReauth(sb, ch, msg);
    else await sb.from('channels').update({ error: msg.slice(0, 300), last_sync_at: new Date().toISOString() }).eq('id', ch.id);
    throw e;
  }
  return out;
}

async function saveConfig(sb: Client, ch: Channel, patch: Partial<GmailConfig>) {
  ch.config = { ...((ch.config || { connector: 'gmail' }) as GmailConfig), ...patch };
  await sb.from('channels').update({ config: ch.config, last_sync_at: new Date().toISOString(), error: null }).eq('id', ch.id);
}

// ------------------------------------------------------------------ outbound

const b64url = (b: Buffer) => b.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const UPLOAD = 'https://gmail.googleapis.com/upload/gmail/v1/users/me/messages/send';

// A reply goes into the thread of the original; a draft that answers nothing (`fresh`) is a new email. With
// files the message goes through Gmail's upload route, which takes up to 35 MB (the JSON route stops far lower).
export async function sendReply(sb: Client, ch: Channel, r: Reply, body: string, files: OutFile[] = [], confirm?: Confirm) {
  const token = await accessToken(sb, ch);
  if (viaMcp(ch)) return sendReplyMcp(token, r, body, files, confirm);
  const subject = r.fresh ? (r.subject || '(no subject)') : r.subject ? (/^re:/i.test(r.subject) ? r.subject : `Re: ${r.subject}`) : 'Re:';
  const raw = buildMime({ from: ch.account || '', to: r.to, cc: r.cc, subject, body, files, inReplyTo: r.fresh ? null : r.message_id, references: r.references });
  if (!files.length) return gmail<{ id: string; threadId: string }>(token, '/messages/send', { method: 'POST', body: JSON.stringify({ raw: b64url(raw), ...(r.thread_id && !r.fresh ? { threadId: r.thread_id } : {}) }) });
  const thread = r.thread_id && !r.fresh ? r.thread_id : null;
  let res: Response;
  if (!thread) res = await fetch(`${UPLOAD}?uploadType=media`, { method: 'POST', headers: { authorization: `Bearer ${token}`, 'content-type': 'message/rfc822' }, body: new Uint8Array(raw) });
  else {
    const bd = `rel_${Date.now().toString(36)}`;
    const pre = Buffer.from(`--${bd}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify({ threadId: thread })}\r\n--${bd}\r\nContent-Type: message/rfc822\r\n\r\n`, 'utf8');
    res = await fetch(`${UPLOAD}?uploadType=multipart`, { method: 'POST', headers: { authorization: `Bearer ${token}`, 'content-type': `multipart/related; boundary=${bd}` }, body: new Uint8Array(Buffer.concat([pre, raw, Buffer.from(`\r\n--${bd}--`, 'utf8')])) });
  }
  const j = await res.json().catch(() => ({}));
  if (res.status === 401) throw new ReauthError('Gmail refused the token');
  if (!res.ok) throw new Error(`Gmail ${res.status}: ${j?.error?.message || res.statusText}`);
  return j as { id: string; threadId: string };
}

// ------------------------------------------------------------------ search (older mail, on demand)

// Gmail search over the member's own mailbox, bounded to the given correspondents. Nothing is stored.
export async function searchGmail(sb: Client, ch: Channel, s: SearchInput, allowed: (addr: string) => boolean): Promise<FoundMail[]> {
  const token = await accessToken(sb, ch);
  if (viaMcp(ch)) return searchGmailMcp(token, ch.account || '', s, allowed);
  const who = s.terms.slice(0, 30).flatMap((t) => [`from:${t}`, `to:${t}`, `cc:${t}`]).join(' ');
  const clean = (s.words || '').replace(/[{}()"]/g, ' ').trim();
  const q = [`{${who}}`, clean, s.after ? `after:${s.after.replace(/-/g, '/')}` : '', s.before ? `before:${s.before.replace(/-/g, '/')}` : ''].filter(Boolean).join(' ');
  const list = await gmail<{ messages?: { id: string }[] }>(token, `/messages?${new URLSearchParams({ q, maxResults: String(s.max * 2) })}`);
  const out: FoundMail[] = [];
  for (const { id } of list.messages || []) {
    if (out.length >= s.max) break;
    const m = await gmail<GMsg>(token, `/messages/${id}?format=full`);
    const p = m.payload;
    const people = [hdr(p, 'From'), hdr(p, 'To'), hdr(p, 'Cc')].flatMap(addresses);
    if (!people.some(allowed)) continue;
    out.push({ mailbox: ch.account || '', date: new Date(Number(m.internalDate || 0)).toISOString().slice(0, 16).replace('T', ' '), from: hdr(p, 'From'), to: hdr(p, 'To'), subject: hdr(p, 'Subject'), text: newPart(bodyText(p)).slice(0, 2500), attachments: attachmentsOf(p).map((a) => a.name) });
  }
  return out;
}
