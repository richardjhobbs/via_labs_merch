'use server';
// Export documents (lib/tradedocs; founder, 14 Dec 2026): a merchandiser prepares an invoice and packing list
// from the PO and the factory's figures, the server cross-checks it at every save, and it is sent for approval.
// Nothing here sends anything: the message that carries the document is one gated draft, decided by an owner,
// a manager or a named approver. Members cannot write merch.trade_docs; every write below is the service role
// after a role and scope check, with a ledger row.
import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { getTranslations } from 'next-intl/server';
import { requireTenant, scopeOf } from '@/lib/tenant';
import { supabaseServer, supabaseAdmin } from '@/lib/supabase/server';
import { extract, recordUsage, translate, hasLlm } from '@/lib/llm';
import { documentContent } from '@/lib/documents';
import { gateOf } from '@/lib/agents/tools';
import { packRoute } from '@/lib/pack-load';
import { capFor, mb, MAX_FILES } from '@/lib/connectors/mime';
import { signOff, greet } from '@/lib/agents/signoff';
import { decideDraft } from '@/lib/drafts';
import { cleanDoc, totalsOf, cash, dpOf, oneUnit, DOC_STREAM, type DocData } from '@/lib/tradedocs/types';
import { blocked, checkText } from '@/lib/tradedocs/check';
import { blank, fromOrder, fromSample } from '@/lib/tradedocs/build';
import { FactorySchema, READ_FACTORY_SYSTEM, normalizeFactory } from '@/lib/tradedocs/read';
import { DOC_WRITERS, checksFor, docInScope, docsOn, getDoc, listFormats, mayApprove, orderFor, partyFacts, pickFormat, sellerOf } from '@/lib/tradedocs/load';
import { docDecided, docName, stopUnsent } from '@/lib/tradedocs/decide';
import { sendFiles } from '@/lib/tradedocs/files';
import { ensureSecond } from '@/lib/tradedocs/second-job';
import { PAPER_BYTES, PAPER_MAX, guessPaper, listPapers, paperFixed, paperKey, paperKind, paperMime, type Paper } from '@/lib/tradedocs/papers';

const UUID = /^[0-9a-f-]{36}$/i, DAY = /^\d{4}-\d{2}-\d{2}$/;
const SUPPLIERS = ['factory', 'mill', 'trim_supplier', 'fibre', 'forwarder', 'carrier', 'lab', 'auditor', 'other'];

async function ctx(slug: string) {
  const me = await requireTenant(slug);
  const [sb, t] = await Promise.all([supabaseServer(), getTranslations('documents')]);
  const base = `/app/${slug}/documents`;
  if (!(await docsOn(sb, me.tenant.id))) redirect(`/app/${slug}`);
  const who = me.membership.display_name || me.user.email || 'member';
  return { me, sb, admin: supabaseAdmin(), t, base, who, T: me.tenant.id, writer: DOC_WRITERS.includes(me.membership.role) && me.membership.id !== 'admin' };
}
// "1,200 pieces", "1 piece", "350 M"; nothing when the lines are in different units or there are only charges
const howMany = (d: DocData, qty: number) => { const u = oneUnit(d), n = qty.toLocaleString('en-US', { maximumFractionDigits: 3 }); return !qty || !u ? '' : u === 'PCS' ? `${n} ${qty === 1 ? 'piece' : 'pieces'}` : `${n} ${u}`; };
const fail = (path: string, error: string): never => redirect(`${path}${path.includes('?') ? '&' : '?'}error=${encodeURIComponent(error)}`);

