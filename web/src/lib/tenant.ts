// Who is signed in, which tenants they belong to, and whether they run the VIA admin console.
import { cache } from 'react';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { supabaseServer, supabaseAdmin, requestUser } from './supabase/server';
import { activeSupportGrant } from './support';

export type Role = 'owner' | 'manager' | 'merchandiser' | 'qc' | 'compliance' | 'logistics' | 'viewer' | 'partner';
export type Membership = { id: string; tenant_id: string; role: Role; display_name: string | null; initials: string | null; title: string | null; locale: string | null; scopes: { parties?: string[] }; user_id?: string; phone?: string | null; avatar_path?: string | null; tracks: string[]; tenants: { id: string; slug: string; name: string; kind: string; locale: string; tz: string; currency: string; logo_path?: string | null; settings?: { network_only?: boolean } | null } };

// cache(): layout and page both call this; one lookup per request.
export const me = cache(async function me() {
  const [sb, user] = await Promise.all([supabaseServer(), requestUser()]);
  if (!user) return null;
  const [{ data: memberships }, { data: admin }] = await Promise.all([
    sb.from('memberships').select('id, tenant_id, user_id, role, display_name, initials, title, locale, scopes, phone, avatar_path, tracks, tenants(id, slug, name, kind, locale, tz, currency, logo_path, settings)').eq('user_id', user.id),
    sb.from('platform_admins').select('user_id').eq('user_id', user.id).maybeSingle(),
  ]);
  return { user, memberships: (memberships || []) as unknown as Membership[], isAdmin: !!admin };
});

export async function requireMe() {
  const m = await me();
  if (!m) redirect('/login');
  return m;
}

// The member a VIA admin is viewing the workspace as (cookie set by setViewAs), checked to belong to this company.
async function viewedMember(slug: string): Promise<Membership | null> {
  const asId = (await cookies()).get(`merch_viewas_${slug}`)?.value;
  if (!asId) return null;
  const sb = await supabaseServer();
  const { data: row } = await sb.from('memberships').select('id, tenant_id, user_id, role, display_name, initials, title, locale, scopes, phone, avatar_path, tracks, tenants(id, slug, name, kind, locale, tz, currency, logo_path, settings)').eq('id', asId).maybeSingle();
  const mm = row as unknown as Membership | null;
  return mm && mm.tenants?.slug === slug ? { ...mm, display_name: `${mm.display_name || 'member'} (viewed by VIA Labs)` } : null;
}

// Partners (people at a customer or supplier, role 'partner') reach only the shared compliance portal:
// every other page and action sends them there. Pass { partner: true } only from the portal and the layout.
// A network-only company (lib/network/join.ts) reaches only its network page: pass { network: true } from it,
// its actions and the layout.
export async function requireTenant(slug: string, opts: { partner?: boolean; network?: boolean } = {}) {
  const r = await requireTenantInner(slug, opts);
  if (r.tenant.settings?.network_only && !opts.network) redirect(`/app/${slug}/network`);
  return r;
}

async function requireTenantInner(slug: string, opts: { partner?: boolean }) {
  const m = await requireMe();
  const membership = m.memberships.find((x) => x.tenants.slug === slug);
  if (membership?.role === 'partner' && !opts.partner) redirect(`/app/${slug}/shared`);
  // VIA staff who are not members open a workspace only under support access the company granted
  // (merch.support_access, 72 hours, revocable). The database policies enforce the same rule for reads;
  // this keeps the app honest too, and records the first opening on the company's ledger.
  if (m.isAdmin && !membership) {
    const sb = await supabaseServer();
    const { data: t } = await sb.from('tenants').select('id, slug, name, kind, locale, tz, currency, logo_path, settings').eq('slug', slug).maybeSingle();
    if (!t) redirect('/app');
    const grant = await activeSupportGrant(t.id);
    if (!grant) redirect(`/admin/tenants/${t.id}?error=${encodeURIComponent('This company has not granted support access. Request it below; an owner or manager decides.')}`);
    if (!grant.opened_at) {
      const admin = supabaseAdmin();
      await admin.from('support_access').update({ opened_at: new Date().toISOString() }).eq('id', grant.id);
      await admin.rpc('ledger_append', { p_tenant: t.id, p_channel: 'Console', p_actor: `VIA Labs (${m.user.email})`, p_actor_user: m.user.id, p_counterparty: null, p_stream: 'Setup', p_order: null, p_what: `VIA Labs opened the workspace under support access (until ${new Date(grant.expires_at!).toLocaleString('en-GB')}): ${grant.reason}`, p_gate: 'ADMIN', p_gated: true, p_ref: { support_access: grant.id } });
    }
    const as = await viewedMember(slug);
    if (as?.role === 'partner' && !opts.partner) redirect(`/app/${slug}/shared`);
    if (as) return { ...m, membership: as, tenant: as.tenants, viewingAs: as.id, support: grant };
    return { ...m, membership: { id: 'admin', tenant_id: t.id, role: 'manager' as Role, display_name: 'VIA Labs', initials: 'VIA', title: 'VIA Labs', locale: null, scopes: {}, tracks: ['production', 'development'], tenants: t } as Membership, tenant: t, viewingAs: null as string | null, support: grant };
  }
  if (!membership) redirect('/app');
  // a VIA admin who is also a member of this company can view it as another member too (the View as menu)
  if (m.isAdmin) { const as = await viewedMember(slug); if (as?.role === 'partner' && as.id !== membership.id && !opts.partner) redirect(`/app/${slug}/shared`); if (as && as.id !== membership.id) return { ...m, membership: as, tenant: as.tenants, viewingAs: as.id, support: null as Awaited<ReturnType<typeof activeSupportGrant>> }; }
  return { ...m, membership, tenant: membership.tenants, viewingAs: null as string | null, support: null as Awaited<ReturnType<typeof activeSupportGrant>> };
}

// The person whose view this is: the member a VIA admin is viewing as, else the signed-in person.
export function viewerOf(ctx: { membership: Membership; user: { id: string }; viewingAs: string | null }) {
  return { role: ctx.membership.role, userId: (ctx.viewingAs && ctx.membership.user_id) || ctx.user.id, scope: scopeOf(ctx.membership) };
}

// Which customers a person sees: null means all (owners, managers, unscoped members).
export function scopeOf(m: Pick<Membership, 'role' | 'scopes'>): string[] | null {
  if (['owner', 'manager'].includes(m.role)) return null;
  const p = m.scopes?.parties;
  return p && p.length ? p : null;
}

export async function requireAdmin() {
  const m = await requireMe();
  if (!m.isAdmin) redirect('/app');
  return m;
}
