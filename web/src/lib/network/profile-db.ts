// The company's public profile on the VIA network (docs/public-agent.md, Stage A): load, prefill, draft, build and push.
// Server only. The public scope reads nothing but this row: the draft is written by the agent from the company's
// own profile file or website that an owner or manager hands it (draftFromSources), prefilled from the company's
// own name and kind and its accepted, in-date company certificates (ESG add-on), and corrected by that person;
// nothing reaches the network until a person presses Publish (a ledger row, in network-actions.ts).
import { supabaseAdmin } from '@/lib/supabase/server';
import { extract, hasLlm, MODEL, recordUsage } from '@/lib/llm';
import { ReadSchema, READ_SYSTEM, toDraft, mergeDraft, sourceMessage, type Source } from './reading';
import {
  CERTIFICATIONS, CERT_WORDS, PROFILE_FORMAT, PROFILE_FORMAT_VERSION, ProfileSchema, canonical, sign,
  type MakerProfile, type PublishResult,
  ACCOUNT_PATH,
} from './maker-profile';

export type Draft = Partial<Omit<MakerProfile, 'format' | 'format_version' | 'confirmed_at'>>;
export type NetworkRow = {
  tenant_id: string; draft: Draft; published: MakerProfile | null; version: number;
  status: 'none' | 'listed' | 'review' | 'withdrawn' | 'blocked'; via_slug: string | null; via_url: string | null; via_agent_id: string | null;
  published_at: string | null; published_by_name: string | null; confirmed_at: string | null; last_error: string | null; updated_at: string;
  read_meta: ReadMeta | null;
  approval: Approval; approval_requested_at: string | null; approval_requested_by_name: string | null;
  approval_decided_at: string | null; approval_decided_by: string | null; approval_note: string | null;
};
export type Approval = 'none' | 'requested' | 'approved' | 'declined';
export type ReadMeta = { at: string; by: string; sources: string[]; filled: string[]; unclear: string[] };

const NETWORK = (process.env.VIA_NETWORK_URL || 'https://app.getvia.xyz').replace(/\/$/, '');
export const networkConfigured = () => !!process.env.MERCH_NETWORK_SECRET;

const KIND_TO_TYPE: Record<string, MakerProfile['type'] | undefined> = { factory: 'factory', trading: 'trading_company', buying_office: 'buying_office' };
export const kindCanPublish = (kind: string) => !!KIND_TO_TYPE[kind];

export async function loadNetworkRow(tenantId: string): Promise<NetworkRow | null> {
  const { data } = await supabaseAdmin().from('network_profiles').select('*').eq('tenant_id', tenantId).maybeSingle();
  return (data as NetworkRow | null) ?? null;
}

/** A network-only company sends its profile to VIA. Approved stays approved; a declined one may ask again. */
export async function requestApproval(tenantId: string, byName: string) {
  const now = new Date().toISOString();
  const { data } = await supabaseAdmin().from('network_profiles')
    .update({ approval: 'requested', approval_requested_at: now, approval_requested_by_name: byName, approval_note: null, updated_at: now })
    .eq('tenant_id', tenantId).in('approval', ['none', 'declined', 'requested']).select('tenant_id');
  return !!data?.length;
}

/** VIA Labs decides in the console. Only a profile that is waiting can be decided, once. */
export async function decideApproval(tenantId: string, decision: 'approved' | 'declined', by: string, note: string | null) {
  const now = new Date().toISOString();
  const { data } = await supabaseAdmin().from('network_profiles')
    .update({ approval: decision, approval_decided_at: now, approval_decided_by: by, approval_note: note, updated_at: now })
    .eq('tenant_id', tenantId).in('approval', decision === 'approved' ? ['requested', 'declined'] : ['requested', 'approved']).select('tenant_id');
  return !!data?.length;
}

/** Profiles waiting for VIA, oldest first, for the console. */
export async function approvalQueue() {
  const { data } = await supabaseAdmin().from('network_profiles').select('tenant_id, approval_requested_at, approval_requested_by_name')
    .eq('approval', 'requested').order('approval_requested_at').limit(100);
  return (data || []) as { tenant_id: string; approval_requested_at: string; approval_requested_by_name: string | null }[];
}

/** The company's accepted, in-date certificates from its own ESG records (company obligations only, never a supplier's). */
export async function esgCertificates(tenantId: string, today = new Date().toISOString().slice(0, 10)) {
  const sb = supabaseAdmin();
  const { data: tasks } = await sb.from('esg_tasks').select('latest_submission_id, party_id, esg_requirements!inner(title, code, applies_to)')
    .eq('tenant_id', tenantId).eq('status', 'accepted').is('party_id', null).eq('esg_requirements.applies_to', 'company').limit(400);
  const ids = (tasks || []).map((x) => x.latest_submission_id as string | null).filter((x): x is string => !!x);
  const { data: subs } = ids.length ? await sb.from('esg_submissions').select('id, valid_until').eq('tenant_id', tenantId).in('id', ids) : { data: [] as { id: string; valid_until: string | null }[] };
  const until = new Map((subs || []).map((s) => [s.id as string, s.valid_until as string | null]));
  const out = new Map<string, { code: (typeof CERTIFICATIONS)[number]; valid_until?: string; source: 'esg' }>();
  for (const t of tasks || []) {
    const r = t.esg_requirements as unknown as { title: string; code: string | null };
    const v = until.get(t.latest_submission_id as string) || undefined;
    if (v && v < today) continue;
    for (const code of CERTIFICATIONS) {
      if (!CERT_WORDS[code].test(`${r.title} ${r.code || ''}`)) continue;
      const prev = out.get(code);
      if (!prev || (v && (!prev.valid_until || v > prev.valid_until))) out.set(code, { code, ...(v ? { valid_until: v } : {}), source: 'esg' });
    }
  }
  return [...out.values()];
}