export async function createDoc(form: FormData) {
  const slug = String(form.get('tenant')), mode = String(form.get('mode') || 'order');
  const c = await ctx(slug), back = `${c.base}/new`;
  if (!c.writer) fail(back, c.t('err.role'));
  const scope = scopeOf(c.me.membership);
  const [seller, formats] = await Promise.all([sellerOf(c.sb, c.me.tenant), listFormats(c.sb, c.T)]);
  let row: Record<string, unknown> | null = null, label = '';
  if (mode === 'order') {
    const o = await orderFor(c.sb, c.T, String(form.get('order') || ''));
    if (!o || (scope && !(o.customer_id && scope.includes(o.customer_id)))) fail(back, c.t('err.noOrder'));
    const buyer = await partyFacts(c.sb, c.T, o!.customer_id), f = pickFormat(formats, null, o!.customer_id);
    row = { kind: 'export', direction: 'customer', party_id: buyer?.id || null, order_id: o!.id, style_id: o!.style_id, format_id: f.id, currency: o!.currency, data: fromOrder(o!.seed, seller, buyer, f.spec) };
    label = `PO ${o!.seed.po}`;
  } else if (mode === 'sample') {
    const sid = String(form.get('sample') || '');
    const { data: s } = UUID.test(sid) ? await c.sb.from('samples').select('id, type, round, size, colourway, style_id, order_id, maker_party_id, styles(code, name, customer_id, currency)').eq('tenant_id', c.T).eq('id', sid).maybeSingle() : { data: null };
    const st = s?.styles as unknown as { code: string; name: string | null; customer_id: string | null; currency: string | null } | null;
    if (!s || !st || (scope && !(st.customer_id && scope.includes(st.customer_id)))) fail(back, c.t('err.noSample'));
    const supplier = form.get('to') === 'supplier';
    const to = await partyFacts(c.sb, c.T, supplier ? s!.maker_party_id : st!.customer_id), f = pickFormat(formats, null, to?.id || null);
    if (!to) fail(back, c.t('err.noParty'));
    row = { kind: 'sample', direction: supplier ? 'supplier' : 'customer', party_id: to!.id, order_id: s!.order_id, style_id: s!.style_id, sample_id: s!.id, format_id: f.id, currency: st!.currency || c.me.tenant.currency || 'USD', data: fromSample({ code: st!.code, name: st!.name, type: s!.type, round: s!.round, size: s!.size, colourway: s!.colourway }, seller, to, f.spec, supplier) };
    label = `sample of ${st!.code}`;
  } else {
    const to = await partyFacts(c.sb, c.T, String(form.get('party') || ''));
    if (!to || (scope && !SUPPLIERS.includes(to.kind) && !scope.includes(to.id))) fail(back, c.t('err.noParty'));
    const supplier = SUPPLIERS.includes(to!.kind), f = pickFormat(formats, null, to!.id);
    row = { kind: 'other', direction: supplier ? 'supplier' : 'customer', party_id: to!.id, format_id: f.id, currency: c.me.tenant.currency || 'USD', data: blank(seller, to, f.spec, supplier) };
    label = to!.name;
  }
  const data = cleanDoc(row!.data);
  const { data: made, error } = await c.admin.from('trade_docs').insert({ ...row, tenant_id: c.T, data, totals: totalsOf(data, dpOf(String(row!.currency))), issue_date: new Date().toLocaleDateString('en-CA', { timeZone: c.me.tenant.tz }), created_by: c.me.user.id }).select('id, seq').single();
  if (error || !made) fail(back, error?.message || 'failed');
  await c.admin.rpc('ledger_append', { p_tenant: c.T, p_channel: 'Console', p_actor: c.who, p_actor_user: c.me.user.id, p_counterparty: (row!.data as { buyer: { name: string } }).buyer.name || null, p_stream: DOC_STREAM, p_order: row!.order_id || null, p_what: `Document D-${made!.seq} started for ${label}`, p_gate: 'PERSON', p_gated: false, p_ref: { trade_doc: made!.id }, p_track: 'production', p_style: row!.style_id || null });
  redirect(`${c.base}/${made!.id}`);
}

// The document a person may change: a draft, theirs to write, inside their customers.
async function editable(slug: string, id: string) {
  const c = await ctx(slug), path = `${c.base}/${id}`;
  const d = await getDoc(c.sb, c.T, id);
  if (!d || !(await docInScope(c.sb, c.me.membership, d, c.me.user.id))) redirect(c.base);
  return { ...c, d: d!, path };
}

