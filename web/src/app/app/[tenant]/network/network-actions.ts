'use server';
// The company's public profile on the VIA network (docs/public-agent.md, Stage A). Owners and managers of the
// company only, never VIA Labs under support access and never a member being viewed as: what the company shows
// the world is its own decision. Save keeps a draft; Publish sends the checked profile to the network and writes
// a ledger row; Take off asks the network to withdraw it and writes a ledger row. Read hands the company's own
// profile file or website to the agent, which writes the draft (draftFromSources); it never publishes.
import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { requireTenant } from '@/lib/tenant';
import { supabaseAdmin } from '@/lib/supabase/server';
import { hasFeature, type TenantSettings } from '@/lib/features';
import { parseDraft, clean } from '@/lib/network/form';
import { buildProfile, pushToNetwork, kindCanPublish, loadNetworkRow, draftFromSources } from '@/lib/network/profile-db';
import { readSite } from '@/lib/network/site-read';
import type { Source } from '@/lib/network/reading';
import { documentContent } from '@/lib/documents';
import { PUBLISH_PATH, WITHDRAW_PATH } from '@/lib/network/maker-profile';

export async function saveNetwork(form: FormData) {
  const slug = String(form.get('slug'));
  const intent = String(form.get('intent') || 'save');
  const back = (q: string) => redirect(`/app/${slug}/network?${q}`);
  const { tenant, membership, user, viewingAs } = await requireTenant(slug, { network: true });
  if (viewingAs || membership.id === 'admin' || !['owner', 'manager'].includes(membership.role)) back('err=role');
  const admin = supabaseAdmin();
  const { data: tn } = await admin.from('tenants').select('settings, kind').eq('id', tenant.id).single();
  if (!hasFeature(tn?.settings as TenantSettings, 'network_profile')) back('err=feature');
  if (!kindCanPublish(String(tn?.kind))) back('err=kind');
  const who = membership.display_name || user.email || 'member';
  const now = new Date().toISOString();
  const ledger = (what: string, ref: Record<string, unknown>) => admin.rpc('ledger_append', { p_tenant: tenant.id, p_channel: 'Workspace', p_actor: who, p_actor_user: user.id, p_counterparty: 'VIA network', p_stream: 'Setup', p_order: null, p_what: what, p_gate: 'ADMIN', p_gated: true, p_ref: ref });

  if (intent === 'withdraw') {
    const row = await loadNetworkRow(tenant.id);
    if (!row || row.status === 'none' || row.status === 'withdrawn') back('msg=withdrawn');
    const res = await pushToNetwork(WITHDRAW_PATH, { tenant_id: tenant.id });
    if (!res.ok) {
      await admin.from('network_profiles').update({ last_error: res.error || 'unknown', updated_at: now }).eq('tenant_id', tenant.id);
      back(`err=network`);
    }
    await admin.from('network_profiles').update({ status: res.status === 'blocked' ? 'blocked' : 'withdrawn', last_error: null, updated_by: user.id, updated_at: now }).eq('tenant_id', tenant.id);
    await ledger('Took the company profile off the VIA network', { network_profile: row?.via_slug || null });
    revalidatePath(`/app/${slug}/network`);
    back('msg=withdrawn');
  }

  let draft;
  if (intent === 'publish_saved') {
    // Publish from the preview: exactly the saved draft the person is looking at.
    const row = await loadNetworkRow(tenant.id);
    if (!row?.draft || !Object.keys(row.draft).length) back('err=nosource');
    draft = clean(row!.draft);
  } else {
    draft = clean(parseDraft(form));
    await admin.from('network_profiles').upsert({ tenant_id: tenant.id, draft, updated_by: user.id, updated_at: now }, { onConflict: 'tenant_id' });
    if (intent !== 'publish') { revalidatePath(`/app/${slug}/network`); back('msg=saved'); }
  }

  const built = buildProfile(draft, now);
  if (!built.ok) back(`err=fields&f=${encodeURIComponent(built.fields.join(','))}`);
  const profile = clean((built as Extract<typeof built, { ok: true }>).profile);
  const res = await pushToNetwork(PUBLISH_PATH, { tenant_id: tenant.id, profile, lane: tenant.settings?.network_only ? 'direct' : 'merch' });
  if (!res.ok) {
    await admin.from('network_profiles').update({ last_error: [res.error, ...(res.issues || [])].filter(Boolean).join('; ').slice(0, 1000), updated_at: now }).eq('tenant_id', tenant.id);
    back(res.error === 'not_configured' ? 'err=config' : 'err=network');
  }
  const prev = await loadNetworkRow(tenant.id);
  const version = (prev?.version || 0) + 1;
  await admin.from('network_profiles').update({
    published: profile, version, status: res.status || 'listed', via_slug: res.slug || null, via_url: res.url || null, via_agent_id: res.agent_id || prev?.via_agent_id || null,
    published_at: now, published_by: user.id, published_by_name: who, confirmed_at: now, last_error: null, updated_by: user.id, updated_at: now,
  }).eq('tenant_id', tenant.id);
  await ledger(`Published the company profile to the VIA network (version ${version}): ${res.status === 'review' ? 'held for a check by VIA Labs' : res.status === 'blocked' ? 'not listed, blocked by VIA Labs' : 'listed'}`, { network_profile: res.slug || null, version });
  revalidatePath(`/app/${slug}/network`);
  back(`msg=${res.status || 'listed'}`);
}

