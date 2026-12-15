'use server';
import { suggestCc, ccFields } from '@/lib/cc-suggest';
// Costing, Stage B (docs/costing.md): a factory's confirmed costing file becomes a quote sheet beside ours; a
// person prepares the quote to the customer from our confirmed costing, an owner or manager approves it, and only
// then is ONE gated draft queued to the style's customer with the quote as a PDF (and JSON when ticked). Nothing
// is sent from here: the draft waits in the approval queue, on a stream capped at L1. The agent has no part in
// any of it. Ledger rows carry no cost, margin or price.
import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { getTranslations } from 'next-intl/server';
import { requireTenant } from '@/lib/tenant';
import { supabaseServer, supabaseAdmin } from '@/lib/supabase/server';
import { recordUsage, translate, hasLlm } from '@/lib/llm';
import { gateOf } from '@/lib/agents/tools';
import { loadPack, packRoute } from '@/lib/pack-load';
import { capFor, mb } from '@/lib/connectors/mime';
import { getStyle } from '@/lib/styles';
import { num, styleRecords, costingVersions } from '@/lib/records';
import { signOff, greet } from '@/lib/agents/signoff';
import { quoteJson, jsonBytes } from '@/lib/exchange-json';
import { quotePdf, priceText } from '@/lib/quote-pdf';
import { buildUp } from '@/lib/costing/calc';
import { fromCosting } from '@/lib/costing/quote';
import { COSTING_ROLES, RULES_ROLES, allSheets, askedTargets, counterBasis, quoteLines, quoteTotals, sheetLines } from '@/lib/costing/load';
import { counterPoints, counterText, relevant } from '@/lib/costing/market';
import { marketSeries } from '@/lib/costing/market-db';
import { listMaterials } from '@/lib/samples';
import { feedLibrary, listCm, proposeCm } from '@/lib/costing/library-db';

const STREAM = 'Costing and quotes';
type Me = Awaited<ReturnType<typeof requireTenant>>;
const who = (me: Me) => me.membership.display_name || me.user.email || 'member';
const clean = (v: FormDataEntryValue | null, max = 200) => String(v || '').trim().slice(0, max) || null;
const uuid = (v: FormDataEntryValue | null) => (/^[0-9a-f-]{36}$/i.test(String(v || '')) ? String(v) : null);
const day = (v: FormDataEntryValue | null) => (/^\d{4}-\d{2}-\d{2}$/.test(String(v || '')) ? String(v) : null);

async function guard(form: FormData, roles = COSTING_ROLES) {
  const slug = String(form.get('tenant')), styleId = String(form.get('style'));
  const me = await requireTenant(slug), t = await getTranslations('costing');
  const style = `/app/${slug}/styles/${styleId}`, path = `${style}/costing/review`;
  const back = (q: Record<string, string>): never => redirect(`${path}?${new URLSearchParams(q)}`);
  if (!COSTING_ROLES.includes(me.membership.role) || me.membership.id === 'admin') redirect(`${style}?${new URLSearchParams({ error: t('noAccess') })}`);
  if (!roles.includes(me.membership.role)) back({ error: t('quote.approveRole') });
  const sb = await supabaseServer();
  const s = await getStyle(me.tenant.id, styleId, sb);
  if (!s) redirect(`/app/${slug}/styles`);
  return { slug, styleId, me, t, sb, s: s!, path, back, T: me.tenant.id };
}
async function ledger(me: Me, sb: Awaited<ReturnType<typeof supabaseServer>>, styleId: string, what: string, ref: Record<string, unknown>, party: string | null = null) {
  await sb.rpc('ledger_append', { p_tenant: me.tenant.id, p_channel: 'Console', p_actor: who(me), p_actor_user: me.user.id, p_counterparty: party, p_stream: STREAM, p_order: null, p_what: what, p_gate: 'PERSON', p_gated: true, p_ref: ref, p_track: 'development', p_style: styleId });
}

