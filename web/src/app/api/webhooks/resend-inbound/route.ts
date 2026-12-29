// Resend posts every email received on the account here (email.received). Only mail to a live VIA Merch
// forwarding address, sent from that member's own address or forwarded by their mailbox's rule from a customer
// or supplier on file, is fetched and handed to the inbound pipeline;
// everything else is acknowledged and dropped without being read or stored.
import { NextResponse, type NextRequest } from 'next/server';
import { supabaseAdmin } from '@/lib/supabase/server';
import { ingestInbound } from '@/lib/agents/inbound';
import { addrOf, allowedSenders, appOf, forwardConfigured, htmlToText, inboundDomain, liveSigningSecret, receivedEmail, receivedFiles, verifySvix } from '@/lib/connectors/forward';
import { GMAIL_CONFIRM_FROM, gmailConfirm, headerOf } from '@/lib/connectors/forward-rules';
import { senderList, newPart } from '@/lib/connectors/mail';
import { findTwin } from '@/lib/connectors/mail-twin';
import { storeAttachments } from '@/lib/connectors/attachments';
import { releaseHeld } from '@/lib/connectors/google-mcp';

const nameOf = (v: string) => (v.match(/^\s*"?([^"<]+?)"?\s*</)?.[1] || '').trim();

export const maxDuration = 60;

