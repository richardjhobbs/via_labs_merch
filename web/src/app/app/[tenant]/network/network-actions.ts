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
import { buildProfile, pushToNetwork, kindCanPublish, loadNetworkRow, draftFromSources, requestApproval, computeFacts, freshFacts, prefill } from '@/lib/network/profile-db';
import { addToDraft, SUGGEST_FIELDS, type SuggestField } from '@/lib/network/facts';
import { sendMail, brandedHtml } from '@/lib/mail';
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

  // A company that joined the network directly is approved by VIA before it can publish (founder, 19 Dec 2026).
  const netOnly = !!tenant.settings?.network_only;
  if (intent === 'request_approval' || intent === 'request_approval_saved') {
    if (!netOnly) back('err=role');
    let d;
    if (intent === 'request_approval_saved') {
      const row = await loadNetworkRow(tenant.id);
      if (!row?.draft || !Object.keys(row.draft).length) back('err=nosource');
      d = clean(row!.draft);
    } else {
      d = clean(parseDraft(form));
      await admin.from('network_profiles').upsert({ tenant_id: tenant.id, draft: d, updated_by: user.id, updated_at: now }, { onConflict: 'tenant_id' });
    }
    const check = buildProfile(d, now);
    if (!check.ok) back(`err=fields&f=${encodeURIComponent(check.fields.join(','))}`);
    const row = await loadNetworkRow(tenant.id);
    if (row?.approval === 'approved') { revalidatePath(`/app/${slug}/network`); back('msg=saved'); }
    await requestApproval(tenant.id, who);
    await ledger('Sent the company profile to VIA for approval', { network_profile: 'approval' });
    const to = process.env.ADMIN_NOTIFY_EMAIL;
    const site = (process.env.NEXT_PUBLIC_APP_URL || 'https://merch.getvia.xyz').replace(/\/$/, '');
    if (to) await sendMail({ to, subject: `VIA network profile to approve: ${tenant.name}`, text: `${who} sent the profile of ${tenant.name} for approval.\n\nReview it: ${site}/admin/tenants/${tenant.id}#network`,
      html: brandedHtml({ title: `Profile to approve: ${tenant.name}`, paragraphs: [`${who} sent the network profile of ${tenant.name} for approval. It cannot be published until you approve it.`], cta: { label: 'Review the profile', url: `${site}/admin/tenants/${tenant.id}#network` } }) }).catch(() => {});
    revalidatePath(`/app/${slug}/network`);
    back('msg=sent_approval');
  }
  if (netOnly && (intent === 'publish' || intent === 'publish_saved')) {
    const row = await loadNetworkRow(tenant.id);
    if (row?.approval !== 'approved') {
      if (intent === 'publish') await admin.from('network_profiles').upsert({ tenant_id: tenant.id, draft: clean(parseDraft(form)), updated_by: user.id, updated_at: now }, { onConflict: 'tenant_id' });
      back('err=approval');
    }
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

/**
 * Suggested from your work (lib/network/facts.ts): add the ticked suggestions to the draft, look at the work again,
 * or switch the 15-day refresh on or off. Owners and managers of a Merch company only (a company that joined the
 * network directly has no work in Merch to suggest from). Each choice is a ledger row; nothing here publishes.
 */
export async function networkSuggestions(form: FormData) {
  const slug = String(form.get('slug'));
  const intent = String(form.get('intent') || 'add');
  const back = (q: string) => redirect(`/app/${slug}/network?${q}`);
  const { tenant, membership, user, viewingAs } = await requireTenant(slug, { network: true });
  if (viewingAs || membership.id === 'admin' || !['owner', 'manager'].includes(membership.role)) back('err=role');
  const admin = supabaseAdmin();
  const { data: tn } = await admin.from('tenants').select('settings, kind, name').eq('id', tenant.id).single();
  if (!hasFeature(tn?.settings as TenantSettings, 'network_profile') || (tn?.settings as TenantSettings)?.network_only) back('err=feature');
  if (!kindCanPublish(String(tn?.kind))) back('err=kind');
  const who = membership.display_name || user.email || 'member';
  const now = new Date().toISOString();
  const ledger = (what: string, ref: Record<string, unknown>) => admin.rpc('ledger_append', { p_tenant: tenant.id, p_channel: 'Workspace', p_actor: who, p_actor_user: user.id, p_counterparty: 'VIA network', p_stream: 'Setup', p_order: null, p_what: what, p_gate: 'ADMIN', p_gated: true, p_ref: ref });

  if (intent === 'recompute') {
    await computeFacts(tenant.id);
    revalidatePath(`/app/${slug}/network`);
    back('msg=looked#suggest');
  }
  if (intent === 'auto_on' || intent === 'auto_off') {
    const on = intent === 'auto_on';
    await admin.from('network_profiles').upsert({ tenant_id: tenant.id, auto_refresh: on, auto_refresh_by_name: on ? who : null, auto_refresh_at: now, updated_by: user.id, updated_at: now }, { onConflict: 'tenant_id' });
    await ledger(on ? 'Switched on: keep the VIA network profile fresh from the company\'s work every 15 days' : 'Switched off the 15-day refresh of the VIA network profile', { network_profile: 'auto_refresh', on });
    revalidatePath(`/app/${slug}/network`);
    back(`msg=${intent}#suggest`);
  }

  const row = await loadNetworkRow(tenant.id);
  const facts = await freshFacts(tenant.id, row);
  if (!facts) back('err=facts#suggest');
  const fields = form.getAll('field').map(String).filter((x): x is SuggestField => (SUGGEST_FIELDS as string[]).includes(x));
  if (!fields.length) back('err=nofield#suggest');
  const base = row?.draft && Object.keys(row.draft).length ? row.draft : await prefill({ id: tenant.id, name: String(tn?.name || tenant.name), kind: String(tn?.kind) });
  const { draft, added } = addToDraft(base, facts!, fields);
  if (!added.length) back('msg=nothing#suggest');
  await admin.from('network_profiles').upsert({ tenant_id: tenant.id, draft: clean(draft), updated_by: user.id, updated_at: now }, { onConflict: 'tenant_id' });
  await ledger(`Added suggestions from the company's work to the draft network profile: ${added.join(', ')} (not published)`, { network_profile: 'suggestions', fields: added });
  revalidatePath(`/app/${slug}/network`);
  back('msg=suggested#suggest');
}