/** A factory's confirmed costing file, set beside ours as that factory's quote. */
export async function addFactoryQuote(form: FormData) {
  const { me, t, sb, s, styleId, path, back, T } = await guard(form);
  const recordId = uuid(form.get('record')), partyId = uuid(form.get('party'));
  const rec = costingVersions(await styleRecords(sb, T, styleId)).find((r) => r.id === recordId);
  if (!rec?.parsed) back({ error: t('fq.noFile') });
  const { data: party } = partyId ? await sb.from('parties').select('id, name').eq('tenant_id', T).eq('id', partyId).is('archived_at', null).maybeSingle() : { data: null };
  if (!party) back({ error: t('fq.noParty') });
  const q = fromCosting(rec!.parsed!);
  if (q.totals.price == null && !q.lines.length) back({ error: t('fq.empty') });
  const { data: prior } = await sb.from('cost_sheets').select('id, version, status, record_id').eq('tenant_id', T).eq('style_id', styleId).eq('kind', 'factory_quote').eq('party_id', party!.id).order('version', { ascending: false });
  if ((prior || []).some((p) => p.record_id === rec!.id && p.status !== 'superseded')) back({ error: t('fq.already') });
  const version = ((prior || [])[0]?.version || 0) + 1;
  const { data: sheet, error } = await sb.from('cost_sheets').insert({ tenant_id: T, style_id: styleId, kind: 'factory_quote', party_id: party!.id, version, currency: q.currency || 'USD', incoterm: q.incoterm, quantity: q.quantity, source: 'record', record_id: rec!.id, label: rec!.parsed!.version_label?.slice(0, 60) || null, created_by: me.user.id, created_by_name: who(me) }).select('id').single();
  if (error || !sheet) return back({ error: error?.message || 'failed' });
  if (q.lines.length) { const { error: e2 } = await sb.from('cost_lines').insert(q.lines.map((l, i) => ({ tenant_id: T, sheet_id: sheet.id, pos: i, grp: l.grp, item: l.item, consumption: l.consumption, unit: l.unit, unit_price: l.unit_price, amount: l.amount, source: 'quote', note: l.note ? l.note.slice(0, 300) : null }))); if (e2) back({ error: e2.message }); }
  const { error: e3 } = await sb.from('cost_sheets').update({ status: 'confirmed', totals: q.totals, confirmed_at: new Date().toISOString(), confirmed_by: me.user.id, confirmed_by_name: who(me) }).eq('id', sheet.id);
  if (e3) back({ error: e3.message });
  const old = (prior || []).filter((p) => p.status === 'confirmed').map((p) => p.id);
  if (old.length) await sb.from('cost_sheets').update({ status: 'superseded' }).in('id', old);
  // the material prices the factory stated go on the library, and its CM for this category is worked out again
  try {
    const admin = supabaseAdmin();
    await feedLibrary(admin, T, s.customer?.id || null, q.lines.filter((l) => l.unit_price != null && l.unit_price > 0).map((l) => ({ group: l.grp, item: l.item, price: l.unit_price!, currency: q.currency || 'USD', unit: l.unit, party_id: party!.id, party_name: party!.name, source: 'factory_quote' as const, style_id: styleId, sheet_id: sheet.id })), who(me));
    await proposeCm(admin, T, party!.id);
  } catch (e) { console.error('[library] quote feed failed', e instanceof Error ? e.message : e); }
  await ledger(me, sb, styleId, `quote from ${party!.name} set beside our costing (costing file v${rec!.version}, ${q.lines.length} lines)`, { cost_sheet_id: sheet.id, record_id: rec!.id }, party!.name);
  revalidatePath(path);
  back({ added: '1' });
}

/** Take a factory's quote, or a quote to the customer that is not going out, off the review. The sheet is kept. */
export async function setAsideSheet(form: FormData) {
  const { me, sb, styleId, path, back, T } = await guard(form);
  const { data: sh } = await sb.from('cost_sheets').select('id, kind, version, status, party:parties!cost_sheets_party_id_fkey(name)').eq('tenant_id', T).eq('style_id', styleId).eq('id', uuid(form.get('sheet')) || '').maybeSingle();
  if (!sh || sh.kind === 'internal' || sh.status === 'superseded' || sh.status === 'draft') back({ error: 'not found' });
  if (sh!.status === 'approved' && !RULES_ROLES.includes(me.membership.role)) back({ error: (await getTranslations('costing'))('quote.approveRole') });
  const { error } = await sb.from('cost_sheets').update({ status: 'superseded' }).eq('id', sh!.id);
  if (error) back({ error: error.message });
  const name = (sh!.party as unknown as { name?: string } | null)?.name || null;
  await ledger(me, sb, styleId, sh!.kind === 'factory_quote' ? `quote from ${name || 'a factory'} set aside` : `quote to the customer v${sh!.version} set aside`, { cost_sheet_id: sh!.id }, name);
  revalidatePath(path);
  back({ saved: '1' });
}

