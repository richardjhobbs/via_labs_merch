// Joining the VIA network without the full workspace (founder, 18 Dec 2026; docs/public-agent.md "Two ways onto
// the network", the direct lane). A factory, trading company or buying office signs up on the landing page, proves
// its email with the sign-in code and gets a network-only company: the network page alone, where the agent drafts
// its profile from its own files or website, a person publishes it, and the agent's credit balance is topped up
// by card on the VIA network. It never gets the workspace, the assistant or any connector.
import { supabaseAdmin } from '@/lib/supabase/server';
import { sendMail, brandedHtml } from '@/lib/mail';

export const JOIN_KINDS = ['factory', 'trading', 'buying_office'] as const;
export type JoinKind = (typeof JOIN_KINDS)[number];
export const JOIN_SOURCE = 'network';
export const SIGNUPS_PER_IP_PER_DAY = 5;
export const SIGNUPS_PER_EMAIL_PER_DAY = 3;

/** Pure: a slug from a company name, 3 to 40 of a-z, 0-9 and hyphens. */
export function slugBase(name: string): string {
  const s = name.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 34).replace(/-+$/g, '');
  return s.length >= 3 ? s : `maker-${s || 'co'}`.slice(0, 34);
}

async function freeSlug(name: string): Promise<string> {
  const sb = supabaseAdmin();
  const base = slugBase(name);
  for (let i = 0; i < 20; i++) {
    const slug = i === 0 ? base : `${base}-${i + 1}`;
    const { data } = await sb.from('tenants').select('id').eq('slug', slug).maybeSingle();
    if (!data) return slug;
  }
  return `${base}-${crypto.randomUUID().slice(0, 6)}`;
}

const initialsOf = (s: string) => s.split(/[\s@.]+/).filter(Boolean).slice(0, 2).map((x) => x[0]?.toUpperCase()).join('');

export type FinishResult = { ok: true; slug: string } | { ok: false; error: 'not_found' | 'email' | 'failed' };

/**
 * Turns a verified sign-up into its company. The request is claimed with one compare-and-set update, so a
 * double click or a second tab makes one company; a request already done sends its own person to it.
 */
export async function finishJoin(requestId: string, user: { id: string; email?: string | null }): Promise<FinishResult> {
  const sb = supabaseAdmin();
  const { data: req } = await sb.from('access_requests').select('id, company, kind, name, email, country, url, status, tenant_id, source').eq('id', requestId).maybeSingle();
  if (!req || req.source !== JOIN_SOURCE) return { ok: false, error: 'not_found' };
  if ((user.email || '').toLowerCase() !== String(req.email).toLowerCase()) return { ok: false, error: 'email' };
  if (req.tenant_id) {
    const { data: t } = await sb.from('tenants').select('slug').eq('id', req.tenant_id).maybeSingle();
    const { data: mem } = await sb.from('memberships').select('id').eq('tenant_id', req.tenant_id).eq('user_id', user.id).maybeSingle();
    return t && mem ? { ok: true, slug: t.slug as string } : { ok: false, error: 'not_found' };
  }
  const { data: claimed } = await sb.from('access_requests').update({ status: 'contacted' }).eq('id', req.id).eq('status', 'new').is('tenant_id', null).select('id');
  if (!claimed?.length) return { ok: false, error: 'failed' };
  try {
    const slug = await freeSlug(req.company as string);
    const { data: t, error } = await sb.from('tenants').insert({
      name: req.company, slug, kind: req.kind, plan: 'trial',
      settings: { network_only: true, features: { network_profile: true } },
    }).select('id').single();
    if (error || !t) throw new Error(error?.message || 'tenant');
    const name = (req.name as string) || (req.email as string);
    const { error: mErr } = await sb.from('memberships').insert({ tenant_id: t.id, user_id: user.id, role: 'owner', display_name: name, initials: initialsOf(name) });
    if (mErr) throw new Error(mErr.message);
    await sb.rpc('ledger_append', { p_tenant: t.id, p_channel: 'Web', p_actor: name, p_actor_user: user.id, p_counterparty: null, p_stream: 'Setup', p_order: null, p_what: `Company created to join the VIA network (network only), signed up by ${req.email}`, p_gate: 'PERSON · signup', p_gated: false, p_ref: { access_request: req.id } });
    await sb.from('access_requests').update({ status: 'provisioned', tenant_id: t.id }).eq('id', req.id);
    const to = process.env.ADMIN_NOTIFY_EMAIL;
    const site = (process.env.NEXT_PUBLIC_APP_URL || 'https://merch.getvia.xyz').replace(/\/$/, '');
    if (to) await sendMail({ to, subject: `VIA network sign-up: ${req.company}`, text: `${name} <${req.email}>\n${req.kind}${req.country ? ', ' + req.country : ''}${req.url ? '\n' + req.url : ''}\n\nNetwork-only company created: ${site}/admin/tenants/${t.id}`,
      html: brandedHtml({ title: `Network sign-up: ${req.company}`, paragraphs: [`${name} <${req.email}>`, `${String(req.kind).replace('_', ' ')}${req.country ? ', ' + req.country : ''}${req.url ? ' · ' + req.url : ''}`, 'A network-only company was created. It can publish only after you approve its profile in the console.'], cta: { label: 'Open the company', url: `${site}/admin/tenants/${t.id}` } }) }).catch((e) => console.error('[join] alert to VIA not sent:', e instanceof Error ? e.message : e));
    return { ok: true, slug };
  } catch (e) {
    console.error('[join] could not create the company:', e instanceof Error ? e.message : e);
    await sb.from('access_requests').update({ status: 'new' }).eq('id', req.id).is('tenant_id', null);
    return { ok: false, error: 'failed' };
  }
}