const MAX_FILES = 3;
const MAX_FILE_BYTES = 4 * 1024 * 1024;

/** The agent drafts the profile from the files and the website the person gives. The draft waits for them. */
export async function readForProfile(form: FormData) {
  const slug = String(form.get('slug'));
  const back = (q: string) => redirect(`/app/${slug}/network?${q}`);
  const { tenant, membership, user, viewingAs } = await requireTenant(slug, { network: true });
  if (viewingAs || membership.id === 'admin' || !['owner', 'manager'].includes(membership.role)) back('err=role');
  const { data: tn } = await supabaseAdmin().from('tenants').select('settings, kind, name').eq('id', tenant.id).single();
  if (!hasFeature(tn?.settings as TenantSettings, 'network_profile')) back('err=feature');
  const files = form.getAll('file').filter((f): f is File => f instanceof File && f.size > 0).slice(0, MAX_FILES);
  const url = String(form.get('url') || '').trim();
  if (!files.length && !url) back('err=nosource');
  const sources: Source[] = [];
  for (const f of files) {
    if (f.size > MAX_FILE_BYTES) back('err=toobig');
    const content = await documentContent(f);
    if (!content) back('err=filetype');
    sources.push({ kind: 'file', name: f.name.slice(0, 120), content: content! });
  }
  if (url) {
    const site = await readSite(url);
    if (site.error && !files.length) back(`err=site_${site.error}`);
    if (!site.error) sources.push({ kind: 'site', url: site.pages[0]?.url || url, pages: site.pages, pdfs: site.pdfs });
  }
  const who = membership.display_name || user.email || 'member';
  const res = await draftFromSources({ id: tenant.id, name: String(tn?.name || tenant.name), kind: String(tn?.kind) }, sources, { id: user.id, name: who, channel: 'Workspace' }, String(form.get('note') || ''));
  if (!res.ok) back(`err=read_${res.error}`);
  revalidatePath(`/app/${slug}/network`);
  back('msg=drafted');
}

/** The paperclip in the assistant: the company's own profile file drafts the network profile (sortAttached said "own"). */
export async function draftProfileFromFile(form: FormData): Promise<{ ok: boolean; filled?: number; unclear?: string[] }> {
  const slug = String(form.get('tenant')), file = form.get('file');
  const { tenant, membership, user, viewingAs } = await requireTenant(slug, { network: true });
  if (viewingAs || membership.id === 'admin' || !['owner', 'manager'].includes(membership.role)) return { ok: false };
  const { data: tn } = await supabaseAdmin().from('tenants').select('settings, kind, name').eq('id', tenant.id).single();
  if (!hasFeature(tn?.settings as TenantSettings, 'network_profile') || !kindCanPublish(String(tn?.kind))) return { ok: false };
  if (!(file instanceof File) || !file.size || file.size > MAX_FILE_BYTES) return { ok: false };
  const content = await documentContent(file);
  if (!content) return { ok: false };
  const who = membership.display_name || user.email || 'member';
  const res = await draftFromSources({ id: tenant.id, name: String(tn?.name || tenant.name), kind: String(tn?.kind) }, [{ kind: 'file', name: file.name.slice(0, 120), content }], { id: user.id, name: who, channel: 'Console' }, String(form.get('hint') || ''));
  if (!res.ok) return { ok: false };
  revalidatePath(`/app/${slug}/network`);
  return { ok: true, filled: res.filled.length, unclear: res.unclear };
}
