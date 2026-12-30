// Inbound pipeline: a message from any channel becomes a record, is linked to a party and
// an order, classified into a stream, and handed to the agent, which captures any reported
// date and queues a reply at the stream's gate level.
import { agentActor } from '@/lib/agents/naming';
import { z } from 'zod';
import { supabaseAdmin } from '@/lib/supabase/server';
import { extract, recordUsage, LANG_NAMES } from '@/lib/llm';
import { runAgent } from './run';
import { findOrCreateThread, threadMessages } from '@/lib/threads';
import { latestBrief, briefForAgent, queueBrief } from './order-agent';
import { ALL_STREAMS, streamForTrack, type Track } from '@/lib/tracks';
import { fileAttachmentAsRecord, fileAttachmentOnOrder } from '@/lib/connectors/attachments';
import { readAttachments } from '@/lib/connectors/read-attachments';
import { plmOf } from '@/lib/connectors/plm';
import { recordKindOf, readableRecord } from '@/lib/records';
import { REPLY_RULES, SUPPLIER_REPLY_RULES, ATTACHED_RULES, RELAY_RULES, RELAY_UP_RULES } from '@/lib/assess';
import { openAgentDrafts, keepOneOpen } from '@/lib/open-draft';
import { hasLlm } from '@/lib/llm';

export type InboundInput = { tenantId: string; channelKind: string; channelId?: string | null; from: string; senderName?: string | null; partyId?: string | null; subject?: string | null; text: string; externalId?: string | null; raw?: unknown };

// Store the message and put it on the inbound queue (the minute worker drains it).
export async function ingestInbound(m: InboundInput, opts: { enqueue?: boolean } = {}) {
  const sb = supabaseAdmin();
  const threadId = await findOrCreateThread(sb, m.tenantId, m.partyId || null, null, m.channelKind, m.subject || null);
  await sb.from('threads').update({ last_message_at: new Date().toISOString() }).eq('id', threadId);
  const { data: msg, error } = await sb.from('messages').insert({ tenant_id: m.tenantId, thread_id: threadId, channel_id: m.channelId || null, direction: 'in', party_id: m.partyId || null, external_id: m.externalId || null, from_addr: m.from, sender_name: m.senderName || null, text: m.text, raw: { channel: m.channelKind, subject: m.subject || null, ...(typeof m.raw === 'object' && m.raw ? m.raw : {}) } }).select('id').single();
  if (error || !msg) throw new Error(error?.message || 'message insert failed');
  await recordUsage(m.tenantId, { messagesIn: 1 });
  if (opts.enqueue !== false) await sb.rpc('q_send', { p_queue: 'merch_inbound', p_msg: { message_id: msg.id, tenant_id: m.tenantId } });
  return msg.id;
}

const Parsed = z.object({
  lang: z.string().describe('ISO 639-1 code of the message language'),
  text_en: z.string().describe('faithful English rendering; identical to the original when it is English'),
  stream: z.string().describe(`the closest of: ${ALL_STREAMS.join(', ')}`),
  track: z.enum(['production', 'development', 'unsure']).describe('production: about a placed PO (WIP, QC, shipping, claims, amendments to an order). development: about a style before a PO (brief, tech pack, spec, swatch, lab dip, strike-off, proto, fit, size set, sample round, costing a new style). unsure when neither is clear.'),
  po_numbers: z.array(z.string()).describe('PO numbers mentioned, as written'),
  style_codes: z.array(z.string()).describe('style numbers or codes mentioned, as written (not PO numbers)'),
  party_hint: z.string().nullable().describe('the sender\'s company if stated or implied'),
  reported_dates: z.array(z.object({ milestone: z.enum(['fabric', 'labdip', 'fit', 'pp', 'cut', 'top', 'inline', 'final', 'exf', 'etd', 'eta']), kind: z.enum(['expected', 'actual']), date: z.string().describe('YYYY-MM-DD'), po: z.string().nullable() })).describe('milestone dates the sender states as fact'),
  asks: z.array(z.string()).describe('what the sender wants from us, one line each'),
});

