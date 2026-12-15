'use server';
import { suggestCc, ccFields } from '@/lib/cc-suggest';
// A sample round sent to the customer for THEIR decision (founder, 10 Dec 2026): one gated draft with the sample
// review form as a PDF (lib/sample-form-pdf.ts: our measurements against the spec, our comments, a box for the
// customer's decision) and the files a person ticked (a measurement report, photos). It answers the customer's
// latest message on the style, so it goes out in the same mail conversation; with none it goes as new mail from
// the person's own mailbox. Nothing is sent from here and no decision is recorded: the customer's answer is
// recorded by a person on the sample page.
import { redirect } from 'next/navigation';
import { getTranslations } from 'next-intl/server';
import { requireTenant } from '@/lib/tenant';
import { supabaseServer, supabaseAdmin } from '@/lib/supabase/server';
import { recordUsage, translate, hasLlm } from '@/lib/llm';
import { gateOf } from '@/lib/agents/tools';
import { packRoute } from '@/lib/pack-load';
import { capFor, mb, MAX_FILES } from '@/lib/connectors/mime';
import { getStyle } from '@/lib/styles';
import { getSample, sampleMeasurements } from '@/lib/samples';
import { styleRecords, techPackVersions } from '@/lib/records';
import { sampleFormPdf, diffOf, n1 } from '@/lib/sample-form-pdf';
import { signOff, greet } from '@/lib/agents/signoff';
import { SEND_KINDS } from '@/lib/sample-send';
import { sampleReviewJson, jsonBytes } from '@/lib/exchange-json';

const CAN_WRITE = ['owner', 'manager', 'merchandiser', 'qc'];
const STREAM = 'Sample comments and approvals';
const TYPE_LABEL: Record<string, string> = { proto: 'Proto', fit: 'Fit', size_set: 'Size set', sms: 'SMS', pp: 'PP', top: 'TOP', shipment: 'Shipment sample', labdip: 'Lab dip', strikeoff: 'Strike-off', handloom: 'Handloom', trim_card: 'Trim card', wash: 'Wash sample', other: 'Sample' };

