'use server';
import { suggestCc, ccFields } from '@/lib/cc-suggest';
// The pack for the factory or one supplier as ONE gated draft (lib/pack.ts): the confirmed tech pack with the
// customer's confirmed answers beside each section, in the recipient's language, in the approval queue. Nothing
// is sent from here: the gate and a person decide. A ledger row on the development track.
import { redirect } from 'next/navigation';
import { getTranslations } from 'next-intl/server';
import { requireTenant } from '@/lib/tenant';
import { supabaseServer, supabaseAdmin } from '@/lib/supabase/server';
import { recordUsage, translate, hasLlm } from '@/lib/llm';
import { gateOf } from '@/lib/agents/tools';
import { loadPack, packRoute } from '@/lib/pack-load';
import { capFor, mb, MAX_FILES } from '@/lib/connectors/mime';
import { packText, packCover, packCount, unmark } from '@/lib/pack';
import { signOff, greet } from '@/lib/agents/signoff';
import { packPdf, pdfReady } from '@/lib/pack-pdf';
import { packJson, jsonBytes } from '@/lib/exchange-json';

const CAN_WRITE = ['owner', 'manager', 'merchandiser', 'qc', 'compliance', 'logistics'];
const STREAM = 'Tech packs and specs';

export async function draftPack(form: FormData) {
  const slug = String(form.get('tenant')), styleId = String(form.get('style')), partyId = String(form.get('for')), own = form.get('part') === 'own';
  const me = await requireTenant(slug), t = await getTranslations('styles.pack');
  const path = `/app/${slug}/styles/${styleId}/pack`, q = new URLSearchParams({ for: partyId, ...(own ? { part: 'own' } : {}) });
  const back = (extra: Record<string, string>): never => redirect(`${path}?${new URLSearchParams({ ...Object.fromEntries(q), ...extra })}`);
  if (!CAN_WRITE.includes(me.membership.role) || me.membership.id === 'admin') back({ error: t('viewer') });
  const sb = await supabaseServer(), admin = supabaseAdmin(), T = me.tenant.id;
  // read as the person (their access decides what they may send), write as the service role
  const L = await loadPack(sb, T, styleId, partyId, own);
  if (!L.pack || !L.party) back({ error: t('noPack') });
  if (L.isCustomer) back({ error: t('notCustomer') });
  const pack = L.pack!, party = L.party!;
  // the files a person ticked, checked again against what this pack may carry, and how the draft will travel
  const ids = new Set(form.getAll('file').map(String));
  const files = L.files.filter((f) => ids.has(f.id));
  const route = await packRoute(admin, T, me.user.id, party.id, STREAM);
  if (files.length > MAX_FILES) back({ error: t('tooMany', { n: MAX_FILES }) });
  const size = files.reduce((n, f) => n + f.bytes, 0), cap = capFor(route.box?.kind);
  if (size > cap) back({ error: t('tooBig', { size: mb(size), cap: mb(cap) }) });
  const contact = route.contactId ? { id: route.contactId } : null;
  // one translation serves both: the marked text sets the PDF, the same text without marks is the message
  const marked = packText(pack, me.tenant.name, true), english = unmark(marked);
  const lang = (party.lang || 'en').slice(0, 5);
  const canTr = lang !== 'en' && (hasLlm() || !!process.env.DEEPSEEK_API_KEY);
  // when the pack travels as files the message is a short cover note, not the tech pack again
  const cover = !!form.get('pdf') || files.some((f) => f.kind === 'tech_pack');
  let body = english, markedOut = marked;
  if (canTr && (!cover || form.get('pdf'))) {
    try { const { text, usage } = await translate(marked, lang, 'en'); await recordUsage(T, { tokensIn: usage.tokensIn, tokensOut: usage.tokensOut, cost: usage.cost }, 'pack'); markedOut = text; body = unmark(text); }
    catch (e) { console.error('[pack] translation failed', e instanceof Error ? e.message : e); }
  }
  // the pack as one PDF in the recipient's language; a script the fonts cannot set falls back to the English
  let pdf: { path: string; filename: string; bytes: number; english: boolean } | null = null;
  if (form.get('pdf')) {
    try {
      const ok = pdfReady(markedOut), buf = await packPdf(ok ? markedOut : marked, { company: me.tenant.name, code: L.style!.code, version: L.version, lang: ok ? lang : 'en', date: new Date().toLocaleDateString('en-GB', { timeZone: me.tenant.tz, day: '2-digit', month: 'short', year: 'numeric' }), extract: own });
      const filename = `${L.style!.code.replace(/[^A-Za-z0-9._-]+/g, '-')}-${own ? 'materials' : 'pack'}${L.version ? `-v${L.version}` : ''}-${ok ? lang : 'en'}.pdf`;
      const key = `${T}/${styleId}/packs/${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}.pdf`;
      const { error: ue } = await admin.storage.from('merch-development').upload(key, buf, { contentType: 'application/pdf' });
      if (ue) throw new Error(ue.message);
      pdf = { path: key, filename, bytes: buf.length, english: !ok && lang !== 'en' };
    } catch (e) { console.error('[pack] pdf failed', e instanceof Error ? e.message : e); back({ error: t('pdfFailed') }); }
  }
  // the same pack as one JSON file for a receiving system or agent (lib/exchange-json.ts)
  let js: { path: string; filename: string; bytes: number } | null = null;
  if (form.get('json')) {
    try {
      const buf = jsonBytes(packJson(pack, { from: me.tenant.name, to: party.name, generated_at: new Date().toISOString(), files: [...(pdf ? [{ filename: pdf.filename, role: 'pack_pdf' }] : []), ...files.map((f) => ({ filename: f.filename, role: f.kind }))] }));
      const filename = `${L.style!.code.replace(/[^A-Za-z0-9._-]+/g, '-')}-${own ? 'materials' : 'pack'}${L.version ? `-v${L.version}` : ''}.json`;
      const key = `${T}/${styleId}/packs/${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}.json`;
      const { error: ue } = await admin.storage.from('merch-development').upload(key, buf, { contentType: 'application/json' });
      if (ue) throw new Error(ue.message);
      js = { path: key, filename, bytes: buf.length };
    } catch (e) { console.error('[pack] json failed', e instanceof Error ? e.message : e); if (pdf) await admin.storage.from('merch-development').remove([pdf.path]); back({ error: t('jsonFailed') }); }
  }
  const made = [pdf, js].filter(Boolean) as { path: string }[];
  const total = size + (pdf?.bytes || 0) + (js?.bytes || 0);
  if (total > cap) { if (made.length) await admin.storage.from('merch-development').remove(made.map((x) => x.path)); back({ error: t('tooBig', { size: mb(total), cap: mb(cap) }) }); }
  const names = [...(pdf ? [pdf.filename] : []), ...(js ? [js.filename] : []), ...files.map((f) => f.filename)];
  let english2 = english, translated = body !== english;
  if (cover) {
    const { data: who } = contact ? await admin.from('contacts').select('name').eq('id', contact.id).maybeSingle() : { data: null };
    const sig = { agent: '', signer: me.membership.display_name || null, company: me.tenant.name };
    const en = packCover(pack, names, !!pdf);
    let tx = en; translated = false;
    if (canTr) {
      try { const r = await translate(en, lang, 'en'); await recordUsage(T, { tokensIn: r.usage.tokensIn, tokensOut: r.usage.tokensOut, cost: r.usage.cost }, 'pack'); tx = r.text; translated = true; }
      catch (e) { console.error('[pack] cover translation failed', e instanceof Error ? e.message : e); }
    }
    english2 = greet(signOff(en, sig), who?.name || null); body = greet(signOff(tx, sig), who?.name || null);
  }
  const g = await gateOf(T, 'development', STREAM);
  const n = packCount(pack);
  const title = `${own ? 'Materials extract' : 'Tech pack'} for ${L.style!.code}${L.version ? ` v${L.version}` : ''}${n ? ` with ${n} confirmed point${n === 1 ? '' : 's'}` : ''}`;
  const impact = `${party.name} works from this. ${L.open ? `${L.open} point${L.open === 1 ? ' is' : 's are'} still open with the customer and not in it. ` : ''}${!translated && lang !== 'en' ? 'It could not be translated and is in English. ' : ''}${names.length ? `${names.length} file${names.length === 1 ? '' : 's'} attached (${mb(total)}): ${names.join(', ').slice(0, 300)}. ${pdf?.english ? 'The PDF is in English: this language cannot be set as a PDF yet. ' : ''}${pdf ? 'The PDF is fixed when drafted: an edit to the message does not change it. ' : ''}` : 'No file attached: the drawings are not in the text. '}${!route.box ? 'No mailbox is connected for the person who drafted it, so it will wait after approval. ' : !route.to ? 'The recipient has no email address on file, so it will wait after approval. ' : ''}Check it against the tech pack before approving.`;
  const { data: dr, error } = await admin.from('drafts').insert({ ...ccFields(await suggestCc(admin, T, { partyId: party.id, stream: STREAM, styleId, sourceMessageId: null, to: route.to, toContactId: contact?.id || null, from: route.box?.account || null })), tenant_id: T, role: 'merchandiser', priority: 2, stream: STREAM, track: 'development', style_id: styleId, party_id: party.id, contact_id: contact?.id || null, title, impact, body, body_en: english2, lang: translated ? lang : 'en', gate_level: g.level, channel_id: route.box && route.to ? route.box.id : null, to_addr: route.box && route.to ? route.to : null }).select('id, seq').single();
  if (error || !dr) back({ error: error?.message || 'draft failed' });
  if (names.length) {
    const { error: fe } = await admin.from('draft_attachments').insert([
      ...(pdf ? [{ tenant_id: T, draft_id: dr!.id, record_id: null, storage_path: pdf.path, mime: 'application/pdf', filename: pdf.filename, bytes: pdf.bytes }] : []),
      ...(js ? [{ tenant_id: T, draft_id: dr!.id, record_id: null, storage_path: js.path, mime: 'application/json', filename: js.filename, bytes: js.bytes }] : []),
      ...files.map((f) => ({ tenant_id: T, draft_id: dr!.id, record_id: f.id, storage_path: null, mime: null, filename: f.filename, bytes: f.bytes })),
    ]);
    // a draft whose files did not attach must not sit in the queue looking complete
    if (fe) { await admin.from('drafts').delete().eq('id', dr!.id); if (made.length) await admin.storage.from('merch-development').remove(made.map((x) => x.path)); back({ error: fe.message }); }
  }
  await sb.rpc('ledger_append', { p_tenant: T, p_channel: 'Console', p_actor: me.membership.display_name || me.user.email || 'member', p_actor_user: me.user.id, p_counterparty: party.name, p_stream: STREAM, p_order: null, p_what: `Draft Q-${dr!.seq}: ${title}${names.length ? ` with ${names.length} file${names.length === 1 ? '' : 's'}` : ''}`, p_gate: `L${g.level}${g.locked != null ? ' · capped' : ''}`, p_gated: true, p_ref: { draft_id: dr!.id, record_id: L.recordId, extract: own, clarifications: n, files: names }, p_track: 'development', p_style: styleId });
  redirect(`/app/${slug}/queue?drafted=${dr!.seq}#q-${dr!.seq}`);
}