// The reply run of a message whose first run failed on the model or ran out of time (review of 28 Dec 2026: the
// message was already marked read, so nothing tried again and the customer got no reply). Everything before the
// run is done once; only the run is repeated, from the brief it was given.
export type InboundRetry = { type: 'inbound_retry'; tenant_id: string; message_id: string; track: Track; customer_id: string | null; party_id: string | null; order_id: string | null; style_id: string | null; other_parties: string[]; brief: string; first_at: string };
export const RETRY_HOURS = 12;

export async function retryInbound(j: InboundRetry, deadlineAt?: number) {
  const sb = supabaseAdmin();
  const r = await runAgent({ tenantId: j.tenant_id, trigger: 'inbound', track: j.track, sourceMessageId: j.message_id, customerId: j.customer_id, deadlineAt, messages: [{ role: 'user', content: j.brief }] });
  if (r.error && r.errorKind) throw new Error(`inbound retry: ${r.error}`);
  if (j.party_id) await keepOneOpen(sb, j.tenant_id, j.party_id, j.order_id, j.order_id ? null : j.style_id);
  for (const pid of j.other_parties || []) await keepOneOpen(sb, j.tenant_id, pid, j.order_id, j.order_id ? null : j.style_id);
  return { drafts: r.drafts.length, error: r.error };
}

