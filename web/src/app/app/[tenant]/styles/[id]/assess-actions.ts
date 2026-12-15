'use server';
import { suggestCc, ccFields } from '@/lib/cc-suggest';
// What a person does with a tech pack's findings (lib/assess.ts, migration 0040): send the chosen questions to
// the customer as one draft in the approval queue, record the customer's answer, dismiss a finding, or run the
// check again. Findings are written only here, under the service role after a role check; every action is a
// ledger row on the development track. The draft is never sent from here: the gate and a person decide.
import { signOff, greet } from '@/lib/agents/signoff';
import { packRoute } from '@/lib/pack-load';
import { redirect } from 'next/navigation';
import { after } from 'next/server';
import { revalidatePath } from 'next/cache';
import { getTranslations } from 'next-intl/server';
import { requireTenant } from '@/lib/tenant';
import { supabaseServer, supabaseAdmin } from '@/lib/supabase/server';
import { recordUsage, translate, hasLlm } from '@/lib/llm';
import { gateOf } from '@/lib/agents/tools';
import { querySheet } from '@/lib/assess';
import { techPackOf, type RecordParsed } from '@/lib/records';
import { developBriefJob, hasBriefAddon } from '@/lib/develop-job';
import { assessRecordJob } from '@/lib/assess-job';

type Me = Awaited<ReturnType<typeof requireTenant>>;
const CAN_WRITE = ['owner', 'manager', 'merchandiser', 'qc', 'compliance', 'logistics'];
const STREAM = 'Tech packs and specs';
const who = (me: Me) => me.membership.display_name || me.user.email || 'member';
const pathOf = (slug: string, style: string, id: string) => `/app/${slug}/styles/${style}/records/${id}`;
function back(path: string, q: Record<string, string>): never { redirect(`${path}?${new URLSearchParams(q)}`); }
async function ledger(me: Me, styleId: string, what: string, gate: string, ref: Record<string, unknown>, counterparty: string | null = null) {
  const sb = await supabaseServer();
  await sb.rpc('ledger_append', { p_tenant: me.tenant.id, p_channel: 'Console', p_actor: who(me), p_actor_user: me.user.id, p_counterparty: counterparty, p_stream: STREAM, p_order: null, p_what: what, p_gate: gate, p_gated: true, p_ref: ref, p_track: 'development', p_style: styleId });
}
async function open(form: FormData) {
  const slug = String(form.get('tenant')), styleId = String(form.get('style')), id = String(form.get('id'));
  const me = await requireTenant(slug), t = await getTranslations('styles');
  const path = pathOf(slug, styleId, id);
  if (!CAN_WRITE.includes(me.membership.role) || me.membership.id === 'admin') back(path, { error: t('viewer') });
  const sb = await supabaseServer();
  const { data: r } = await sb.from('records').select('id, kind, title, filename, version, confirmed_at').eq('tenant_id', me.tenant.id).eq('id', id).eq('style_id', styleId).maybeSingle();
  if (!r) back(path, { error: 'not found' });
  return { slug, styleId, id, me, t, path, r: r! };
}

