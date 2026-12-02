// The fixer's database side (service role only; RLS on every fixer table has no public policy): runs, usage by
// provider, the daily cap, rate limits, leads and expiry. Raw files never reach here: a run row holds the parsed
// result, and a queued run holds its parsed input until it has run.
import { supabaseAdmin } from '@/lib/supabase/server';
import type { ProviderUsage } from '@/lib/llm';
import { DAILY_CAP_USD_DEFAULT, RESULT_DAYS } from './constants';
import type { Chat, FixResult, Grid } from './types';

export type Pending = { grid: Grid; chat: Chat | null; today: string; tz: string; locale: string; notes: string[] };
export type RunRow = { id: string; created_at: string; locale: string; timezone: string; country: string | null; profile: string; status: 'running' | 'queued' | 'done' | 'failed'; counts: FixResult['counts'] | null; result: FixResult | null; pending: Pending | null; token_cost: number; lead_id: string | null; expires_at: string };

const sb = () => supabaseAdmin();
const utcDay = () => new Date().toISOString().slice(0, 10);

export async function createRun(r: { locale: string; tz: string; country: string | null; profile: string; status: RunRow['status']; pending?: Pending | null }) {
  const expires = new Date(Date.now() + RESULT_DAYS * 864e5);
  const { data, error } = await sb().from('fixer_runs').insert({ locale: r.locale, timezone: r.tz, country: r.country, profile: r.profile, status: r.status, pending: r.pending ?? null, expires_at: expires.toISOString() }).select('id, expires_at').single();
  if (error || !data) throw new Error('fixer_runs insert: ' + (error?.message || 'no row'));
  return { id: data.id as string, expiresAt: new Date(data.expires_at as string) };
}

export async function getRun(id: string): Promise<RunRow | null> {
  const { data } = await sb().from('fixer_runs').select('*').eq('id', id).gt('expires_at', new Date().toISOString()).maybeSingle();
  return (data as RunRow) || null;
}

export async function saveResult(id: string, result: FixResult, cost: number) {
  const { error } = await sb().from('fixer_runs').update({ status: 'done', result, counts: result.counts, pending: null, token_cost: cost }).eq('id', id);
  if (error) throw new Error('fixer_runs update: ' + error.message);
}
export const failRun = (id: string) => sb().from('fixer_runs').update({ status: 'failed', pending: null }).eq('id', id);

// every model call's tokens and cost, by provider and model: the check that hk_cn never reaches Anthropic
export async function recordSpend(spend: ProviderUsage[]) {
  for (const u of spend) {
    if (!u.tokensIn && !u.tokensOut) continue;
    await sb().rpc('fixer_usage_add', { p_provider: u.provider, p_model: u.model, p_tokens_in: u.tokensIn, p_tokens_out: u.tokensOut, p_cost: u.cost });
  }
}

export async function capState(): Promise<{ spent: number; cap: number }> {
  const [{ data: rows }, { data: cfg }] = await Promise.all([
    sb().from('fixer_usage_daily').select('cost_usd').eq('day', utcDay()),
    sb().from('app_config').select('value').eq('key', 'fixer_daily_cap_usd').maybeSingle(),
  ]);
  const spent = (rows || []).reduce((n, r) => n + Number(r.cost_usd || 0), 0);
  const cap = Number(cfg?.value) > 0 ? Number(cfg!.value) : DAILY_CAP_USD_DEFAULT;
  return { spent, cap };
}

// one more hit for (kind, key) today if under the limit; false when the limit is reached
export async function hit(kind: 'ip' | 'email', key: string, limit: number): Promise<boolean> {
  const { data, error } = await sb().rpc('fixer_hit', { p_kind: kind, p_key: key, p_limit: limit });
  if (error) throw new Error('fixer_hit: ' + error.message);
  return data === true;
}

export async function createLead(l: { email: string; name: string; company: string; role: string; consent: boolean; runId: string; stats: Record<string, unknown>; country: string | null }) {
  const message = `WIP fixer: ${l.role}. ${l.stats.pos} POs, ${l.stats.factories} factories, ${l.stats.flags} flags${(l.stats.languages as string[] | undefined)?.length ? `, languages ${(l.stats.languages as string[]).join(', ')}` : ''}.${l.consent ? ' Asked to see VIA Merch on their desk.' : ''}`;
  const { data, error } = await sb().from('access_requests').insert({ company: l.company, name: l.name, email: l.email.toLowerCase(), country: l.country, message, source: 'fixer', fixer_run_id: l.runId, fixer_stats: l.stats, role: l.role, marketing_consent: l.consent }).select('id').single();
  if (error || !data) throw new Error('access_requests insert: ' + (error?.message || 'no row'));
  await sb().from('fixer_runs').update({ lead_id: data.id }).eq('id', l.runId);
  return data.id as string;
}

export async function leadEmail(leadId: string | null) {
  if (!leadId) return null;
  const { data } = await sb().from('access_requests').select('email, name, company').eq('id', leadId).maybeSingle();
  return data as { email: string; name: string; company: string } | null;
}

// expiry: results and the links die after 7 days (called by the minute drain)
export async function purgeExpired() {
  const { count } = await sb().from('fixer_runs').delete({ count: 'exact' }).lt('expires_at', new Date().toISOString());
  return count || 0;
}

export async function enqueue(runId: string) {
  await sb().rpc('q_send', { p_queue: 'merch_agent_runs', p_msg: { type: 'fixer', run_id: runId } });
}