export async function draftSampleReview(form: FormData) {
  const slug = String(form.get('tenant')), styleId = String(form.get('style')), sid = String(form.get('id'));
  const me = await requireTenant(slug), t = await getTranslations('samples');
  const path = `/app/${slug}/styles/${styleId}/samples/${sid}`;
  const back = (q: Record<string, string>): never => redirect(`${path}?${new URLSearchParams(q)}`);
  if (!CAN_WRITE.includes(me.membership.role) || me.membership.id === 'admin') back({ error: t('sendRole') });
  const sb = await supabaseServer(), admin = supabaseAdmin(), T = me.tenant.id;
  // read as the person (their access decides what they may send), write as the service role
  const [s, smp] = await Promise.all([getStyle(T, styleId, sb), getSample(T, sid, sb)]);
  if (!s || !smp || smp.style_id !== styleId) back({ error: 'not found' });
  const customerId = s!.customer?.id || null;
  const { data: party } = customerId ? await sb.from('parties').select('id, name, lang').eq('tenant_id', T).eq('id', customerId).is('archived_at', null).maybeSingle() : { data: null };
  if (!party) back({ error: t('sendNoCustomer') });
  const [records, rows] = await Promise.all([styleRecords(sb, T, styleId), sampleMeasurements(sb, sid)]);
  const tps = techPackVersions(records);
  const against = tps.find((r) => r.id === smp!.against_record_id) || tps[0] || null;
  const ids = new Set(form.getAll('file').map(String));
  const files = records.filter((r) => ids.has(r.id) && r.storage_path && SEND_KINDS.includes(r.kind) && r.source !== 'portal').slice(0, MAX_FILES);

  const who = me.membership.display_name || me.user.email || 'member';
  const today = new Date().toLocaleDateString('en-GB', { timeZone: me.tenant.tz, day: '2-digit', month: 'short', year: 'numeric' });
  const clean = (k: string, max: number) => String(form.get(k) || '').trim().slice(0, max);
  const dDate = /^\d{4}-\d{2}-\d{2}$/.test(clean('dispatch_at', 10)) ? clean('dispatch_at', 10) : '', courier = clean('courier', 60), awb = clean('awb', 80);
  const dispatch = dDate || courier || awb ? [dDate, courier, awb ? `AWB ${awb}` : ''].filter(Boolean).join(', ') : null;
  const label = `${TYPE_LABEL[smp!.type] || 'Sample'} sample${smp!.round > 1 ? ` ${smp!.round}` : ''}`.replace('sample sample', 'sample').replace(/^(Shipment sample|Wash sample|Sample) sample/, '$1');
  const comments = clean('comments', 4000) || smp!.comments || null;

  let pdf: { path: string; filename: string; bytes: number };
  try {
    const buf = await sampleFormPdf({ company: me.tenant.name, customer: party!.name, code: s!.code, name: s!.name, season: s!.season || null, sample: label, size: smp!.size, colourway: smp!.colourway, maker: smp!.maker?.name || null, version: against?.version ?? null, date: today, dispatch, rows: rows.map((m) => ({ code: m.pom_code, name: m.pom_name, spec: m.spec, tolm: m.tol_minus, tolp: m.tol_plus, measured: m.measured, unit: m.unit, pass: m.pass, comment: m.comment })), comments, preparedBy: who });
    const filename = `${s!.code.replace(/[^A-Za-z0-9._-]+/g, '-')}-${smp!.type}${smp!.round > 1 ? `-${smp!.round}` : ''}-sample-review-form.pdf`;
    const key = `${T}/${styleId}/packs/${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}.pdf`;
    const { error: ue } = await admin.storage.from('merch-development').upload(key, buf, { contentType: 'application/pdf' });
    if (ue) throw new Error(ue.message);
    pdf = { path: key, filename, bytes: buf.length };
  } catch (e) { console.error('[sample] form pdf failed', e instanceof Error ? e.message : e); return back({ error: t('sendPdfFailed') }); }

  // the same review as one JSON file for a receiving system or agent (lib/exchange-json.ts)
  let js: { path: string; filename: string; bytes: number } | null = null;
  if (form.get('json')) {
    try {
      const buf = jsonBytes(sampleReviewJson({ code: s!.code, name: s!.name, season: s!.season || null, sample: { type: smp!.type, round: smp!.round, size: smp!.size, colourway: smp!.colourway, maker: smp!.maker?.name || null, made_to_version: against?.version ?? null, dispatch }, rows: rows.map((m) => ({ code: m.pom_code, name: m.pom_name, spec: m.spec, tolm: m.tol_minus, tolp: m.tol_plus, measured: m.measured, unit: m.unit, pass: m.pass, comment: m.comment })), comments, preparedBy: who }, { from: me.tenant.name, to: party!.name, generated_at: new Date().toISOString(), files: [{ filename: pdf.filename, role: 'sample_review_pdf' }, ...files.map((f) => ({ filename: f.filename || 'file', role: f.kind }))] }));
      const key = `${T}/${styleId}/packs/${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}.json`;
      const { error: ue } = await admin.storage.from('merch-development').upload(key, buf, { contentType: 'application/json' });
      if (ue) throw new Error(ue.message);
      js = { path: key, filename: pdf.filename.replace(/\.pdf$/, '.json'), bytes: buf.length };
    } catch (e) { console.error('[sample] json failed', e instanceof Error ? e.message : e); await admin.storage.from('merch-development').remove([pdf.path]); return back({ error: t('sendJsonFailed') }); }
  }
  const made = [pdf.path, ...(js ? [js.path] : [])];
  // the customer's latest message on this style: the reply goes out in that conversation, from that mailbox
  const { data: recMsgs } = await admin.from('records').select('source_message_id').eq('tenant_id', T).eq('style_id', styleId).not('source_message_id', 'is', null);
  const msgIds = [...new Set((recMsgs || []).map((x) => x.source_message_id as string))];
  const { data: last } = await admin.from('messages').select('id, channel_id, contact_id').eq('tenant_id', T).eq('direction', 'in').eq('party_id', party!.id).not('channel_id', 'is', null).or(`style_id.eq.${styleId}${msgIds.length ? `,id.in.(${msgIds.join(',')})` : ''}`).order('created_at', { ascending: false }).limit(1).maybeSingle();
  const route = last ? null : await packRoute(admin, T, me.user.id, party!.id, STREAM);
  // new mail goes to the person who handles this subject; a reply greets the person who wrote last
  const lastFrom = (last?.contact_id as string | null | undefined) || null;
  const { data: contact } = route?.contactId || lastFrom
    ? await admin.from('contacts').select('id, name').eq('tenant_id', T).eq('id', (route?.contactId || lastFrom) as string).maybeSingle()
    : await admin.from('contacts').select('id, name').eq('tenant_id', T).eq('party_id', party!.id).order('is_primary', { ascending: false }).limit(1).maybeSingle();

  const size = files.reduce((n, f) => n + (f.bytes || 0), 0) + pdf.bytes + (js?.bytes || 0);
  const { data: box } = last ? await admin.from('channels').select('kind').eq('id', last.channel_id).maybeSingle() : { data: route?.box || null };
  const cap = capFor(box?.kind);
  if (size > cap) { await admin.storage.from('merch-development').remove(made); back({ error: t('sendTooBig', { size: mb(size), cap: mb(cap) }) }); }

  const measured = rows.filter((m) => m.measured != null), out = rows.filter((m) => m.pass === false);
  const names = [pdf.filename, ...(js ? [js.filename] : []), ...files.map((f) => f.filename || 'file')];
  const english = [
    'Hello,',
    '',
    `The ${label.toLowerCase()}${smp!.size ? `, size ${smp!.size}` : ''}${smp!.colourway ? `, ${smp!.colourway}` : ''}, for ${s!.code}${s!.name ? ` ${s!.name}` : ''} is ready for your review${against ? `. It was made to tech pack v${against.version}` : ''}.${dispatch ? ` It was dispatched to you: ${dispatch}.` : ''}`,
    '',
    'Attached:',
    ...names.map((n, i) => `${i + 1}. ${n}${i === 0 ? ': our measurements against the specification, our comments, and a box for your decision' : js && n === js.filename ? ': the same review as data, for your system' : ''}`),
    '',
    measured.length ? `We measured ${measured.length} point${measured.length === 1 ? '' : 's'}: ${measured.length - out.length} within tolerance${out.length ? `, ${out.length} outside (${out.map((m) => `${m.pom_code ? `${m.pom_code} ` : ''}${m.pom_name} ${(() => { const d = diffOf(m); return d == null ? '' : `${d > 0 ? '+' : ''}${n1(d)}${m.unit ? ` ${m.unit}` : ''}`; })()}`.trim()).join('; ')})` : ''}.` : '',
    comments ? `Our comments: ${comments}` : '',
    '',
    'Please review the sample and reply with your decision: approved, approved with comments, or rejected, with any comments. You can also fill in the form and send it back.',
  ].filter((l, i, a) => !(l === '' && a[i - 1] === '')).join('\n');
  const sig = { agent: '', signer: me.membership.display_name || null, company: me.tenant.name };
  const lang = (party!.lang || 'en').slice(0, 5);
  let text = english;
  if (lang !== 'en' && (hasLlm() || process.env.DEEPSEEK_API_KEY)) {
    try { const r = await translate(english, lang, 'en'); await recordUsage(T, { tokensIn: r.usage.tokensIn, tokensOut: r.usage.tokensOut, cost: r.usage.cost }, 'pack'); text = r.text; }
    catch (e) { console.error('[sample] translation failed', e instanceof Error ? e.message : e); }
  }
  const body = greet(signOff(text, sig), contact?.name || null), body_en = greet(signOff(english, sig), contact?.name || null);
  const g = await gateOf(T, 'development', STREAM);
  const title = `${s!.code} ${label.toLowerCase()}: review form for your decision`;
  const impact = `${party!.name} decides on the sample from this. ${names.length} file${names.length === 1 ? '' : 's'} attached (${mb(size)}): ${names.join(', ').slice(0, 300)}. The form is fixed when drafted: an edit to the message does not change it. ${last ? 'It goes out as a reply in the conversation the customer last wrote in on this style. ' : !route?.box ? 'No mailbox is connected for the person who drafted it, so it will wait after approval. ' : !route?.to ? 'The customer has no email address on file, so it will wait after approval. ' : 'The customer has not written on this style, so it goes as new mail. '}Their decision is recorded by a person on the sample page when they answer.`;
  const { data: dr, error } = await admin.from('drafts').insert({ ...ccFields(await suggestCc(admin, T, { partyId: party!.id, stream: STREAM, styleId, sourceMessageId: last?.id || null, to: route?.to || null, toContactId: contact?.id || null, from: route?.box?.account || null })), tenant_id: T, role: 'merchandiser', priority: 2, stream: STREAM, track: 'development', style_id: styleId, party_id: party!.id, contact_id: contact?.id || null, source_message_id: last?.id || null, title, impact, body, body_en, lang: text === english ? 'en' : lang, gate_level: g.level, channel_id: route?.box && route.to ? route.box.id : null, to_addr: route?.box && route.to ? route.to : null }).select('id, seq').single();
  if (error || !dr) { await admin.storage.from('merch-development').remove(made); return back({ error: error?.message || 'draft failed' }); }
  const { error: fe } = await admin.from('draft_attachments').insert([
    { tenant_id: T, draft_id: dr.id, record_id: null, storage_path: pdf.path, mime: 'application/pdf', filename: pdf.filename, bytes: pdf.bytes },
    ...(js ? [{ tenant_id: T, draft_id: dr.id, record_id: null, storage_path: js.path, mime: 'application/json', filename: js.filename, bytes: js.bytes }] : []),
    ...files.map((f) => ({ tenant_id: T, draft_id: dr.id, record_id: f.id, storage_path: null, mime: null, filename: f.filename, bytes: f.bytes })),
  ]);
  if (fe) { await admin.from('drafts').delete().eq('id', dr.id); await admin.storage.from('merch-development').remove(made); return back({ error: fe.message }); }
  await sb.rpc('ledger_append', { p_tenant: T, p_channel: 'Console', p_actor: who, p_actor_user: me.user.id, p_counterparty: party!.name, p_stream: STREAM, p_order: null, p_what: `Draft Q-${dr.seq}: ${label} for ${s!.code} to the customer for their decision, with the sample review form${files.length ? ` and ${files.length} file${files.length === 1 ? '' : 's'}` : ''}`, p_gate: `L${g.level}${g.locked != null ? ' · capped' : ''}`, p_gated: true, p_ref: { draft_id: dr.id, sample_id: sid, files: names }, p_track: 'development', p_style: styleId });
  redirect(`/app/${slug}/queue?drafted=${dr.seq}#q-${dr.seq}`);
}