export async function saveDoc(form: FormData) {
  const slug = String(form.get('tenant')), id = String(form.get('id'));
  const c = await editable(slug, id);
  if (!c.writer) fail(c.path, c.t('err.role'));
  if (c.d.status !== 'draft') fail(c.path, c.t('err.locked'));
  let raw: unknown = null;
  try { raw = JSON.parse(String(form.get('data') || '{}')); } catch { fail(c.path, c.t('err.form')); }
  const day = (k: string) => { const v = String(form.get(k) || ''); return DAY.test(v) ? v : null; };
  const number = String(form.get('number') || '').trim().slice(0, 40) || null, currency = (String(form.get('currency') || c.d.currency).trim().toUpperCase().slice(0, 3)) || 'USD';
  const fid = String(form.get('format') || '');
  const [formats] = await Promise.all([listFormats(c.sb, c.T)]);
  // the translated copy is brought up to date at every save: only text not yet translated goes to the model
  const tr = await ensureSecond(c.T, cleanDoc(raw), { number, issue_date: day('issue_date'), due_date: day('due_date'), currency }, pickFormat(formats, UUID.test(fid) ? fid : null, c.d.party_id).spec);
  const data2 = tr.data;
  const next = { ...c.d, data: data2, number, issue_date: day('issue_date'), due_date: day('due_date'), currency };
  const checks = await checksFor(c.sb, next, c.admin);
  const { error } = await c.admin.from('trade_docs').update({ data: data2, totals: totalsOf(data2, dpOf(currency)), checks, number, issue_date: next.issue_date, due_date: next.due_date, currency, format_id: UUID.test(fid) ? fid : null }).eq('tenant_id', c.T).eq('id', id).eq('status', 'draft');
  if (error) fail(c.path, /trade_docs_number/.test(error.message) ? c.t('err.numberTaken', { number: number || '' }) : error.message);
  revalidatePath(c.path);
  redirect(`${c.path}?saved=${Date.now().toString(36)}${tr.complete ? '' : '&tr=0'}`);
}

// The factory's own packing list or invoice, read into figures the person can copy in. The file is not stored.
export async function readFactory(form: FormData) {
  const slug = String(form.get('tenant')), id = String(form.get('id'));
  const c = await editable(slug, id);
  if (!c.writer) fail(c.path, c.t('err.role'));
  if (c.d.status !== 'draft') fail(c.path, c.t('err.locked'));
  const file = form.get('file');
  if (!(file instanceof File) || !file.size) fail(c.path, c.t('err.noFile'));
  const f = file as File;
  if (f.size > 4 * 1024 * 1024) fail(c.path, c.t('err.tooBig'));
  if (!hasLlm()) fail(c.path, c.t('err.noModel'));
  const content = await documentContent(f);
  if (!content) fail(c.path, c.t('err.fileKind'));
  try {
    const { data, usage } = await extract(FactorySchema, READ_FACTORY_SYSTEM, content!, { maxTokens: 12000 });
    await recordUsage(c.T, { tokensIn: usage.tokensIn, tokensOut: usage.tokensOut, cost: usage.cost }, 'docs');
    if (!data) fail(c.path, c.t('err.unread'));
    const read = normalizeFactory(data!);
    if (!read.lines.length && !read.cartons.length) fail(c.path, c.t('err.unread'));
    await c.admin.from('trade_docs').update({ source: { filename: f.name.slice(0, 200), read, at: new Date().toISOString() } }).eq('tenant_id', c.T).eq('id', id).eq('status', 'draft');
    await c.admin.rpc('ledger_append', { p_tenant: c.T, p_channel: 'Console', p_actor: c.who, p_actor_user: c.me.user.id, p_counterparty: null, p_stream: DOC_STREAM, p_order: c.d.order_id, p_what: `Factory figures read for document D-${c.d.seq}: ${f.name.slice(0, 120)} (${read.cartons.length} carton rows, ${read.lines.length} lines), awaiting a check`, p_gate: 'AUTO · read', p_gated: false, p_ref: { trade_doc: id, model: usage.model }, p_track: 'production', p_style: c.d.style_id });
  } catch (e) {
    if ((e as { digest?: string })?.digest?.startsWith('NEXT_REDIRECT')) throw e;
    console.error('[docs] factory read failed', e instanceof Error ? e.message : e);
    fail(c.path, c.t('err.unread'));
  }
  redirect(`${c.path}?read=1#factory`);
}