/** The quote to the customer, prepared from our confirmed costing: a price and its terms, for an owner or manager to approve. */
export async function prepareQuote(form: FormData) {
  const { me, t, sb, s, styleId, path, back, T } = await guard(form);
  if (!s.customer) back({ error: t('quote.noCustomer') });
  const sheets = await allSheets(sb, T, styleId);
  const basis = sheets.find((x) => x.kind === 'internal' && (x.status === 'confirmed' || x.status === 'approved'));
  if (!basis) back({ error: t('quote.noBasis') });
  const price = num(String(form.get('price') ?? ''));
  if (price == null || price <= 0) back({ error: t('quote.noPrice') });
  const qn = num(String(form.get('quantity') ?? '')), quantity = qn != null && qn > 0 ? Math.round(qn) : basis!.quantity;
  const lines = await sheetLines(sb, T, basis!.id);
  const b = buildUp(lines, basis!.rules, { qty: quantity, price: price! });
  const totals = { price, cost: b.cost, margin_pct: b.at?.margin_pct ?? null, valid_until: day(form.get('valid_until')), lead_time: clean(form.get('lead_time'), 120), payment: clean(form.get('payment'), 160), basis_version: basis!.version };
  const mine = sheets.filter((x) => x.kind === 'customer_quote');
  const version = (mine[0]?.version || 0) + 1, now = new Date().toISOString();
  const { data: sheet, error } = await sb.from('cost_sheets').insert({ tenant_id: T, style_id: styleId, kind: 'customer_quote', party_id: s.customer!.id, version, status: 'confirmed', currency: basis!.currency, incoterm: clean(form.get('incoterm'), 12) || basis!.incoterm, quantity, rules: basis!.rules, totals, source: 'manual', basis_sheet_id: basis!.id, note: clean(form.get('note'), 1000), created_by: me.user.id, created_by_name: who(me), confirmed_at: now, confirmed_by: me.user.id, confirmed_by_name: who(me) }).select('id').single();
  if (error || !sheet) return back({ error: error?.message || 'failed' });
  const old = mine.filter((x) => x.status === 'confirmed').map((x) => x.id);
  if (old.length) await sb.from('cost_sheets').update({ status: 'superseded' }).in('id', old);
  await ledger(me, sb, styleId, `quote to the customer v${version} prepared from costing v${basis!.version}, waiting for approval`, { cost_sheet_id: sheet.id }, s.customer!.name);
  revalidatePath(path);
  back({ prepared: '1' });
}

/** An owner or manager approves the quote. The database refuses anyone else. */
export async function approveQuote(form: FormData) {
  const { me, sb, s, styleId, path, back, T } = await guard(form, RULES_ROLES);
  const { data: sh } = await sb.from('cost_sheets').select('id, version, status').eq('tenant_id', T).eq('style_id', styleId).eq('kind', 'customer_quote').eq('id', uuid(form.get('sheet')) || '').maybeSingle();
  if (!sh || sh.status !== 'confirmed') back({ error: 'not found' });
  const { error } = await sb.from('cost_sheets').update({ status: 'approved', approved_at: new Date().toISOString(), approved_by: me.user.id, approved_by_name: who(me) }).eq('id', sh!.id);
  if (error) back({ error: error.message });
  await sb.from('cost_sheets').update({ status: 'superseded' }).eq('tenant_id', T).eq('style_id', styleId).eq('kind', 'customer_quote').eq('status', 'approved').neq('id', sh!.id);
  await ledger(me, sb, styleId, `quote to the customer v${sh!.version} approved`, { cost_sheet_id: sh!.id }, s.customer?.name || null);
  revalidatePath(path);
  back({ approved: '1' });
}

