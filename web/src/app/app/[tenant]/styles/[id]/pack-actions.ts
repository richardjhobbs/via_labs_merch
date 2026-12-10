'use server';
// The pack for the factory or one supplier as ONE gated draft (lib/pack.ts): the confirmed tech pack with the
// customer's confirmed answers beside each section, in the recipient's language, in the approval queue. Nothing
// is sent from here: the gate and a person decide. A ledger row on the development track.
import { redirect } from 'next/navigation';
import { getTranslations } from 'next-intl/server';
import { requireTenant } from '@/lib/tenant';
import { supabaseServer, supabaseAdmin } from '@/lib/supabase/server';
import { recordUsage, translate, hasLlm } from '@/lib/llm';
import { gateOf } from '@/lib/agents/tools';
import { loadPack } from '@/lib/pack-load';
import { packText, packCount } from '@/lib/pack';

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
  const { data: contact } = await admin.from('contacts').select('id').eq('tenant_id', T).eq('party_id', party.id).order('is_primary', { ascending: false }).limit(1).maybeSingle();
  const english = packText(pack, me.tenant.name);
  const lang = (party.lang || 'en').slice(0, 5);
  let body = english;
  if (lang !== 'en' && (hasLlm() || process.env.DEEPSEEK_API_KEY)) {
    try { const { text, usage } = await translate(english, lang, 'en'); await recordUsage(T, { tokensIn: usage.tokensIn, tokensOut: usage.tokensOut, cost: usage.cost }, 'pack'); body = text; }
    catch (e) { console.error('[pack] translation failed', e instanceof Error ? e.message : e); }
  }
  const g = await gateOf(T, 'development', STREAM);
  const n = packCount(pack);
  const title = `${own ? 'Materials extract' : 'Tech pack'} for ${L.style!.code}${L.version ? ` v${L.version}` : ''}${n ? ` with ${n} confirmed point${n === 1 ? '' : 's'}` : ''}`;
  const impact = `${party.name} works from this. ${L.open ? `${L.open} point${L.open === 1 ? ' is' : 's are'} still open with the customer and not in it. ` : ''}${body === english && lang !== 'en' ? 'It could not be translated and is in English. ' : ''}Check it against the tech pack before approving.`;
  const { data: dr, error } = await admin.from('drafts').insert({ tenant_id: T, role: 'merchandiser', priority: 2, stream: STREAM, track: 'development', style_id: styleId, party_id: party.id, contact_id: contact?.id || null, title, impact, body, body_en: english, lang: body === english ? 'en' : lang, gate_level: g.level }).select('id, seq').single();
  if (error || !dr) back({ error: error?.message || 'draft failed' });
  await sb.rpc('ledger_append', { p_tenant: T, p_channel: 'Console', p_actor: me.membership.display_name || me.user.email || 'member', p_actor_user: me.user.id, p_counterparty: party.name, p_stream: STREAM, p_order: null, p_what: `Draft Q-${dr!.seq}: ${title}`, p_gate: `L${g.level}${g.locked != null ? ' · capped' : ''}`, p_gated: true, p_ref: { draft_id: dr!.id, record_id: L.recordId, extract: own, clarifications: n }, p_track: 'development', p_style: styleId });
  back({ drafted: String(dr!.seq) });
}