// Send for approval. With `send`, the message that carries the files is queued as ONE gated draft at the same
// time, so the approver sees exactly what would leave and one decision covers both.
export async function submitDoc(form: FormData) {
  const slug = String(form.get('tenant')), id = String(form.get('id')), send = !!form.get('send');
  // the person sending it says why it needs approval and what it is for
  const note = String(form.get('note') || '').replace(/\r/g, '').trim().slice(0, 500);
  const c = await editable(slug, id);
  if (!c.writer) fail(c.path, c.t('err.role'));
  if (c.d.status !== 'draft') fail(c.path, c.t('err.locked'));
  if (!note) fail(c.path, c.t('err.submitNote'));
  const checks = await checksFor(c.sb, c.d, c.admin);
  if (blocked(checks)) { await c.admin.from('trade_docs').update({ checks }).eq('id', id).eq('status', 'draft'); fail(c.path, c.t('err.blocked')); }
  const d = { ...c.d, checks, status: 'submitted' as const }, tot = d.totals;
  const [formats, party] = await Promise.all([listFormats(c.sb, c.T), partyFacts(c.sb, c.T, d.party_id)]);
  const fmt = pickFormat(formats, d.format_id, d.party_id).spec, open = checks.filter((x) => x.level === 'check');
  // the translated copy must be whole before anything is made from it
  const tr = await ensureSecond(c.T, d.data, d, fmt);
  if (!tr.complete) { await c.admin.from('trade_docs').update({ data: tr.data }).eq('tenant_id', c.T).eq('id', id).eq('status', 'draft'); fail(c.path, c.t('err.translation')); }
  d.data = tr.data;
  let draftId: string | null = null, seq: number | null = null;
  const stored: string[] = [];
  if (send) {
    if (!party) fail(c.path, c.t('err.noParty'));
    const files = await sendFiles(d, fmt, { company: c.me.tenant.name, buyer: d.data.buyer.name }).catch((e) => { console.error('[docs] files failed', e instanceof Error ? e.message : e); return null; });
    if (!files || !files.length) fail(c.path, c.t('err.files'));
    // the other export papers on the document travel with it, as uploaded
    const papers = await listPapers(c.sb, c.T, id);
    const route = await packRoute(c.admin, c.T, c.me.user.id, party!.id), size = files!.reduce((n, f) => n + f.data.length, 0) + papers.reduce((n, x) => n + x.bytes, 0), cap = capFor(route.box?.kind);
    if (files!.length + papers.length > MAX_FILES || size > cap) fail(c.path, c.t('err.filesBig', { size: mb(size), cap: mb(cap) }));
    for (const f of files!) {
      const key = `${c.T}/docs/${id}/${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}-${f.filename}`;
      const { error } = await c.admin.storage.from('merch-development').upload(key, f.data, { contentType: f.mime });
      if (error) { if (stored.length) await c.admin.storage.from('merch-development').remove(stored); fail(c.path, c.t('err.files')); }
      stored.push(key);
    }
    const what = d.data.cartons.length ? `${d.data.title.toLowerCase()} ${d.number} and the packing list` : `${d.data.title.toLowerCase()} ${d.number}`;
    const lines = [
      `Please find attached the ${what}${d.data.po ? ` for PO ${d.data.po}` : ''}.`,
      [howMany(d.data, tot.qty), tot.cartons ? `${tot.cartons.toLocaleString('en-US')} ${tot.cartons === 1 ? 'carton' : 'cartons'}` : '', `${d.currency} ${cash(tot.total, d.currency)}${d.data.incoterm ? ` ${d.data.incoterm}` : ''}`].filter(Boolean).join(', ') + '.',
      [d.data.vessel && `Vessel or flight: ${d.data.vessel}`, d.data.etd && `ETD ${d.data.etd}`, d.data.bl_no && `B/L or AWB ${d.data.bl_no}`].filter(Boolean).join('. '),
      `Attached:\n${[...files!.map((f) => f.filename), ...papers.map((x) => x.filename)].map((n) => `- ${n}`).join('\n')}`,
      'Please confirm you have received these and tell us if anything needs correcting.',
    ].filter(Boolean).join('\n\n');
    const { data: contact } = route.contactId ? await c.admin.from('contacts').select('id, name').eq('id', route.contactId).maybeSingle() : { data: null };
    const sig = { agent: '', signer: c.me.membership.display_name || null, company: c.me.tenant.name };
    const lang = (party!.lang || 'en').slice(0, 5);
    let body = lines, translated = false;
    if (lang !== 'en' && (hasLlm() || !!process.env.DEEPSEEK_API_KEY)) {
      try { const r = await translate(lines, lang, 'en'); await recordUsage(c.T, { tokensIn: r.usage.tokensIn, tokensOut: r.usage.tokensOut, cost: r.usage.cost }, 'docs'); body = r.text; translated = true; }
      catch (e) { console.error('[docs] translation failed', e instanceof Error ? e.message : e); }
    }
    const english = greet(signOff(lines, sig), contact?.name || null);
    const text = translated ? greet(signOff(body, sig), contact?.name || null) : english;
    // to a supplier in another language the sender adds the English below it (bilingual in lib/threads.ts)
    const out = text;
    const g = await gateOf(c.T, 'production', DOC_STREAM);
    const title = `${d.data.title} ${d.number}${d.data.po ? ` for PO ${d.data.po}` : ''}`;
    const impact = `Note from ${c.who}: ${note} ${party!.name} is ${d.direction === 'customer' ? 'invoiced' : 'charged'} ${d.currency} ${cash(tot.total, d.currency)}${howMany(d.data, tot.qty) ? ` for ${howMany(d.data, tot.qty)}` : ''}. Approving this approves the document and it is then fixed. ${open.length ? `${open.length} point${open.length === 1 ? '' : 's'} to look at: ${open.slice(0, 6).map(checkText).join(' ')} ` : (d.order_id ? 'The cross-check found no difference from the PO. ' : 'The cross-check found nothing to look at. ')}${files!.length + papers.length} file${files!.length + papers.length === 1 ? '' : 's'} attached (${mb(size)})${papers.length ? `, ${papers.length} of them uploaded papers that were not checked by the cross-check` : ''}. ${!route.box ? 'No mailbox is connected for the person who prepared it, so it will wait after approval. ' : !route.to ? 'The recipient has no email address on file, so it will wait after approval. ' : ''}Only an owner, a manager or a named approver can decide it.`;
    const { data: dr, error } = await c.admin.from('drafts').insert({ tenant_id: c.T, role: 'manager', priority: 1, stream: DOC_STREAM, track: 'production', order_id: d.order_id, style_id: d.style_id, party_id: party!.id, contact_id: contact?.id || null, title, impact, body: out, body_en: english, lang: translated ? lang : 'en', gate_level: g.level, channel_id: route.box && route.to ? route.box.id : null, to_addr: route.box && route.to ? route.to : null }).select('id, seq').single();
    if (error || !dr) { await c.admin.storage.from('merch-development').remove(stored); fail(c.path, error?.message || 'draft failed'); }
    const { error: fe } = await c.admin.from('draft_attachments').insert([...files!.map((f, i) => ({ tenant_id: c.T, draft_id: dr!.id, record_id: null, storage_path: stored[i], mime: f.mime, filename: f.filename, bytes: f.data.length })), ...papers.map(attRow(c.T, dr!.id))]);
    if (fe) { await c.admin.from('drafts').delete().eq('id', dr!.id); await c.admin.storage.from('merch-development').remove(stored); fail(c.path, fe.message); }
    if (papers.length) await c.admin.from('trade_doc_files').update({ draft_id: dr!.id }).eq('tenant_id', c.T).eq('doc_id', id);
    draftId = dr!.id; seq = dr!.seq;
  }
  const { error } = await c.admin.from('trade_docs').update({ status: 'submitted', checks, data: d.data, draft_id: draftId, submitted_by: c.me.user.id, submitted_at: new Date().toISOString(), decision_note: null, submit_note: note }).eq('tenant_id', c.T).eq('id', id).eq('status', 'draft');
  if (error) { if (draftId) await c.admin.from('drafts').delete().eq('id', draftId); if (stored.length) await c.admin.storage.from('merch-development').remove(stored); fail(c.path, error.message); }
  // the number series moves on when the document took the next number
  const s = await sellerOf(c.admin, c.me.tenant), m = d.number && d.number.startsWith(s.prefix) ? d.number.slice(s.prefix.length).match(/^(\d+)$/) : null;
  if (m && Number(m[1]) >= s.next) await c.admin.from('trade_settings').upsert({ tenant_id: c.T, next_number: Number(m[1]) + 1 });
  await c.admin.rpc('ledger_append', { p_tenant: c.T, p_channel: 'Console', p_actor: c.who, p_actor_user: c.me.user.id, p_counterparty: party?.name || null, p_stream: DOC_STREAM, p_order: d.order_id, p_what: `Document ${docName(d)} sent for approval: ${d.currency} ${cash(tot.total, d.currency)}${howMany(d.data, tot.qty) ? `, ${howMany(d.data, tot.qty)}` : ''}${open.length ? `, ${open.length} point${open.length === 1 ? '' : 's'} to look at` : ''}${seq ? `, message Q-${seq} queued` : ''}. Note: ${note.slice(0, 200)}`, p_gate: 'L1 · capped', p_gated: true, p_ref: { trade_doc: id, draft_id: draftId, checks: open.map((x) => x.code) }, p_track: 'production', p_style: d.style_id });
  revalidatePath(c.base);
  redirect(`${c.path}?submitted=1`);
}

