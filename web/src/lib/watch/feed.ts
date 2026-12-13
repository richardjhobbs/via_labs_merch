// The Merch Watch feed for Jordan (founder, 13 Dec 2026): GET /api/watch/feed with a bearer token gives the live
// findings and each company's health and daily reading. Findings and names only: no signals, no company content.
// The token is generated in /admin/watch ("Feed for Jordan"), shown once, and kept here only as a sha256 hash in
// merch.app_config (service role only). Generating a new one replaces the old.
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { supabaseAdmin } from '@/lib/supabase/server';
import { FINDING_COLS, LIVE, type FindingRow } from './run';

export const FEED_KEY = 'watch_feed_token_hash';
const sha = (s: string) => createHash('sha256').update(s).digest('hex');

export async function newFeedToken(): Promise<string> {
  const token = `vw_${randomBytes(24).toString('base64url')}`;
  const at = new Date().toISOString();
  await supabaseAdmin().from('app_config').upsert({ key: FEED_KEY, value: sha(token), updated_at: at });
  return token;
}

export async function feedLink(): Promise<{ since: string | null }> {
  const { data } = await supabaseAdmin().from('app_config').select('updated_at').eq('key', FEED_KEY).maybeSingle();
  return { since: data?.updated_at || null };
}

export async function feedAllowed(auth: string | null): Promise<boolean> {
  const tok = (auth || '').replace(/^Bearer\s+/i, '').trim();
  if (!/^vw_[A-Za-z0-9_-]{20,}$/.test(tok)) return false;
  const { data } = await supabaseAdmin().from('app_config').select('value').eq('key', FEED_KEY).maybeSingle();
  if (!data?.value) return false;
  const a = Buffer.from(sha(tok)), b = Buffer.from(String(data.value));
  return a.length === b.length && timingSafeEqual(a, b);
}

export async function feed() {
  const sb = supabaseAdmin();
  const day = new Date().toISOString().slice(0, 10);
  const [{ data: tenants }, { data: sig }, { data: live }] = await Promise.all([
    sb.from('tenants').select('id, name, slug'),
    sb.from('watch_signals').select('tenant_id, health, summary, computed_at, signals').eq('day', day),
    sb.from('watch_findings').select(FINDING_COLS).in('status', LIVE as unknown as string[]).order('last_seen_at', { ascending: false }),
  ]);
  const s = new Map(((sig || []) as { tenant_id: string; health: string | null; summary: string | null; computed_at: string; signals: Record<string, unknown> }[]).map((x) => [x.tenant_id, x]));
  const findings = (live || []) as FindingRow[];
  const companies = (tenants || []).map((t) => ({
    slug: t.slug as string, name: t.name as string,
    demo: s.get(t.id)?.signals?.demo === true,
    health: s.get(t.id)?.health || null, summary: s.get(t.id)?.summary || null, checked_at: s.get(t.id)?.computed_at || null,
    findings: findings.filter((f) => f.tenant_id === t.id).map((f) => ({ id: f.id, kind: f.kind, severity: f.severity, status: f.status, title: f.title, action: f.action, first_seen_at: f.first_seen_at, last_seen_at: f.last_seen_at, seen_count: f.seen_count })),
  })).sort((a, b) => rank(a.health) - rank(b.health) || a.name.localeCompare(b.name));
  const open = findings.filter((f) => f.status === 'open');
  return { generated_at: new Date().toISOString(), console: `${process.env.NEXT_PUBLIC_APP_URL || 'https://merch.getvia.xyz'}/admin/watch`, totals: { act: open.filter((f) => f.severity === 'act').length, watch: open.filter((f) => f.severity === 'watch').length, acknowledged: findings.length - open.length }, companies };
}
const rank = (h: string | null) => (h === 'act' ? 0 : h === 'watch' ? 1 : 2);