export async function processInbound(messageId: string, opts: { deadlineAt?: number } = {}) {
  const sb = supabaseAdmin();
  const { data: m } = await sb.from('messages').select('*').eq('id', messageId).single();
  if (!m || m.processed_at) return { skipped: true };
  const T = m.tenant_id as string;
  const [{ data: parties }, { data: orders }, { data: styles }, { data: tn }] = await Promise.all([
    sb.from('parties').select('id, name, short, kind, lang, channel_pref, meta').eq('tenant_id', T),
    sb.from('orders').select('id, po, customer_id, factory_id, mill_id, style_id').eq('tenant_id', T),
    sb.from('styles').select('id, code, season, customer_id, status').eq('tenant_id', T).not('status', 'in', '("dropped")').order('created_at', { ascending: false }),
    sb.from('tenants').select('settings, currency').eq('id', T).single(),
  ]);
  const devOn = !!(tn?.settings as { tracks?: { development?: boolean } } | null)?.tracks?.development;
  const names = (parties || []).map((p) => `${p.name}${p.short ? ` (${p.short})` : ''}`).join('; ');

  // a file's name often carries the PO or style code the message leaves out, so the reader is given the names
  const { data: attNames } = await sb.from('attachments').select('filename').eq('message_id', messageId);
  const { data: parsed, usage } = await extract(Parsed, `You read inbound messages for a garment merchandising team and extract facts. Known customers and suppliers: ${names || 'none'}. Known PO numbers: ${(orders || []).map((o) => o.po).join(', ') || 'none'}. Known style codes in development: ${(styles || []).slice(0, 80).map((x) => x.code).join(', ') || 'none'}. Today is ${new Date().toISOString().slice(0, 10)}. Dates must be YYYY-MM-DD; only include dates the sender states, never ones they ask for.`, `From: ${m.sender_name || ''} <${m.from_addr || ''}>\nSubject: ${(m.raw as { subject?: string })?.subject || ''}${(attNames || []).length ? `\nAttached files: ${(attNames || []).map((a) => a.filename).join(', ')}` : ''}\n\n${m.text}`);
  await recordUsage(T, { tokensIn: usage.tokensIn, tokensOut: usage.tokensOut, cost: usage.cost });

  // link party and order
  let partyId = m.party_id as string | null;
  if (!partyId && parsed?.party_hint) { const q = parsed.party_hint.toLowerCase(); partyId = (parties || []).find((p) => p.name.toLowerCase().includes(q) || (p.short || '').toLowerCase() === q)?.id || null; }
  if (!partyId && m.from_addr) { const dom = String(m.from_addr).split('@')[1]?.split('.')[0]?.toLowerCase(); if (dom && dom.length > 3) partyId = (parties || []).find((p) => p.name.toLowerCase().replace(/\s+/g, '').includes(dom))?.id || null; }
  // a PO number is unique per customer: when two customers share it, the sender's party decides, else no link
  const byPo = (x: string) => { const L = (orders || []).filter((o) => o.po === x); return L.length === 1 ? L[0] : L.find((o) => !!partyId && [o.customer_id, o.factory_id, o.mill_id].includes(partyId)) || null; };
  // A reference counts only when the message itself carries it: the reader is given the codes on file and can
  // hand one back that the sender never wrote.
  // a file's name counts too: a factory often sends a report with a bare subject and the code only in the file name
  const hay = `${(m.raw as { subject?: string })?.subject || ''}\n${m.text || ''}\n${(attNames || []).map((a) => String(a.filename || '').replace(/[_]+/g, ' ')).join('\n')}`.toLowerCase().replace(/\s+/g, ' ');
  const said = (x: string) => !!x && hay.includes(x.toLowerCase().replace(/\s+/g, ' '));
  // The mail conversation it came in on: a reply with no reference belongs to the PO or style of the message it
  // answers, never to whichever file of that customer was touched last.
  const rw = (m.raw || {}) as { gmail?: { thread_id?: string | null }; m365?: { conversation_id?: string | null } };
  const mailThread = rw.gmail?.thread_id || rw.m365?.conversation_id || null;
  type Prior = { id: string; direction: string; order_id: string | null; style_id: string | null; text: string | null; text_en: string | null };
  let prior: Prior[] = [];
  if (mailThread && /^[\w+/=.-]+$/.test(mailThread)) {
    const v = `"${mailThread}"`;
    const { data } = await sb.from('messages').select('id, direction, order_id, style_id, text, text_en').eq('tenant_id', T).neq('id', messageId).or(`raw->gmail->>thread_id.eq.${v},raw->sent->>threadId.eq.${v},raw->reply->>thread_id.eq.${v},raw->m365->>conversation_id.eq.${v}`).order('created_at', { ascending: false }).limit(8);
    prior = (data || []) as Prior[];
  }
  const inThread = prior.find((x) => x.order_id || x.style_id) || null;
  const answered = prior.find((x) => x.direction === 'out') || null;
  const po = parsed?.po_numbers.map((x) => x.replace(/^PO\s*#?/i, '').trim()).find((x) => said(x) && !!byPo(x)) || null;
  // a customer's code counts on that customer's styles; a factory, mill or lab writes about its customers' styles,
  // so from a supplier a code counts when exactly one style carries it (founder, 10 Dec 2026: a factory's proto
  // reports naming the style were left unfiled because the factory is not the style's customer)
  const senderKind = (parties || []).find((p) => p.id === partyId)?.kind || null;
  const fromSupplier = !!senderKind && !['brand', 'retailer', 'store', 'buying_office', 'trading'].includes(senderKind);
  const styleFor = (x: string) => { const L = (styles || []).filter((st) => st.code.toLowerCase() === x); return L.find((st) => !partyId || !st.customer_id || st.customer_id === partyId) || (fromSupplier && L.length === 1 ? L[0] : undefined); };
  const named = devOn ? (parsed?.style_codes || []).map((x) => x.trim().toLowerCase()).filter(said).map(styleFor).filter(Boolean) as NonNullable<typeof styles> : [];
  // a style already handed over lives on its PO: a message about it is production on that order
  const handed = !po && named.length === 1 && named[0].status === 'handed_over' ? (orders || []).find((o) => o.style_id === named[0].id) || null : null;
  const orderId = po ? byPo(po)!.id : handed ? handed.id : named.length ? null : (inThread?.order_id && (orders || []).some((o) => o.id === inThread.order_id) ? inThread.order_id : null);
  // which track: a matched PO is production; a matched style with no PO is development; otherwise the model's
  // reading, then the sender's default, then production. Development only when the company runs that track.
  const byThread = devOn && !orderId && !named.length && inThread?.style_id ? (styles || []).find((st) => st.id === inThread.style_id) || null : null;
  const styleHit = named[0] || byThread || null;
  // a message we answered may have carried several styles: the reply can be about any of them
  const { data: sib } = byThread && prior.length ? await sb.from('records').select('style_id').eq('tenant_id', T).in('source_message_id', prior.map((x) => x.id)) : { data: null };
  const others = [...new Set((sib || []).map((x) => x.style_id as string))].filter((id) => id !== byThread?.id).map((id) => (styles || []).find((st) => st.id === id)?.code).filter(Boolean);
  const why0 = named.length > 1 ? `it names ${named.map((x) => x.code).join(' and ')}, so check which one each point is about` : named.length ? 'the message names that code' : byThread ? 'it came in on the same mail conversation as our message below and names no code itself' : '';
  const why = others.length ? `${why0}; that conversation also covers ${others.join(', ')}, so read each of those styles and set every point of the sender against the style it belongs to` : why0;
  let track: Track = 'production';
  let unsure = false;
  if (orderId) track = 'production';
  else if (styleHit) track = 'development';
  else if (devOn && parsed?.track === 'development') track = 'development';
  else if (devOn && parsed?.track === 'unsure') {
    const { data: c } = m.from_addr ? await sb.from('contacts').select('track_default').eq('tenant_id', T).ilike('email', String(m.from_addr)).limit(1).maybeSingle() : { data: null };
    track = (c?.track_default as Track | null) || 'production'; unsure = true;
  }
  let styleId = styleHit?.id || null;
  // a PLM notification or an unknown sender on a known style: the style's customer is the party
  if (!partyId && styleHit?.customer_id) partyId = styleHit.customer_id;
  const stream = streamForTrack(parsed?.stream, track);
  await sb.from('messages').update({ lang: parsed?.lang || null, text_en: parsed?.text_en || null, stream, parsed: parsed ? { ...parsed, track_unsure: unsure } : null, party_id: partyId, order_id: orderId, style_id: styleId, track, processed_at: new Date().toISOString() }).eq('id', messageId);
  // once the party and PO (or style) are known, the message belongs in that file's thread for the party
  let threadId = m.thread_id as string | null;
  if (partyId) {
    const home = await findOrCreateThread(sb, T, partyId, orderId, (m.raw as { channel?: string })?.channel || null, (m.raw as { subject?: string })?.subject || null, { track, styleId: orderId ? null : styleId });
    if (home !== threadId) {
      await sb.from('messages').update({ thread_id: home }).eq('id', messageId);
      if (threadId) { const { count } = await sb.from('messages').select('id', { count: 'exact', head: true }).eq('thread_id', threadId); if (!count) await sb.from('threads').delete().eq('id', threadId); }
      threadId = home;
    }
    await sb.from('threads').update({ party_id: partyId, order_id: orderId, style_id: orderId ? null : styleId, track, track_unsure: unsure, last_message_at: new Date().toISOString() }).eq('id', threadId);
  } else if (threadId) await sb.from('threads').update({ track, track_unsure: unsure, style_id: styleId, last_message_at: new Date().toISOString() }).eq('id', threadId);
  // the order agent's brief carries the order's history, so only the last few messages of the thread come along
  const hasBrief = !!orderId && !!(await sb.from('agent_memory').select('id').eq('order_id', orderId).limit(1).maybeSingle()).data;
  const history = threadId ? (await threadMessages(sb, threadId)).filter((x) => x.id !== messageId).slice(hasBrief ? -3 : -8) : [];
  const party = (parties || []).find((p) => p.id === partyId);
  // attachments on a development message with a known style become records (read in the background)
  const { data: atts } = await sb.from('attachments').select('id, tenant_id, message_id, storage_path, filename, mime, bytes, sha256, record_id').eq('message_id', messageId);
  const filed: string[] = [];
  // a file a customer sends with no style we know is how most new styles arrive: open the style from it, as
  // "Start from a tech pack" does, so it is read, matched to a style on file where the code clearly agrees
  // (meta.file_on_match), assessed, and answered by lib/draft-record-job.ts. Small images are signatures and logos.
  const DOC_KINDS = ['tech_pack', 'spec', 'bom', 'brief'];
  const intakeKind = (a: { filename: string; bytes: number | null }) => { const k = recordKindOf(a.filename); return DOC_KINDS.includes(k) ? k : ['photo', 'scan'].includes(k) && (a.bytes || 0) >= 150_000 ? 'tech_pack' as const : null; };
  const isCustomer = !!party && ['brand', 'retailer', 'store', 'buying_office', 'trading'].includes(party.kind);
  const intake = track === 'development' && !styleId && !orderId && isCustomer ? (atts || []).filter((a) => !a.record_id && intakeKind(a)) : [];
  // One file, one style: a customer who sends two tech packs in one message has sent two styles. Each document gets
  // its own placeholder; two files that turn out to carry the same code are joined by the reading (file_on_match).
  const styleOfAtt = new Map<string, string>();
  let opened: string | null = null;
  for (const a of intake) {
    const code = `NEW-${Date.now().toString(36).slice(-4).toUpperCase()}${Math.random().toString(36).slice(2, 4).toUpperCase()}`;
    const { data: ns } = await sb.from('styles').insert({ tenant_id: T, code, status: 'brief', currency: (tn as { currency?: string } | null)?.currency || 'USD', customer_id: partyId, meta: { provisional: true, file_on_match: true, from_file: a.filename, from_message: messageId } }).select('id').single();
    if (!ns) continue;
    styleOfAtt.set(a.id as string, ns.id as string);
    await sb.rpc('ledger_append', { p_tenant: T, p_channel: (m.raw as { channel?: string })?.channel || 'Inbound', p_actor: await agentActor(sb, T), p_actor_user: null, p_counterparty: party?.name || null, p_stream: 'Design briefs', p_order: null, p_what: `Style opened from ${a.filename}, sent by ${party?.name}; code, name and season follow from the reading`, p_gate: 'AUTO · capture', p_gated: false, p_ref: { style_id: ns.id, message_id: messageId }, p_track: 'development', p_style: ns.id });
    if (!opened) {
      opened = styleId = ns.id as string;
      await sb.from('messages').update({ style_id: styleId }).eq('id', messageId);
      if (threadId) await sb.from('threads').update({ style_id: styleId }).eq('id', threadId).is('order_id', null);
    }
  }
  // files that will be read and assessed get their reply from the draft job once that is done, not now
  let reviewing = 0;
  if (track === 'development' && styleId) {
    const plm = plmOf(m.from_addr as string | null);
    for (const a of atts || []) { try { const kind = opened ? intakeKind(a) : recordKindOf(a.filename); if (opened && !kind) continue; await fileAttachmentAsRecord(sb, a, styleOfAtt.get(a.id as string) || styleId, { source: plm ? 'plm' : 'email', actor: plm || party?.name || m.sender_name || 'Inbound', sourceRef: plm ? `${plm} notification` : null, ...(opened && kind ? { kind } : {}) }); filed.push(a.filename); const rk = kind || recordKindOf(a.filename); if ([...DOC_KINDS, 'measurement_sheet'].includes(rk) && readableRecord(a.filename, rk) && hasLlm()) reviewing++; } catch (e) { console.error('[inbound] file attachment', a.filename, e instanceof Error ? e.message : String(e)); } }
  }
  const attNote = (atts || []).length ? `\nAttachments: ${(atts || []).map((a) => a.filename).join(', ')}${filed.length ? ` (filed on the style as records, being read; a person confirms them)` : styleId ? '' : orderId ? '' : ' (not filed: no style matched; a person can file them from the conversation)'}.` : '';
  await sb.rpc('ledger_append', { p_tenant: T, p_channel: (m.raw as { channel?: string })?.channel || 'Inbound', p_actor: party?.name || m.sender_name || m.from_addr || 'Unknown sender', p_actor_user: null, p_counterparty: null, p_stream: stream, p_order: orderId, p_what: `Inbound${unsure ? ' (track unsure)' : ''}: ${(parsed?.text_en || m.text).slice(0, 140)}`, p_gate: 'Logged', p_gated: false, p_ref: { message_id: messageId }, p_track: track, p_style: styleId });

  // one open reply per conversation: a reply still waiting for approval is rewritten, never joined by a second
  const supplier = !!party && !['brand', 'retailer', 'store', 'buying_office'].includes(party.kind) && !(styleHit?.customer_id && styleHit.customer_id === party.id);
  const openDr = partyId ? (await openAgentDrafts(sb, T, partyId, orderId, orderId ? null : styleId))[0] || null : null;
  const openNote = openDr ? `A reply of ours to them is still waiting for approval (Q-${openDr.seq}, "${openDr.title}"). Do not write a second message: queue_draft rewrites that same draft, so write the complete message as it should go now, covering their earlier messages and this one, and drop whatever this message settles. The waiting text:\n---\n${String(openDr.body_en || openDr.body).slice(0, 2500)}\n---\n` : '';
  // a reply of ours to ANOTHER party on the same style or PO, still waiting, may be overtaken by this message
  // (founder, 10 Dec 2026: a hold to the factory went out after the customer had settled the point)
  let waitQ = sb.from('drafts').select('id, seq, title, body, body_en, party_id, parties(name)').eq('tenant_id', T).in('status', ['queued', 'escalated']).not('agent_id', 'is', null);
  waitQ = orderId ? waitQ.eq('order_id', orderId) : styleId ? waitQ.eq('style_id', styleId).is('order_id', null) : waitQ.eq('id', '00000000-0000-0000-0000-000000000000');
  if (partyId) waitQ = waitQ.neq('party_id', partyId);
  const { data: otherDr } = await waitQ.order('created_at', { ascending: false }).limit(4);
  const otherNote = (otherDr || []).length ? `\nOther replies of ours on this ${orderId ? 'PO' : 'style'} are still waiting for approval, written before this message arrived:\n${(otherDr || []).map((d) => `Q-${d.seq} to ${(d.parties as unknown as { name: string } | null)?.name || 'another party'} ("${d.title}"):\n---\n${String(d.body_en || d.body).slice(0, 1500)}\n---`).join('\n')}\nRead each against this message. Where this message settles, changes or contradicts what one says (an answer it is still waiting for, a hold that is no longer needed, a date or value now different), rewrite it with queue_draft to that same party and style or PO: that rewrites the waiting draft in place. Write it complete as it should go now, under the same rules as before. Leave a waiting draft alone when this message does not touch it.\n` : '';
  // hand to the agent: capture dates, draft the reply; on production it reads the order agent's brief first
  const ob = orderId && track !== 'development' ? briefForAgent(await latestBrief(sb, orderId)) : null;
  const brief0 = track === 'development' ? `An inbound message arrived on the DEVELOPMENT track and was logged${styleHit ? ` against style ${styleHit.code} (${why})` : ' with no style matched'}. Handle it:
1. Think before you draft: work out which style this message is about. Read the style with get_style and set what the sender writes beside its record, its open questions and our message they are answering. If their points do not fit (they answer questions we did not ask on this style, or name parts its tech pack does not have), it is about another style: look at this customer's other styles with search_styles and get_style and find the one whose open questions they answer. When another style clearly fits, work and draft against that one and say in the draft's impact line that the message was filed on the wrong style. When you cannot tell which style it is about, answer none of the points: queue a two-line reply that thanks them and asks which style their answers are for, and say why in the impact line. If a tech pack, brief, swatch, lab dip, strike-off or sample is mentioned, say what the record shows about it. Do not record any decision: approvals and rejections are a person's action.
2. Queue one reply with queue_draft on stream "${stream}"${styleHit ? ` with style "${styleHit.code}"` : ''} to the sender${party ? ` (${party.name})` : ''}, in ${LANG_NAMES[parsed?.lang || 'en'] || 'their language'} with body_en, answering their asks from the record. ${supplier ? `They are a supplier: follow these rules exactly:\n${SUPPLIER_REPLY_RULES}` : `When they answer or agree points we raised, follow these rules exactly:\n${REPLY_RULES}`}
${openNote}${otherNote} Price, a sample approval, a promised sample date and anything not on the record need a person: say so in the draft's impact and do not promise it.
3. Reply here with two lines: what you found on the record, and the draft refs.

${history.length ? `Earlier in this conversation (oldest first):\n${history.map((h) => `${h.received_at.slice(0, 10)} ${h.direction === 'in' ? (h.sender_name || 'them') : 'us'}: ${(h.text_en || h.text).slice(0, 400)}`).join('\n')}\n\n` : ''}${answered ? `Our message they are answering (the same mail conversation):\n---\n${(answered.text_en || answered.text || '').slice(0, 3500)}\n---\n\n` : ''}Message from ${m.sender_name || m.from_addr || 'unknown'}${party ? ` at ${party.name}` : ''} via ${(m.raw as { channel?: string })?.channel || 'channel'}:
---
${m.text}
---
English rendering: ${parsed?.text_en || m.text}
Extracted: style ${styleHit?.code || (parsed?.style_codes || []).join(', ') || 'none matched'}; asks ${JSON.stringify(parsed?.asks || [])}.${attNote}` : `An inbound message arrived and was logged. Handle it:
1. If it states a milestone date as fact for a known PO, record it with set_milestone (expected for a promised date, actual for a completed step).
2. If it reports an ESG or compliance figure or confirmation for a stated period (energy, water, effluent, chemicals, waste, emissions, wages, accidents, audits, certificates), look it up with get_compliance and, if a matching open task exists, record it with record_compliance_value. A person checks it.
3. Queue one reply with queue_draft on stream "${stream}" to the sender${party ? ` (${party.name})` : ''}, in ${LANG_NAMES[parsed?.lang || 'en'] || 'their language'} with body_en, answering their asks from the record. If something needs a decision by a person (price, quantity, promised date, claim), say so in the draft's impact and do not promise it.${otherNote}
4. Reply here with two lines: what you recorded, and the draft ref.

${history.length ? `Earlier in this conversation (oldest first):\n${history.map((h) => `${h.received_at.slice(0, 10)} ${h.direction === 'in' ? (h.sender_name || 'them') : 'us'}: ${(h.text_en || h.text).slice(0, 400)}`).join('\n')}\n\n` : ''}Message from ${m.sender_name || m.from_addr || 'unknown'}${party ? ` at ${party.name}` : ''} via ${(m.raw as { channel?: string })?.channel || 'channel'}:
---
${m.text}
---
English rendering: ${parsed?.text_en || m.text}
Extracted: PO ${po || 'none matched'}; reported dates ${JSON.stringify(parsed?.reported_dates || [])}; asks ${JSON.stringify(parsed?.asks || [])}.${attNote}${ob ? `\n\nThe order agent's brief for PO ${po} (version ${ob.version}, ${ob.updated}): ${JSON.stringify(ob)}\nIt is the current record of the order: answer from it, and call get_order or get_messages only for what it lacks.` : ''}`;
  // the customer this message is about: the order's, else the style's, else the sender when the sender is a customer
  const customerId = (orderId ? (orders || []).find((o) => o.id === orderId)?.customer_id : null) || styleHit?.customer_id || (party && ['brand', 'retailer', 'store', 'buying_office', 'trading'].includes(party.kind) ? party.id : null) || null;
  // the reply waits for the reading: one draft, written from the assessed document (lib/draft-record-job.ts)
  // one message, one reply: when the agent answers now, the draft job that runs as other files are read stands down
  if (!reviewing && filed.length) await sb.from('messages').update({ auto_draft_at: new Date().toISOString() }).eq('id', messageId).is('auto_draft_at', null);
  if (reviewing) return { messageId, partyId, orderId, styleId, track, stream, drafts: [], summary: `${reviewing} file${reviewing === 1 ? '' : 's'} being read; the reply is drafted once assessed`, error: undefined };
  // a file that is not filed and read as a record is copied out for the agent, so it answers from what the file says
  const got = (atts || []).some((a) => !filed.includes(a.filename)) ? await readAttachments(sb, T, messageId) : { note: '', read: [] };
  // on a PO the file is kept with the order, with what it says; a sample review goes on the one round still waiting
  let onPo = '';
  if (orderId && track !== 'development') {
    const ord = (orders || []).find((o) => o.id === orderId)!;
    const { data: open } = await sb.from('samples').select('id').eq('tenant_id', T).eq('order_id', orderId).is('decision', null);
    const kept: string[] = [];
    for (const a of (atts || []).filter((x) => !x.record_id)) {
      try { await fileAttachmentOnOrder(sb, a, { id: ord.id, po: ord.po }, { actor: party?.name || m.sender_name || 'Inbound', stream, read: got.read.find((f) => f.filename === a.filename) || null, sampleId: recordKindOf(a.filename) === 'fit_comment' && (open || []).length === 1 ? open![0].id as string : null }); kept.push(a.filename); }
      catch (e) { console.error('[inbound] file on PO', a.filename, e instanceof Error ? e.message : String(e)); }
    }
    if (kept.length) onPo = `\nKept on PO ${ord.po} as ${kept.length === 1 ? 'a file' : 'files'} of the order: ${kept.join(', ')}. Do not tell the approver it is not filed.`;
  }
  const reading = got.note;
  // a customer's decision is no use until the supplier who acts on it has it
  const isSupplier = !!party && ['factory', 'mill', 'fibre', 'trim', 'lab', 'forwarder'].includes(party.kind);
  const relay = !(orderId || styleId) ? '' : isCustomer ? `\n\n${RELAY_RULES}` : isSupplier ? `\n\n${RELAY_UP_RULES}` : '';
  const brief = reading ? `${brief0}${reading}${onPo}\n\n${ATTACHED_RULES}${relay}` : `${brief0}${onPo}${relay}`;
  const r = await runAgent({ tenantId: T, trigger: 'inbound', track, sourceMessageId: messageId, customerId, deadlineAt: opts.deadlineAt, messages: [{ role: 'user', content: brief }] });
  const otherIds = [...new Set((otherDr || []).map((d) => d.party_id as string).filter(Boolean))];
  // the model did not answer (key, credit, busy, down) or the job ran out of time: the run is tried again by the drain
  if (r.error && r.errorKind) await sb.rpc('q_send', { p_queue: 'merch_agent_runs', p_msg: { type: 'inbound_retry', tenant_id: T, message_id: messageId, track, customer_id: customerId, party_id: partyId, order_id: orderId, style_id: styleId, other_parties: otherIds, brief, first_at: new Date().toISOString() } satisfies InboundRetry });
  if (partyId) await keepOneOpen(sb, T, partyId, orderId, orderId ? null : styleId);
  for (const pid of otherIds) await keepOneOpen(sb, T, pid, orderId, orderId ? null : styleId);
  if (track !== 'development') await queueBrief(sb, T, orderId, 'message');
  return { messageId, partyId, orderId, styleId, track, stream, drafts: r.drafts, summary: r.text, error: r.error };
}