// Approve or send back, from the document's page. With a message queued, the decision is the draft's decision.
export async function decideDocAction(form: FormData) {
  const slug = String(form.get('tenant')), id = String(form.get('id')), status = form.get('decision') === 'approved' ? 'approved' : 'rejected', note = String(form.get('note') || '').trim().slice(0, 300);
  const c = await editable(slug, id);
  if (!(await mayApprove(c.sb, c.me.membership))) fail(c.path, c.t('err.approver'));
  if (status === 'rejected' && !note) fail(c.path, c.t('err.noteNeeded'));
  const { data: dr } = c.d.draft_id ? await c.sb.from('drafts').select('id, status').eq('id', c.d.draft_id).maybeSingle() : { data: null };
  const r = dr && ['queued', 'escalated'].includes(dr.status)
    ? await decideDraft(c.me, dr.id, status, { note })
    : await docDecided(c.me.tenant, c.me.user, c.who, c.d, status, note, c.d.data.buyer.name || null);
  if (!r.ok) fail(c.path, r.error || 'failed');
  revalidatePath(c.base); revalidatePath(`/app/${slug}/queue`);
  redirect(`${c.path}?decided=${status}`);
}

export async function voidDoc(form: FormData) {
  const slug = String(form.get('tenant')), id = String(form.get('id')), note = String(form.get('note') || '').trim().slice(0, 300);
  const c = await editable(slug, id);
  if (!(await mayApprove(c.sb, c.me.membership))) fail(c.path, c.t('err.approver'));
  if (c.d.status !== 'approved') fail(c.path, c.t('err.notApproved'));
  if (!note) fail(c.path, c.t('err.noteNeeded'));
  const { error } = await c.admin.from('trade_docs').update({ status: 'void', decision_note: note }).eq('tenant_id', c.T).eq('id', id).eq('status', 'approved');
  if (error) fail(c.path, error.message);
  const stopped = await stopUnsent(c.T, id, c.d.draft_id, note);
  await c.admin.rpc('ledger_append', { p_tenant: c.T, p_channel: 'Console', p_actor: c.who, p_actor_user: c.me.user.id, p_counterparty: c.d.data.buyer.name || null, p_stream: DOC_STREAM, p_order: c.d.order_id, p_what: `Voided document ${docName(c.d)} (${note})${stopped.length ? `; stopped ${stopped.map((n) => `Q-${n}`).join(', ')} before it was approved` : ''}`, p_gate: `VOID · ${c.who}`, p_gated: true, p_ref: { trade_doc: id }, p_track: 'production', p_style: c.d.style_id });
  revalidatePath(c.base); revalidatePath(`/app/${slug}/queue`);
  redirect(`${c.path}?decided=void`);
}