// The ticked questions, as the person left them, become one draft to the style's customer.
export async function askFindings(form: FormData) {
  const { styleId, id, me, t, path, r } = await open(form);
  const admin = supabaseAdmin(), T = me.tenant.id;
  const ids = form.getAll('f').map(String).filter((x) => /^[0-9a-f-]{36}$/i.test(x));
  if (!ids.length) back(path, { error: t('assess.pickOne') });
  const [{ data: rows }, { data: s }] = await Promise.all([
    admin.from('record_findings').select('id, question, status, severity').eq('tenant_id', T).eq('record_id', id).in('id', ids).eq('status', 'open'),
    admin.from('styles').select('id, code, name, customer_id').eq('tenant_id', T).eq('id', styleId).maybeSingle(),
  ]);
  if (!rows?.length || !s) back(path, { error: t('assess.pickOne') });
  if (!s!.customer_id) back(path, { error: t('assess.noCustomer') });
  // the person at the customer who handles tech packs, else the main contact; greeted and addressed alike
  const [{ data: party }, route] = await Promise.all([
    admin.from('parties').select('id, name, lang').eq('tenant_id', T).eq('id', s!.customer_id).maybeSingle(),
    packRoute(admin, T, me.user.id, s!.customer_id as string, STREAM),
  ]);
  const contact = route.contactId ? { id: route.contactId, name: route.contactName } : null;
  if (!party) back(path, { error: t('assess.noCustomer') });
  // in the order shown on the page, each in the person's wording when they changed it
  const picked = ids.map((x) => rows!.find((f) => f.id === x)).filter((f): f is NonNullable<typeof f> => !!f).map((f) => ({ id: f.id, question: String(form.get(`q_${f.id}`) || '').trim().slice(0, 900) || f.question, blocker: f.severity === 'blocker' }));
  // a tech pack we proposed from a brief goes out with a short summary of the proposal, not as "your tech pack"
  const { data: full } = await admin.from('records').select('kind, parsed').eq('tenant_id', T).eq('id', id).maybeSingle();
  const own = techPackOf(full as { kind: string; parsed: RecordParsed | null } | null);
  const sheet = querySheet({ code: s!.code, name: s!.name }, r.confirmed_at ? `${r.kind.replace('_', ' ')} v${r.version}` : r.title || r.filename, picked.map((f) => ({ text: f.question, blocker: f.blocker })), own?.proposed_from ? own : null);
  // signed by the person who sends the questions
  const english = signOff(greet(`Hello,\n\n${sheet}`, (contact as { name?: string | null } | null)?.name), { agent: '', signer: me.membership.display_name || null, company: me.tenant.name });
  const lang = (party!.lang || 'en').slice(0, 5);
  let body = english, body_en: string | null = english;
  if (lang !== 'en') {
    if (!hasLlm() && !process.env.DEEPSEEK_API_KEY) body_en = english;
    else {
      try { const { text, usage } = await translate(english, lang, 'en'); await recordUsage(T, { tokensIn: usage.tokensIn, tokensOut: usage.tokensOut, cost: usage.cost }, 'query'); body = text; }
      catch (e) { console.error('[assess] query sheet translation failed', e instanceof Error ? e.message : e); }
    }
  }
  const g = await gateOf(T, 'development', STREAM);
  const title = `Questions on ${s!.code} ${r.kind.replace('_', ' ')} (${picked.length})`;
  // it answers no incoming message, so it goes as new mail from the asker's own mailbox once approved
  const { data: dr, error } = await admin.from('drafts').insert({ ...ccFields(await suggestCc(admin, T, { partyId: party!.id, stream: STREAM, styleId, sourceMessageId: null, to: route.to, toContactId: route.contactId || contact?.id || null, from: route.box?.account || null })), tenant_id: T, role: 'merchandiser', priority: 2, stream: STREAM, track: 'development', style_id: styleId, party_id: party!.id, contact_id: route.contactId || contact?.id || null, channel_id: route.box?.id || null, to_addr: route.box ? route.to : null, title, impact: 'The sample cannot be started correctly until these are answered.', body, body_en, lang: body === english ? 'en' : lang, gate_level: g.level }).select('id, seq').single();
  if (error || !dr) back(path, { error: error?.message || 'draft failed' });
  await admin.from('record_findings').update({ status: 'asked', draft_id: dr!.id, decided_by: me.user.id, decided_by_name: who(me), decided_at: new Date().toISOString() }).eq('tenant_id', T).in('id', picked.map((f) => f.id)).eq('status', 'open');
  // keep the wording that went out
  await Promise.all(picked.map((f) => admin.from('record_findings').update({ question: f.question }).eq('tenant_id', T).eq('id', f.id)));
  await ledger(me, styleId, `Draft Q-${dr!.seq}: ${title}`, `L${g.level}${g.locked != null ? ' · capped' : ''}`, { draft_id: dr!.id, record_id: id, findings: picked.map((f) => f.id) }, party!.name);
  revalidatePath(path);
  back(path, { asked: String(dr!.seq) });
}