export async function POST(req: NextRequest) {
  if (!forwardConfigured()) return NextResponse.json({ ok: false, reason: 'not configured' }, { status: 503 });
  const body = await req.text();
  // Resend sends svix-* headers or, on newer webhooks, the Standard Webhooks names webhook-*; same signature
  const h = (n: string) => req.headers.get(`svix-${n}`) || req.headers.get(`webhook-${n}`);
  const hdrs = { id: h('id'), ts: h('timestamp'), sig: h('signature') };
  // stored secret first; if it does not match, the secret Resend holds for this endpoint right now
  let sigOk = verifySvix(body, hdrs);
  if (!sigOk) { const live = await liveSigningSecret(`${req.nextUrl.origin}/api/webhooks/resend-inbound`); if (live) sigOk = verifySvix(body, hdrs, live); if (sigOk) console.warn('[resend-inbound] RESEND_WEBHOOK_SECRET does not match Resend; verified with the live secret'); }
  if (!sigOk) console.warn('[resend-inbound] signature refused', JSON.stringify({ svix: !!req.headers.get('svix-id'), std: !!req.headers.get('webhook-id'), age_s: Math.round(Date.now() / 1000 - Number(h('timestamp'))), sigs: (h('signature') || '').split(' ').map((x) => x.split(',')[0]), bytes: body.length, secret_len: (process.env.RESEND_WEBHOOK_SECRET || '').length }));
  if (!sigOk) return NextResponse.json({ error: 'bad signature' }, { status: 401 });
  let evt: { type?: string; data?: { email_id?: string; to?: string[]; cc?: string[]; from?: string; attachments?: { filename?: string; content_type?: string }[] } };
  try { evt = JSON.parse(body); } catch { return NextResponse.json({ error: 'bad json' }, { status: 400 }); }
  if (evt.type !== 'email.received' || !evt.data?.email_id) return NextResponse.json({ ok: true, ignored: 'type' });

  const domain = inboundDomain();
  const rcpt = [...(evt.data.to || []), ...(evt.data.cc || [])].map(addrOf).find((a) => a.endsWith(`@${domain}`) && a.startsWith('fw-'));
  if (!rcpt) return NextResponse.json({ ok: true, ignored: 'not ours' });

  const sb = supabaseAdmin();
  const { data: ch } = await sb.from('channels').select('id, tenant_id, owner_user_id, account, status, config').eq('kind', 'email_inbound').eq('account', rcpt).maybeSingle();
  if (!ch || ch.status !== 'connected' || !ch.owner_user_id) return NextResponse.json({ ok: true, ignored: 'no live address' });

  const from = addrOf(evt.data.from || '');
  const allowed = await allowedSenders(sb, ch.tenant_id, ch.owner_user_id);
  const cfg = (ch.config || {}) as Record<string, unknown>;

  // Gmail's own confirmation that this address may receive forwarded mail: the code is shown on the member's
  // Connections card, and only when the mailbox that asked is the member's own.
  if (from === GMAIL_CONFIRM_FROM) {
    let c: ReturnType<typeof gmailConfirm> = null;
    try { const g = await receivedEmail(evt.data.email_id); c = gmailConfirm(from, g.subject || '', (g.text && g.text.trim()) || (g.html ? htmlToText(g.html) : '')); } catch { return NextResponse.json({ error: 'could not read the message yet' }, { status: 503 }); }
    if (!c || !allowed.has(c.account)) return NextResponse.json({ ok: true, ignored: 'confirmation' });
    await sb.from('channels').update({ config: { ...cfg, gmail_confirm: { code: c.code, account: c.account, at: new Date().toISOString() } } }).eq('id', ch.id);
    return NextResponse.json({ ok: true, confirm: true });
  }

  // The member's mailbox forwards by its own rule: the From line is the original sender, who must be a customer
  // or supplier on file (the same test a connected mailbox applies). Anyone else is ignored, as before.
  const sender = allowed.has(from) ? null : (await senderList(sb, ch.tenant_id)).match(from);
  if (!allowed.has(from) && !sender?.known) {
    // someone else wrote to the address: record that it happened, never what it said
    await sb.rpc('ledger_append', { p_tenant: ch.tenant_id, p_channel: 'Forward', p_actor: 'Forwarding address', p_actor_user: null, p_counterparty: null, p_stream: 'Setup', p_order: null, p_what: `Mail to the forwarding address from an address that is neither the member's own nor a customer or supplier on file was ignored (${from.split('@')[1] || 'unknown domain'})`, p_gate: 'IGNORED', p_gated: true, p_ref: {} });
    return NextResponse.json({ ok: true, ignored: 'sender' });
  }

  let e: Awaited<ReturnType<typeof receivedEmail>>;
  try { e = await receivedEmail(evt.data.email_id); }
  catch (err) {
    // most often a sending-only RESEND_API_KEY: say so on the Connections card, and fail so Resend retries
    const msg = err instanceof Error ? err.message : String(err);
    await sb.from('channels').update({ error: /401|403/.test(msg) ? 'The mail service key cannot read received mail. VIA Labs needs to switch it to full access.' : msg.slice(0, 300) }).eq('id', ch.id);
    return NextResponse.json({ error: 'could not read the message yet' }, { status: 503 });
  }
  const deadline = Date.now() + 20_000;
  if (sender?.known) {
    // ---- forwarded by the mailbox's own rule: a customer's or supplier's message, whole, with its files
    const body = newPart((e.text && e.text.trim()) || (e.html ? htmlToText(e.html) : ''));
    const subject = (e.subject || '').trim() || null;
    const mid = headerOf(e.headers, 'message-id') || e.message_id || null;
    const names = (e.attachments || []).map((x) => ({ name: x.filename || 'file', mime: x.content_type || '', bytes: x.size || 0 }));
    let files: Awaited<ReturnType<typeof receivedFiles>> = [];
    if (names.length) { try { files = await receivedFiles(e.id, deadline); } catch (err) { console.error('[resend-inbound] files', err instanceof Error ? err.message : err); return NextResponse.json({ error: 'could not read the files yet' }, { status: 503 }); } }
    // the member's connected mailbox this came through, so the answer goes out from it
    const { data: boxes } = await sb.from('channels').select('id, kind, account').eq('tenant_id', ch.tenant_id).eq('owner_user_id', ch.owner_user_id).in('kind', ['email_gmail', 'email_m365']).eq('status', 'connected');
    const via = `${headerOf(e.headers, 'x-forwarded-for')} ${headerOf(e.headers, 'delivered-to')} ${(e.to || []).join(' ')} ${(e.cc || []).join(' ')} ${headerOf(e.headers, 'to')} ${headerOf(e.headers, 'cc')}`.toLowerCase();
    const box = (boxes || []).find((x) => x.account && via.includes(String(x.account).toLowerCase())) || ((boxes || []).length === 1 ? boxes![0] : null);
    // the same message already read from the mailbox: it takes the files it lacks, and is read now if it waited
    const twin = await findTwin(sb, ch.tenant_id, from, { subject, mid, text: body }, 'read');
    if (twin) {
      const { data: have } = await sb.from('attachments').select('filename').eq('message_id', twin.id);
      const lacking = files.filter((f) => !(have || []).some((x) => x.filename === f.name.slice(0, 200)));
      if (lacking.length) await storeAttachments(sb, ch.tenant_id, twin.id, box?.kind || 'forward', lacking);
      await releaseHeld(sb, ch.tenant_id, twin.id);
    } else {
      const key = box?.kind === 'email_m365' ? 'm365' : 'gmail';
      const ids = { id: null, message_id: mid, references: headerOf(e.headers, 'references') || null, reply_to: addrOf(headerOf(e.headers, 'reply-to') || (e.reply_to || [])[0] || '') || null, to: headerOf(e.headers, 'to') || null, cc: headerOf(e.headers, 'cc') || null, date: headerOf(e.headers, 'date') || e.created_at || null, via: 'forward' };
      try {
        const messageId = await ingestInbound({ tenantId: ch.tenant_id, channelKind: box?.kind || 'forward', channelId: box?.id || ch.id, from, senderName: nameOf(headerOf(e.headers, 'from') || e.from || '') || null, partyId: sender.party_id, subject, externalId: e.id,
          text: body || (names.length ? `(no text; attachments: ${names.map((x) => x.name).join(', ')})` : '(empty message)'),
          raw: { ...(box ? { [key]: ids } : {}), forward: { by: ch.owner_user_id, auto: true, address: rcpt }, attachments: names } }, { enqueue: false });
        if (files.length) await storeAttachments(sb, ch.tenant_id, messageId, box?.kind || 'forward', files);
        await sb.rpc('q_send', { p_queue: 'merch_inbound', p_msg: { message_id: messageId, tenant_id: ch.tenant_id } });
      } catch (err) { if (!/duplicate key/i.test(err instanceof Error ? err.message : '')) throw err; }
    }
    await sb.from('channels').update({ last_sync_at: new Date().toISOString(), error: null, config: { ...cfg, auto_at: new Date().toISOString(), gmail_confirm: undefined } }).eq('id', ch.id);
    return NextResponse.json({ ok: true, auto: true });
  }

  const raw = (e.text && e.text.trim()) || (e.html ? htmlToText(e.html) : '');
  const subject = (e.subject || '').replace(/^(fwd?|fw|tr|wg|转发)\s*:\s*/i, '').trim() || null;
  const attachments = (e.attachments || evt.data.attachments || []).map((a) => ({ name: a.filename || 'file', mime: a.content_type || '' }));
  const app = appOf(raw, subject || '');
  const { data: m } = await sb.from('memberships').select('display_name').eq('tenant_id', ch.tenant_id).eq('user_id', ch.owner_user_id).maybeSingle();
  const who = m?.display_name || from;
  const text = `[Forwarded by ${who}${app ? ` from ${app}` : ' from a chat app'}. The original sender is named in the message below, not in the From line.]\n\n${raw.slice(0, 12_000) || '(no text)'}${attachments.length ? `\n\n[Attached: ${attachments.map((a) => a.name).join(', ')}]` : ''}`;
  try {
    const messageId = await ingestInbound({ tenantId: ch.tenant_id, channelKind: app || 'forward', channelId: ch.id, from, senderName: `${who} (forwarded)`, partyId: null, subject, text, externalId: e.id, raw: { forward: { by: ch.owner_user_id, app }, attachments } }, { enqueue: false });
    // a forward that carries files keeps them (a tech pack forwarded by hand is read like any other)
    if ((e.attachments || []).length) { try { const files = await receivedFiles(e.id, deadline); if (files.length) await storeAttachments(sb, ch.tenant_id, messageId, 'forward', files); } catch (err) { console.error('[resend-inbound] files', err instanceof Error ? err.message : err); } }
    await sb.rpc('q_send', { p_queue: 'merch_inbound', p_msg: { message_id: messageId, tenant_id: ch.tenant_id } });
  } catch (err) { if (!/duplicate key/i.test(err instanceof Error ? err.message : '')) throw err; }
  await sb.from('channels').update({ last_sync_at: new Date().toISOString(), error: null }).eq('id', ch.id);
  return NextResponse.json({ ok: true });
}