export async function deleteDoc(form: FormData) {
  const slug = String(form.get('tenant')), id = String(form.get('id'));
  const c = await editable(slug, id);
  if (!c.writer) fail(c.path, c.t('err.role'));
  if (c.d.status !== 'draft') fail(c.path, c.t('err.locked'));
  const gone = (await listPapers(c.sb, c.T, id)).map((x) => x.storage_path);
  const { error } = await c.admin.from('trade_docs').delete().eq('tenant_id', c.T).eq('id', id).eq('status', 'draft');
  if (error) fail(c.path, c.t('err.locked'));
  // its papers and any files made for a message that was sent back
  const { data: made } = await c.admin.storage.from('merch-development').list(`${c.T}/docs/${id}`, { limit: 200 });
  const all = [...gone, ...(made || []).filter((f) => f.id).map((f) => `${c.T}/docs/${id}/${f.name}`)];
  if (all.length) await c.admin.storage.from('merch-development').remove(all);
  await c.admin.rpc('ledger_append', { p_tenant: c.T, p_channel: 'Console', p_actor: c.who, p_actor_user: c.me.user.id, p_counterparty: null, p_stream: DOC_STREAM, p_order: c.d.order_id, p_what: `Deleted the unsent draft document D-${c.d.seq}`, p_gate: 'PERSON', p_gated: false, p_ref: {}, p_track: 'production', p_style: c.d.style_id });
  revalidatePath(c.base);
  redirect(c.base);
}


// ---- other export papers (lib/tradedocs/papers.ts): files issued by someone else, kept as uploaded, never read.
const attRow = (tenant: string, draft: string) => (x: Paper) => ({ tenant_id: tenant, draft_id: draft, record_id: null, storage_path: x.storage_path, mime: x.mime, filename: x.filename, bytes: x.bytes });