/** ONE gated draft of the approved quote to the style's customer, with the quote as a PDF. */
export async function draftQuote(form: FormData) {
  const { slug, me, t, sb, s, styleId, back, T } = await guard(form);
  const admin = supabaseAdmin();
  const sheet = (await allSheets(sb, T, styleId)).find((x) => x.id === uuid(form.get('sheet')) && x.kind === 'customer_quote');
  if (!sheet || sheet.status !== 'approved') back({ error: t('quote.notApproved') });
  const q = quoteTotals(sheet!);
  if (q.price == null) back({ error: t('quote.noPrice') });
  const { data: party } = s.customer ? await sb.from('parties').select('id, name, lang').eq('tenant_id', T).eq('id', s.customer.id).is('archived_at', null).maybeSingle() : { data: null };
  if (!party) back({ error: t('quote.noCustomer') });
  const today = new Date().toLocaleDateString('en-GB', { timeZone: me.tenant.tz, day: '2-digit', month: 'short', year: 'numeric' });
  const ref = `${s.code}-Q${sheet!.version}`, safe = ref.replace(/[^A-Za-z0-9._-]+/g, '-');
  const d = { code: s.code, name: s.name, season: s.season || null, currency: sheet!.currency, price: q.price!, quantity: sheet!.quantity, incoterm: sheet!.incoterm, notes: sheet!.note, preparedBy: sheet!.created_by_name || who(me) };

  const put = async (buf: Buffer, ext: string, mime: string) => {
    const key = `${T}/${styleId}/packs/${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
    const { error } = await admin.storage.from('merch-development').upload(key, buf, { contentType: mime });
    if (error) throw new Error(error.message);
    return { path: key, filename: `${safe}-quote.${ext}`, bytes: buf.length, mime };
  };
  const made: Awaited<ReturnType<typeof put>>[] = [];
  const undo = async () => { if (made.length) await admin.storage.from('merch-development').remove(made.map((m) => m.path)); };
  try {
    made.push(await put(await quotePdf({ ...d, company: me.tenant.name, customer: party!.name, ref, date: today, leadTime: q.lead_time, validUntil: q.valid_until, payment: q.payment, approvedBy: sheet!.approved_by_name }), 'pdf', 'application/pdf'));
    if (form.get('json')) made.push(await put(jsonBytes(quoteJson({ ...d, quote_ref: ref, date: new Date().toISOString().slice(0, 10), lead_time: q.lead_time, valid_until: q.valid_until, payment: q.payment }, { from: me.tenant.name, to: party!.name, generated_at: new Date().toISOString(), files: [{ filename: made[0].filename, role: 'quote_pdf' }] })), 'json', 'application/json'));
  } catch (e) { console.error('[quote] file failed', e instanceof Error ? e.message : e); await undo(); return back({ error: t('quote.fileFailed') }); }

  // the customer's latest message on this style: the quote goes out in that conversation, else as new mail
  const { data: last } = await admin.from('messages').select('id, channel_id, contact_id').eq('tenant_id', T).eq('direction', 'in').eq('party_id', party!.id).eq('style_id', styleId).not('channel_id', 'is', null).order('created_at', { ascending: false }).limit(1).maybeSingle();
  const route = last ? null : await packRoute(admin, T, me.user.id, party!.id, STREAM);
  // new mail goes to the person who handles this subject; a reply greets the person who wrote last
  const lastFrom = (last?.contact_id as string | null | undefined) || null;
  const { data: contact } = route?.contactId || lastFrom
    ? await admin.from('contacts').select('id, name').eq('tenant_id', T).eq('id', (route?.contactId || lastFrom) as string).maybeSingle()
    : await admin.from('contacts').select('id, name').eq('tenant_id', T).eq('party_id', party!.id).order('is_primary', { ascending: false }).limit(1).maybeSingle();
  const { data: box } = last ? await admin.from('channels').select('kind').eq('id', last.channel_id).maybeSingle() : { data: route?.box || null };
  const size = made.reduce((n, f) => n + f.bytes, 0), cap = capFor(box?.kind);
  if (size > cap) { await undo(); back({ error: t('quote.tooBig', { size: mb(size), cap: mb(cap) }) }); }

  const english = [
    `Please find attached our price quote ${ref} for style ${s.code}${s.name ? ` ${s.name}` : ''}.`,
    '',
    `Price per piece: ${priceText(sheet!.currency, q.price!)}${sheet!.incoterm ? ` ${sheet!.incoterm}` : ''}`,
    sheet!.quantity != null ? `Quantity: ${sheet!.quantity.toLocaleString('en-GB')} pieces` : '',
    q.lead_time ? `Lead time: ${q.lead_time}` : '',
    q.payment ? `Payment: ${q.payment}` : '',
    q.valid_until ? `Valid until: ${q.valid_until}` : '',
    sheet!.note ? `\n${sheet!.note}` : '',
    '',
    'The quote is for the style as specified. A change to the specification, the materials or the quantity may change the price. Please tell us how you would like to proceed.',
  ].filter((l, i, a) => !(l === '' && (i === 0 || a[i - 1] === ''))).join('\n');
  const sig = { agent: '', signer: me.membership.display_name || null, company: me.tenant.name };
  const lang = (party!.lang || 'en').slice(0, 5);
  let text = english;
  if (lang !== 'en' && (hasLlm() || process.env.DEEPSEEK_API_KEY)) {
    try { const r = await translate(english, lang, 'en'); await recordUsage(T, { tokensIn: r.usage.tokensIn, tokensOut: r.usage.tokensOut, cost: r.usage.cost }, 'pack'); text = r.text; }
    catch (e) { console.error('[quote] translation failed', e instanceof Error ? e.message : e); }
  }
  const body = greet(signOff(text, sig), contact?.name || null), body_en = greet(signOff(english, sig), contact?.name || null);
  const g = await gateOf(T, 'development', STREAM);
  const names = made.map((m) => m.filename);
  const impact = `A price offer to ${party!.name}, approved by ${sheet!.approved_by_name || 'an owner or manager'}. ${names.length} file${names.length === 1 ? '' : 's'} attached (${mb(size)}): ${names.join(', ')}. The quote file is fixed when drafted: an edit to the message does not change it, so the price in the message and in the file must stay the same. ${last ? 'It goes out as a reply in the conversation the customer last wrote in on this style.' : !route?.box ? 'No mailbox is connected for the person who drafted it, so it will wait after approval.' : !route?.to ? 'The customer has no email address on file, so it will wait after approval.' : 'The customer has not written on this style, so it goes as new mail.'}`;
  const { data: dr, error } = await admin.from('drafts').insert({ ...ccFields(await suggestCc(admin, T, { partyId: party!.id, stream: STREAM, styleId, sourceMessageId: last?.id || null, to: route?.to || null, toContactId: contact?.id || null, from: route?.box?.account || null })), tenant_id: T, role: 'merchandiser', priority: 2, stream: STREAM, track: 'development', style_id: styleId, party_id: party!.id, contact_id: contact?.id || null, source_message_id: last?.id || null, title: `${s.code}: price quote ${ref}`, impact, body, body_en, lang: text === english ? 'en' : lang, gate_level: g.level, channel_id: route?.box && route.to ? route.box.id : null, to_addr: route?.box && route.to ? route.to : null }).select('id, seq').single();
  if (error || !dr) { await undo(); return back({ error: error?.message || 'draft failed' }); }
  const { error: fe } = await admin.from('draft_attachments').insert(made.map((m) => ({ tenant_id: T, draft_id: dr.id, record_id: null, storage_path: m.path, mime: m.mime, filename: m.filename, bytes: m.bytes })));
  if (fe) { await admin.from('drafts').delete().eq('id', dr.id); await undo(); return back({ error: fe.message }); }
  await sb.rpc('ledger_append', { p_tenant: T, p_channel: 'Console', p_actor: who(me), p_actor_user: me.user.id, p_counterparty: party!.name, p_stream: STREAM, p_order: null, p_what: `Draft Q-${dr.seq}: price quote ${ref} to the customer, approved by ${sheet!.approved_by_name || 'an owner or manager'}`, p_gate: `L${g.level}${g.locked != null ? ' · capped' : ''}`, p_gated: true, p_ref: { draft_id: dr.id, cost_sheet_id: sheet!.id, files: names }, p_track: 'development', p_style: styleId });
  redirect(`/app/${slug}/queue?drafted=${dr.seq}#q-${dr.seq}`);
}

const RFQ_KINDS = ['factory', 'trading'], RFQ_MAX = 8;
/** A request for a quote: ONE gated draft per factory ticked, each stating our target price to the factory (always;
 *  founder, 14 Dec 2026), never the customer's target, our cost or our margin, with the confirmed tech pack file. */
export async function draftRfq(form: FormData) {
  const { slug, me, t, sb, s, styleId, back, T } = await guard(form);
  const admin = supabaseAdmin();
  const ids = [...new Set(form.getAll('to').map((v) => uuid(v)).filter(Boolean) as string[])].slice(0, RFQ_MAX);
  if (!ids.length) back({ error: t('rfq.noTo') });
  const target = num(String(form.get('target') ?? ''));
  if (target == null || target <= 0) back({ error: t('rfq.noTarget') });
  const { data: found } = await sb.from('parties').select('id, name, kind, lang').eq('tenant_id', T).in('id', ids).in('kind', RFQ_KINDS).is('archived_at', null);
  const parties = ((found || []) as { id: string; name: string; kind: string; lang: string | null }[]).filter((p) => p.id !== s.customer?.id);
  if (!parties.length) back({ error: t('rfq.noTo') });
  const basis = (await allSheets(sb, T, styleId)).find((x) => x.kind === 'internal');
  const cur = basis?.currency || s.currency;
  const qn = num(String(form.get('quantity') ?? '')), quantity = qn != null && qn > 0 ? Math.round(qn) : null;
  const incoterm = clean(form.get('incoterm'), 12), delivery = day(form.get('delivery')), replyBy = day(form.get('reply_by')), note = clean(form.get('note'), 1000);
  // the confirmed tech pack file, read as the person: their access decides what they may send
  const L = form.get('pack') ? await loadPack(sb, T, styleId, null, false) : null;
  const file = L?.files.find((f) => f.kind === 'tech_pack' && f.id === L.recordId) || null;

  const english = [
    `Please send us your price for style ${s.code}${s.name ? ` ${s.name}` : ''}${s.season ? ` (${s.season})` : ''}.`,
    '',
    quantity != null ? `Quantity: ${quantity.toLocaleString('en-GB')} pieces` : '',
    delivery ? `Delivery: ${delivery}` : '',
    incoterm ? `Terms: ${incoterm}` : '',
    `Our target price: ${priceText(cur, target!)} per piece${incoterm ? ` ${incoterm}` : ''}`,
    '',
    'Please give your price per piece with its breakdown (fabric, trims, CM, packing, testing, freight, overhead and profit), your minimum order, your lead time and how long the price holds.',
    'If you cannot meet the target, tell us the price you can offer and what would bring it down.',
    replyBy ? `Please reply by ${replyBy}.` : '',
    note ? `\n${note}` : '',
    file ? `\nThe tech pack${L?.version ? ` v${L.version}` : ''} is attached.` : '',
  ].filter((l, i, a) => !(l === '' && (i === 0 || a[i - 1] === ''))).join('\n').trim();
  const sig = { agent: '', signer: me.membership.display_name || null, company: me.tenant.name };
  const g = await gateOf(T, 'development', STREAM);
  const tr = new Map<string, string>();
  let first: number | null = null;
  for (const party of parties) {
    const route = await packRoute(admin, T, me.user.id, party.id, STREAM);
    const cap = capFor(route.box?.kind), fits = !file || file.bytes <= cap;
    const lang = (party.lang || 'en').slice(0, 5);
    if (lang !== 'en' && !tr.has(lang) && (hasLlm() || process.env.DEEPSEEK_API_KEY)) {
      try { const r = await translate(english, lang, 'en'); await recordUsage(T, { tokensIn: r.usage.tokensIn, tokensOut: r.usage.tokensOut, cost: r.usage.cost }, 'pack'); tr.set(lang, r.text); }
      catch (e) { console.error('[rfq] translation failed', e instanceof Error ? e.message : e); }
    }
    const text = tr.get(lang) || english;
    const { data: contact } = route.contactId ? await admin.from('contacts').select('name').eq('id', route.contactId).maybeSingle() : { data: null };
    const impact = `A request for a price to ${party.name}, one of ${parties.length} sent for this style. It states our target price to the factory: check the figure before approving, an edit to the message changes what the factory sees. It does not state the customer's target, our cost or our margin. ${file && fits ? `1 file attached (${mb(file.bytes)}): ${file.filename}. ` : file ? `The tech pack file (${mb(file.bytes)}) is too large for this mailbox (${mb(cap)}) and is not attached. ` : 'No tech pack attached. '}${text === english && lang !== 'en' ? 'It could not be translated and is in English. ' : ''}${!route.box ? 'No mailbox is connected for the person who drafted it, so it will wait after approval.' : !route.to ? 'The factory has no email address on file, so it will wait after approval.' : ''}`;
    const { data: dr, error } = await admin.from('drafts').insert({ ...ccFields(await suggestCc(admin, T, { partyId: party.id, stream: STREAM, styleId, sourceMessageId: null, to: route.to, toContactId: route.contactId || null, from: route.box?.account || null })), tenant_id: T, role: 'merchandiser', priority: 2, stream: STREAM, track: 'development', style_id: styleId, party_id: party.id, contact_id: route.contactId || null, title: `${s.code}: request for a quote`, impact, body: greet(signOff(text, sig), contact?.name || null), body_en: greet(signOff(english, sig), contact?.name || null), lang: text === english ? 'en' : lang, gate_level: g.level, channel_id: route.box && route.to ? route.box.id : null, to_addr: route.box && route.to ? route.to : null }).select('id, seq').single();
    if (error || !dr) return back({ error: error?.message || 'draft failed' });
    if (file && fits) {
      const { error: fe } = await admin.from('draft_attachments').insert({ tenant_id: T, draft_id: dr.id, record_id: file.id, storage_path: null, mime: null, filename: file.filename, bytes: file.bytes });
      if (fe) { await admin.from('drafts').delete().eq('id', dr.id); return back({ error: fe.message }); }
    }
    // what we asked this factory for, kept so the review can set it beside the quote that comes back
    const { error: re } = await admin.from('cost_requests').insert({ tenant_id: T, style_id: styleId, party_id: party.id, draft_id: dr.id, target, currency: cur, incoterm, quantity, delivery, reply_by: replyBy, created_by: me.user.id, created_by_name: who(me) });
    if (re) console.error('[rfq] target not kept', re.message);
    await sb.rpc('ledger_append', { p_tenant: T, p_channel: 'Console', p_actor: who(me), p_actor_user: me.user.id, p_counterparty: party.name, p_stream: STREAM, p_order: null, p_what: `Draft Q-${dr.seq}: request for a quote with our target price${file && fits ? ' and the tech pack' : ''}`, p_gate: `L${g.level}${g.locked != null ? ' · capped' : ''}`, p_gated: true, p_ref: { draft_id: dr.id, files: file && fits ? [file.filename] : [] }, p_track: 'development', p_style: styleId });
    first = first ?? dr.seq;
  }
  redirect(`/app/${slug}/queue?drafted=${first}#q-${first}`);
}

/** Costing Stage D: counter one factory's quote. A person sets the price we counter at (stated to the factory as our
 *  target) and the walk-away (kept here, sent to nobody), ticks the arguments, and ONE gated draft is queued to that
 *  factory. The arguments are worked out again here from the page's own figures: the form only says which to use.
 *  Nothing is sent, accepted or agreed from here; the ledger row carries no figure. */
export async function draftCounter(form: FormData) {
  const { slug, me, t, sb, s, styleId, back, T } = await guard(form);
  const admin = supabaseAdmin();
  const sheetId = uuid(form.get('sheet'));
  const sheets = await allSheets(sb, T, styleId);
  const sheet = sheets.find((x) => x.id === sheetId && x.kind === 'factory_quote' && x.status !== 'draft' && x.status !== 'superseded');
  if (!sheet?.party_id) return back({ error: t('counter.noQuote') });
  const counter = num(String(form.get('counter') ?? '')), walk = num(String(form.get('walk_away') ?? ''));
  if (counter == null || counter <= 0) return back({ error: t('counter.noCounter') });
  if (walk == null || walk <= 0) return back({ error: t('counter.noWalk') });
  if (walk < counter) return back({ error: t('counter.walkBelow') });
  const { data: party } = await sb.from('parties').select('id, name, kind, lang, country').eq('tenant_id', T).eq('id', sheet.party_id).is('archived_at', null).maybeSingle();
  if (!party || party.id === s.customer?.id) return back({ error: t('counter.noQuote') });
  const ours = sheets.find((x) => x.kind === 'internal');
  const [ql, askedBy, cms, market, mats, ourLines] = await Promise.all([quoteLines(sb, T, [sheet.id]), askedTargets(sb, T, styleId), s.category ? listCm(sb, T, { category: s.category, status: ['accepted'] }) : Promise.resolve([]), marketSeries(), listMaterials(T, styleId, sb), ours ? sheetLines(sb, T, ours.id) : Promise.resolve([])]);
  const basis = counterBasis(sheet, sheets, ql, askedBy.get(party.id), cms.find((c) => c.party_id === party.id));
  const rel = relevant(market, { countries: [party.country || ''], currencies: [sheet.currency, ours?.currency || s.currency || ''], materials: [...mats.filter((m) => !['rejected', 'not_needed'].includes(m.status)).map((m) => `${m.item} ${m.composition || ''}`), ...ourLines.filter((l) => l.group === 'fabric' || l.group === 'trim').map((l) => l.item)] });
  const ticked = new Set(form.getAll('point').map(String));
  const points = counterPoints(basis, rel).filter((p) => ticked.has(p.key));
  const replyBy = day(form.get('reply_by')), note = clean(form.get('note'), 1000);
  const english = counterText({ code: s.code, name: s.name, currency: sheet.currency, quoted: basis.price, counter: counter!, incoterm: sheet.incoterm, points: points.map((p) => p.text), replyBy, note });
  const sig = { agent: '', signer: me.membership.display_name || null, company: me.tenant.name };
  const g = await gateOf(T, 'development', STREAM);
  const route = await packRoute(admin, T, me.user.id, party.id, STREAM);
  const lang = (party.lang || 'en').slice(0, 5);
  let text = english;
  if (lang !== 'en' && (hasLlm() || process.env.DEEPSEEK_API_KEY)) {
    try { const r = await translate(english, lang, 'en'); await recordUsage(T, { tokensIn: r.usage.tokensIn, tokensOut: r.usage.tokensOut, cost: r.usage.cost }, 'pack'); text = r.text; }
    catch (e) { console.error('[counter] translation failed', e instanceof Error ? e.message : e); }
  }
  const { data: contact } = route.contactId ? await admin.from('contacts').select('name').eq('id', route.contactId).maybeSingle() : { data: null };
  const impact = `A counter to ${party.name} on its price for this style. It states our target to the factory and ${points.length} point${points.length === 1 ? '' : 's'} a person ticked: its own figures and published market references only. Check the figures before approving: an edit to the message changes what the factory sees. It does not state the limit set for this negotiation, the customer's target, our cost, our margin or another factory's price. Approving it accepts nothing: a revised price comes back as a new quote.`;
  const { data: dr, error } = await admin.from('drafts').insert({ ...ccFields(await suggestCc(admin, T, { partyId: party.id, stream: STREAM, styleId, sourceMessageId: null, to: route.to, toContactId: route.contactId || null, from: route.box?.account || null })), tenant_id: T, role: 'merchandiser', priority: 2, stream: STREAM, track: 'development', style_id: styleId, party_id: party.id, contact_id: route.contactId || null, title: `${s.code}: counter to the quoted price`, impact, body: greet(signOff(text, sig), contact?.name || null), body_en: greet(signOff(english, sig), contact?.name || null), lang: text === english ? 'en' : lang, gate_level: g.level, channel_id: route.box && route.to ? route.box.id : null, to_addr: route.box && route.to ? route.to : null }).select('id, seq').single();
  if (error || !dr) return back({ error: error?.message || 'draft failed' });
  const { error: ce } = await admin.from('cost_counters').insert({ tenant_id: T, style_id: styleId, party_id: party.id, sheet_id: sheet.id, draft_id: dr.id, currency: sheet.currency, quoted: basis.price, counter, walk_away: walk, points: points.map((p) => ({ key: p.key, text: p.text })), reply_by: replyBy, created_by: me.user.id, created_by_name: who(me) });
  if (ce) { await admin.from('drafts').delete().eq('id', dr.id); return back({ error: ce.message }); }
  await sb.rpc('ledger_append', { p_tenant: T, p_channel: 'Console', p_actor: who(me), p_actor_user: me.user.id, p_counterparty: party.name, p_stream: STREAM, p_order: null, p_what: `Draft Q-${dr.seq}: counter to the quoted price, with our target and ${points.length} point${points.length === 1 ? '' : 's'}`, p_gate: `L${g.level}${g.locked != null ? ' · capped' : ''}`, p_gated: true, p_ref: { draft_id: dr.id, sheet_id: sheet.id, points: points.map((p) => p.key) }, p_track: 'development', p_style: styleId });
  redirect(`/app/${slug}/queue?drafted=${dr.seq}#q-${dr.seq}`);
}