// The customer's answer, typed by the person who has it, or a finding set aside as not needed.
export async function decideFinding(form: FormData) {
  const { styleId, id, me, t, path } = await open(form);
  const admin = supabaseAdmin(), T = me.tenant.id;
  const fid = String(form.get('finding')), dismiss = form.get('do') === 'dismiss';
  const answer = String(form.get('answer') || '').trim().slice(0, 2000);
  if (!dismiss && !answer && form.get('do') !== 'unmatch') back(path, { error: t('assess.needAnswer') });
  const { data: f } = await admin.from('record_findings').select('id, detail, status, proposed_answer, proposed_message_id').eq('tenant_id', T).eq('record_id', id).eq('id', fid).maybeSingle();
  if (!f || f.status === 'answered' || f.status === 'dismissed') back(path, { saved: '1' });
  // "Not an answer": the proposed answer from the customer's reply is set aside and the point stays open
  if (form.get('do') === 'unmatch') {
    if (f!.proposed_answer) {
      await admin.from('record_findings').update({ proposed_answer: null, proposed_quote: null, proposed_from: null, proposed_message_id: null, proposed_at: null }).eq('tenant_id', T).eq('id', fid);
      await ledger(me, styleId, `Proposed answer set aside as not an answer: ${f!.detail.slice(0, 200)}`, 'PERSON', { record_id: id, finding_id: fid, message_id: f!.proposed_message_id });
    }
    revalidatePath(path);
    back(path, { saved: '1' });
  }
  // an answer confirmed from the customer's reply keeps the message it came from
  const fromReply = !dismiss && !!f!.proposed_answer;
  const { error } = await admin.from('record_findings').update({ status: dismiss ? 'dismissed' : 'answered', answer: dismiss ? null : answer, answer_message_id: fromReply ? f!.proposed_message_id : null, decided_by: me.user.id, decided_by_name: who(me), decided_at: new Date().toISOString() }).eq('tenant_id', T).eq('id', fid);
  if (error) back(path, { error: error.message });
  await ledger(me, styleId, dismiss ? `Finding dismissed: ${f!.detail.slice(0, 200)}` : `${fromReply ? (answer === f!.proposed_answer ? 'Answer confirmed from the customer\'s reply' : 'Answer from the customer\'s reply corrected and confirmed') : 'Answer recorded'}: ${f!.detail.slice(0, 160)} → ${answer.slice(0, 300)}`, 'PERSON', { record_id: id, finding_id: fid, ...(fromReply ? { message_id: f!.proposed_message_id } : {}) });
  revalidatePath(path);
  back(path, { saved: '1' });
}

// Every proposed answer on this document, confirmed as written, in one step.
export async function confirmProposed(form: FormData) {
  const { styleId, id, me, path } = await open(form);
  const admin = supabaseAdmin(), T = me.tenant.id;
  const { data: rows } = await admin.from('record_findings').select('id, detail, proposed_answer, proposed_message_id').eq('tenant_id', T).eq('record_id', id).in('status', ['open', 'asked']).not('proposed_answer', 'is', null);
  const at = new Date().toISOString();
  for (const f of rows || []) {
    const { error } = await admin.from('record_findings').update({ status: 'answered', answer: f.proposed_answer, answer_message_id: f.proposed_message_id, decided_by: me.user.id, decided_by_name: who(me), decided_at: at }).eq('tenant_id', T).eq('id', f.id).in('status', ['open', 'asked']);
    if (!error) await ledger(me, styleId, `Answer confirmed from the customer's reply: ${f.detail.slice(0, 160)} → ${String(f.proposed_answer).slice(0, 300)}`, 'PERSON', { record_id: id, finding_id: f.id, message_id: f.proposed_message_id });
  }
  revalidatePath(path);
  back(path, { saved: '1' });
}

export async function reassessRecord(form: FormData) {
  const { id, path } = await open(form);
  after(() => assessRecordJob(id));
  back(path, { checking: '1' });
}

// Brief to tech pack (add-on brief_tech_pack): a person asks for the proposal, or for a fresh one, from the brief's page.
export async function developBrief(form: FormData) {
  const { id, path, me, t, r } = await open(form);
  if (r.kind !== 'brief') back(path, { error: 'not a brief' });
  if (!(await hasBriefAddon(me.tenant.id))) back(path, { error: t('develop.addonOff') });
  after(() => developBriefJob(id, true));
  back(path, { developing: '1' });
}