export async function addPaper(form: FormData) {
  const slug = String(form.get('tenant')), id = String(form.get('id'));
  const c = await editable(slug, id), back = `${c.path}#papers`;
  if (!c.writer) fail(c.path, c.t('err.role'));
  if (c.d.status === 'void') fail(c.path, c.t('err.locked'));
  const file = form.get('file');
  if (!(file instanceof File) || !file.size) fail(c.path, c.t('err.noFile'));
  const f = file as File, name = f.name.replace(/[\r\n\0]+/g, ' ').trim().slice(0, 150) || 'file', mime = paperMime(name);
  if (f.size > PAPER_BYTES) fail(c.path, c.t('err.tooBig'));
  if (!mime) fail(c.path, c.t('err.paperKind'));
  const have = await listPapers(c.sb, c.T, id);
  if (have.length >= PAPER_MAX) fail(c.path, c.t('err.paperMax', { max: PAPER_MAX }));
  const chosen = String(form.get('kind') || ''), kind = chosen && chosen !== 'auto' ? paperKind(chosen) : guessPaper(name);
  const key = paperKey(c.T, id, name, `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`);
  const { error: ue } = await c.admin.storage.from('merch-development').upload(key, Buffer.from(await f.arrayBuffer()), { contentType: mime! });
  if (ue) fail(c.path, c.t('err.files'));
  const { error } = await c.admin.from('trade_doc_files').insert({ tenant_id: c.T, doc_id: id, kind, filename: name, storage_path: key, mime, bytes: f.size, uploaded_by: c.me.user.id });
  if (error) { await c.admin.storage.from('merch-development').remove([key]); fail(c.path, error.message); }
  await c.admin.rpc('ledger_append', { p_tenant: c.T, p_channel: 'Console', p_actor: c.who, p_actor_user: c.me.user.id, p_counterparty: null, p_stream: DOC_STREAM, p_order: c.d.order_id, p_what: `Added a paper to document ${docName(c.d)}: ${name} (${kind}, ${mb(f.size)})`, p_gate: 'PERSON', p_gated: false, p_ref: { trade_doc: id, kind }, p_track: 'production', p_style: c.d.style_id });
  redirect(back.replace('#', '?paper=added#'));
}

export async function removePaper(form: FormData) {
  const slug = String(form.get('tenant')), id = String(form.get('id')), pid = String(form.get('paper'));
  const c = await editable(slug, id);
  if (!c.writer) fail(c.path, c.t('err.role'));
  const p = (await listPapers(c.sb, c.T, id)).find((x) => x.id === pid);
  if (!p) fail(c.path, c.t('err.paperNone'));
  if (paperFixed(p!) || c.d.status === 'submitted') fail(c.path, c.t('err.paperFixed'));
  const { error } = await c.admin.from('trade_doc_files').delete().eq('tenant_id', c.T).eq('id', pid);
  if (error) fail(c.path, error.message);
  await c.admin.storage.from('merch-development').remove([p!.storage_path]);
  await c.admin.rpc('ledger_append', { p_tenant: c.T, p_channel: 'Console', p_actor: c.who, p_actor_user: c.me.user.id, p_counterparty: null, p_stream: DOC_STREAM, p_order: c.d.order_id, p_what: `Removed a paper from document ${docName(c.d)}: ${p!.filename}`, p_gate: 'PERSON', p_gated: false, p_ref: { trade_doc: id }, p_track: 'production', p_style: c.d.style_id });
  redirect(`${c.path}?paper=removed#papers`);
}