/** A first draft from what the company already told Merch about itself. Nothing about customers, orders or prices. */
export async function prefill(tenant: { id: string; name: string; kind: string }): Promise<Draft> {
  return {
    name: tenant.name, type: KIND_TO_TYPE[tenant.kind] || 'factory', languages: ['en'], facilities: [], categories: [], processes: [],
    materials: [], segments: [], incoterms: [], ports: [], markets: [], certifications: await esgCertificates(tenant.id), wants: { categories: [] },
  };
}

/** The profile as it would go to the network, checked against the shared schema. */
export function buildProfile(d: Draft, confirmedAt: string) {
  const candidate = { ...d, format: PROFILE_FORMAT, format_version: PROFILE_FORMAT_VERSION, confirmed_at: confirmedAt };
  const r = ProfileSchema.safeParse(candidate);
  if (!r.success) return { ok: false as const, fields: [...new Set(r.error.issues.map((i) => String(i.path[0] ?? 'profile')))] };
  return { ok: true as const, profile: canonical(r.data) };
}

/** Signed POST to the network. A network failure comes back as ok: false with the reason, never a throw. */
export async function pushToNetwork(path: string, payload: Record<string, unknown>): Promise<PublishResult> {
  const secret = process.env.MERCH_NETWORK_SECRET;
  if (!secret) return { ok: false, error: 'not_configured' };
  const body = JSON.stringify(payload);
  const ts = String(Math.floor(Date.now() / 1000));
  try {
    const res = await fetch(`${NETWORK}${path}`, {
      method: 'POST', cache: 'no-store', signal: AbortSignal.timeout(45_000),
      headers: { 'content-type': 'application/json', 'x-via-ts': ts, 'x-via-sig': sign(secret, path, body, ts) }, body,
    });
    const out = (await res.json().catch(() => ({}))) as PublishResult;
    return res.ok ? out : { ok: false, error: out.error || `network answered ${res.status}`, issues: out.issues };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : String(e) };
  }
}

export type NetworkAccount = { lane: 'merch' | 'direct'; balance_usdc: number; topup_url: string | null; history: { at: string; type: string; amount_usdc: number; description: string | null }[] };

/** The company agent's account on the network: lane, credit balance and, for a direct maker, a top-up link. */
export async function loadAccount(tenantId: string, slug: string): Promise<NetworkAccount | null> {
  const r = (await pushToNetwork(ACCOUNT_PATH, { tenant_id: tenantId, merch_slug: slug })) as unknown as { ok: boolean } & Partial<NetworkAccount>;
  if (!r.ok || typeof r.balance_usdc !== 'number') return null;
  const url = typeof r.topup_url === 'string' && r.topup_url.startsWith(`${NETWORK}/makers/topup?`) ? r.topup_url : null;
  return { lane: r.lane === 'direct' ? 'direct' : 'merch', balance_usdc: r.balance_usdc, topup_url: url, history: Array.isArray(r.history) ? r.history.slice(0, 10) : [] };
}

export type DraftResult = { ok: true; filled: string[]; unclear: string[] } | { ok: false; error: 'model' | 'not_company' | 'read' };

/**
 * The agent's draft from the company's own material. Reads every source in one model call, lays what they state
 * over the current draft (mergeDraft) and saves it as the draft with what was read, never publishing. A ledger
 * row names the sources, not their content.
 */
export async function draftFromSources(tenant: { id: string; name: string; kind: string }, sources: Source[], who: { id: string; name: string; channel: string }, note?: string): Promise<DraftResult> {
  if (!hasLlm()) return { ok: false, error: 'model' };
  let raw;
  try {
    const r = await extract(ReadSchema, READ_SYSTEM, sourceMessage(sources, note), { model: MODEL, maxTokens: 6000 });
    await recordUsage(tenant.id, { runs: 1, tokensIn: r.usage.tokensIn, tokensOut: r.usage.tokensOut, cost: r.usage.cost }, 'network');
    raw = r.data;
  } catch { return { ok: false, error: 'model' }; }
  if (!raw) return { ok: false, error: 'read' };
  if (!raw.is_company_material) return { ok: false, error: 'not_company' };
  const { draft: read, unclear } = toDraft(raw);
  const row = await loadNetworkRow(tenant.id);
  const prev = row?.draft && Object.keys(row.draft).length ? row.draft : await prefill(tenant);
  const { draft, filled } = mergeDraft(prev, read, await esgCertificates(tenant.id));
  const now = new Date().toISOString();
  const names = sources.map((s) => (s.kind === 'file' ? s.name : s.url));
  const meta: ReadMeta = { at: now, by: who.name, sources: names, filled, unclear };
  const sb = supabaseAdmin();
  await sb.from('network_profiles').upsert({ tenant_id: tenant.id, draft, read_meta: meta, updated_by: who.id, updated_at: now }, { onConflict: 'tenant_id' });
  await sb.rpc('ledger_append', { p_tenant: tenant.id, p_channel: who.channel, p_actor: who.name, p_actor_user: who.id, p_counterparty: 'VIA network', p_stream: 'Setup', p_order: null, p_what: `Drafted the company profile for the VIA network from ${names.join(', ').slice(0, 300)} (not published)`, p_gate: 'ADMIN', p_gated: true, p_ref: { network_profile: 'draft' } });
  return { ok: true, filled, unclear };
}
