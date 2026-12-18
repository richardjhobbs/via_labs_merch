// The company's public profile on the VIA network (docs/public-agent.md, Stage A): load, prefill, build and push.
// Server only. The public scope reads nothing but this row: the draft is typed or ticked by an owner or manager,
// prefilled only from the company's own name and kind and its accepted, in-date company certificates (ESG add-on),
// and nothing reaches the network until a person presses Publish (a ledger row, in network-actions.ts).
import { supabaseAdmin } from '@/lib/supabase/server';
import {
  CERTIFICATIONS, CERT_WORDS, PROFILE_FORMAT, PROFILE_FORMAT_VERSION, ProfileSchema, canonical, sign,
  type MakerProfile, type PublishResult,
} from './maker-profile';

export type Draft = Partial<Omit<MakerProfile, 'format' | 'format_version' | 'confirmed_at'>>;
export type NetworkRow = {
  tenant_id: string; draft: Draft; published: MakerProfile | null; version: number;
  status: 'none' | 'listed' | 'review' | 'withdrawn' | 'blocked'; via_slug: string | null; via_url: string | null; via_agent_id: string | null;
  published_at: string | null; published_by_name: string | null; confirmed_at: string | null; last_error: string | null; updated_at: string;
};

const NETWORK = (process.env.VIA_NETWORK_URL || 'https://app.getvia.xyz').replace(/\/$/, '');
export const networkConfigured = () => !!process.env.MERCH_NETWORK_SECRET;

const KIND_TO_TYPE: Record<string, MakerProfile['type'] | undefined> = { factory: 'factory', trading: 'trading_company', buying_office: 'buying_office' };
export const kindCanPublish = (kind: string) => !!KIND_TO_TYPE[kind];

export async function loadNetworkRow(tenantId: string): Promise<NetworkRow | null> {
  const { data } = await supabaseAdmin().from('network_profiles').select('*').eq('tenant_id', tenantId).maybeSingle();
  return (data as NetworkRow | null) ?? null;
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