// Papers that arrive after the document is approved (a bill of lading, a certificate of origin) go on ONE gated
// draft of their own to the same party. The approved document is not reopened and nothing is sent here.
export async function sendPapers(form: FormData) {
  const slug = String(form.get('tenant')), id = String(form.get('id'));
  const c = await editable(slug, id);
  if (!c.writer) fail(c.path, c.t('err.role'));
  if (c.d.status !== 'approved') fail(c.path, c.t('err.paperApproved'));
  const ticked = new Set(form.getAll('paper').map(String));
  const papers = (await listPapers(c.sb, c.T, id)).filter((x) => ticked.has(x.id) && !(x.draft && ['queued', 'escalated'].includes(x.draft.status)));
  if (!papers.length) fail(c.path, c.t('err.paperNone'));
  const party = await partyFacts(c.sb, c.T, c.d.party_id);
  if (!party) fail(c.path, c.t('err.noParty'));
  const route = await packRoute(c.admin, c.T, c.me.user.id, party!.id), size = papers.reduce((n, x) => n + x.bytes, 0), cap = capFor(route.box?.kind);
  if (papers.length > MAX_FILES || size > cap) fail(c.path, c.t('err.filesBig', { size: mb(size), cap: mb(cap) }));
  const d = c.d, ref = `${d.data.title.toLowerCase()} ${d.number}${d.data.po ? ` for PO ${d.data.po}` : ''}`;
  const lines = [
    `Please find attached the shipping documents that go with ${ref}.`,
    [d.data.vessel && `Vessel or flight: ${d.data.vessel}`, d.data.etd && `ETD ${d.data.etd}`, d.data.bl_no && `B/L or AWB ${d.data.bl_no}`].filter(Boolean).join('. '),
    `Attached:\n${papers.map((x) => `- ${x.filename}`).join('\n')}`,
    'Please confirm you have received these.',
  ].filter(Boolean).join('\n\n');
  const { data: contact } = route.contactId ? await c.admin.from('contacts').select('id, name').eq('id', route.contactId).maybeSingle() : { data: null };
  const sig = { agent: '', signer: c.me.membership.display_name || null, company: c.me.tenant.name };
  const lang = (party!.lang || 'en').slice(0, 5);
  let body = lines, translated = false;
  if (lang !== 'en' && (hasLlm() || !!process.env.DEEPSEEK_API_KEY)) {
    try { const r = await translate(lines, lang, 'en'); await recordUsage(c.T, { tokensIn: r.usage.tokensIn, tokensOut: r.usage.tokensOut, cost: r.usage.cost }, 'docs'); body = r.text; translated = true; }
    catch (e) { console.error('[docs] translation failed', e instanceof Error ? e.message : e); }
  }
  const english = greet(signOff(lines, sig), contact?.name || null);
  const g = await gateOf(c.T, 'production', DOC_STREAM);
  const title = `Shipping documents for ${d.data.title} ${d.number}${d.data.po ? `, PO ${d.data.po}` : ''}`;
  const impact = `${papers.length} uploaded paper${papers.length === 1 ? '' : 's'} (${mb(size)}) to ${party!.name}, to go with the approved ${ref}. The files are sent as uploaded and were not read or checked: open each one before approving. ${!route.box ? 'No mailbox is connected for the person who prepared it, so it will wait after approval. ' : !route.to ? 'The recipient has no email address on file, so it will wait after approval. ' : ''}`;
  const { data: dr, error } = await c.admin.from('drafts').insert({ tenant_id: c.T, role: 'manager', priority: 2, stream: DOC_STREAM, track: 'production', order_id: d.order_id, style_id: d.style_id, party_id: party!.id, contact_id: contact?.id || null, title, impact, body: translated ? greet(signOff(body, sig), contact?.name || null) : english, body_en: english, lang: translated ? lang : 'en', gate_level: g.level, channel_id: route.box && route.to ? route.box.id : null, to_addr: route.box && route.to ? route.to : null }).select('id, seq').single();
  if (error || !dr) fail(c.path, error?.message || 'draft failed');
  const { error: fe } = await c.admin.from('draft_attachments').insert(papers.map(attRow(c.T, dr!.id)));
  if (fe) { await c.admin.from('drafts').delete().eq('id', dr!.id); fail(c.path, fe.message); }
  await c.admin.from('trade_doc_files').update({ draft_id: dr!.id }).eq('tenant_id', c.T).in('id', papers.map((x) => x.id));
  await c.admin.rpc('ledger_append', { p_tenant: c.T, p_channel: 'Console', p_actor: c.who, p_actor_user: c.me.user.id, p_counterparty: party!.name, p_stream: DOC_STREAM, p_order: d.order_id, p_what: `Queued Q-${dr!.seq}: ${papers.length} paper${papers.length === 1 ? '' : 's'} for document ${docName(d)} (${papers.map((x) => x.filename).join(', ').slice(0, 200)})`, p_gate: `L${g.level} · queued`, p_gated: true, p_ref: { trade_doc: id, draft_id: dr!.id }, p_track: 'production', p_style: d.style_id });
  revalidatePath(`/app/${slug}/queue`);
  redirect(`/app/${slug}/queue#q-${dr!.seq}`);
}
