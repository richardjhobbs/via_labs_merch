// Merch Watch pass (founder, 13 Dec 2026; migration 0049). Hourly at :47 the drain calls watchPass():
// 1. merch.watch_rollup() counts each company's activity into watch_signals (the only step that looks at
//    workspace tables, and it runs in SQL so no content reaches this code);
// 2. the rules in rules.ts turn today's signals into findings, one live finding per company and kind, resolved
//    when the rule clears;
// 3. once a day per company, one small model call writes a two-line reading from the signals and findings;
// 4. once a day at 01:47 UTC (09:47 Singapore) VIA Labs gets one digest email.
// This file reads and writes watch_* tables, tenants (id, name, slug only) and app_config keys watch_* only;
// watch-scope.test.ts fails the build otherwise. The model sees no company name, only numbers and findings.
// The digest also opens with companies waiting for access (lib/access-requests.ts): requests sent to VIA Labs, not
// any company's content, never stored in watch_* and never given to the model.
import { z } from 'zod';
import { supabaseAdmin } from '@/lib/supabase/server';
import { hasDeepseek, hasLlm, jsonCall, type Profile } from '@/lib/llm';
import { sendMail, brandedHtml } from '@/lib/mail';
import { waitingLines, waitingRequests } from '@/lib/access-requests';
import { evaluate, healthOf, type Finding, type Health, type Signals } from './rules';

export const LIVE = ['open', 'acknowledged'] as const;
export type FindingRow = { id: string; tenant_id: string; kind: string; severity: 'watch' | 'act'; status: string; title: string; evidence: Record<string, unknown>; action: string | null; seen_count: number; first_seen_at: string; last_seen_at: string; acknowledged_at: string | null; acknowledged_by: string | null; resolved_at: string | null; note: string | null };
export const FINDING_COLS = 'id, tenant_id, kind, severity, status, title, evidence, action, seen_count, first_seen_at, last_seen_at, acknowledged_at, acknowledged_by, resolved_at, note';

const today = () => new Date().toISOString().slice(0, 10);

// One company's findings brought in line with what the rules say now.
export function plan(live: FindingRow[], now: Finding[]) {
  const byKind = new Map(live.map((f) => [f.kind, f]));
  const insert: Finding[] = [], update: { id: string; f: Finding; reopen: boolean }[] = [];
  for (const f of now) {
    const cur = byKind.get(f.kind);
    // an acknowledged finding that got worse comes back to open
    if (cur) update.push({ id: cur.id, f, reopen: cur.status === 'acknowledged' && cur.severity === 'watch' && f.severity === 'act' });
    else insert.push(f);
  }
  const kinds = new Set(now.map((f) => f.kind));
  const resolve = live.filter((f) => !kinds.has(f.kind)).map((f) => f.id);
  return { insert, update, resolve };
}

export async function syncFindings(): Promise<{ companies: number; opened: number; resolved: number }> {
  const sb = supabaseAdmin();
  const { data: rolled, error } = await sb.rpc('watch_rollup');
  if (error) throw new Error(`watch_rollup: ${error.message}`);
  const [{ data: rows }, { data: live }] = await Promise.all([
    sb.from('watch_signals').select('tenant_id, signals').eq('day', today()),
    sb.from('watch_findings').select(FINDING_COLS).in('status', LIVE as unknown as string[]),
  ]);
  let opened = 0, resolved = 0;
  const at = new Date().toISOString();
  for (const r of (rows || []) as { tenant_id: string; signals: Signals }[]) {
    const found = evaluate(r.signals);
    const mine = ((live || []) as FindingRow[]).filter((f) => f.tenant_id === r.tenant_id);
    const p = plan(mine, found);
    if (p.insert.length) { await sb.from('watch_findings').insert(p.insert.map((f) => ({ tenant_id: r.tenant_id, kind: f.kind, severity: f.severity, title: f.title, evidence: f.evidence, action: f.action }))); opened += p.insert.length; }
    for (const u of p.update) {
      const cur = mine.find((f) => f.id === u.id)!;
      await sb.from('watch_findings').update({ severity: u.f.severity, title: u.f.title, evidence: u.f.evidence, action: u.f.action, last_seen_at: at, seen_count: cur.seen_count + 1, ...(u.reopen ? { status: 'open', acknowledged_at: null, acknowledged_by: null } : {}) }).eq('id', u.id);
    }
    if (p.resolve.length) { await sb.from('watch_findings').update({ status: 'resolved', resolved_at: at }).in('id', p.resolve); resolved += p.resolve.length; }
    await sb.from('watch_signals').update({ health: healthOf(found) }).eq('tenant_id', r.tenant_id).eq('day', today());
  }
  return { companies: Number(rolled) || 0, opened, resolved };
}

const SummarySchema = z.object({ summary: z.string().min(1).max(600) });
const SYSTEM = `You are Merch Watch, the monitor VIA Labs runs beside one client company on VIA Merch, a merchandising workspace with AI agents. You see only usage counts and the findings the rules raised, never the company's orders, messages or names. You write for the VIA Labs founder.
Write at most two short sentences: how the account is doing and the one thing most worth doing about it. Say only what the numbers show; if they are too thin to judge, say so. Plain English, no dashes, no headings, no praise.
Answer as JSON: {"summary": "..."}`;

export async function summarise(signals: Signals, findings: Finding[]): Promise<{ summary: string; model: string; cost: number } | null> {
  const user = JSON.stringify({ signals, findings: findings.map((f) => ({ kind: f.kind, severity: f.severity, title: f.title })) });
  const tries: Profile[] = [...(hasDeepseek() ? ['hk_cn' as const] : []), ...(hasLlm() ? ['standard' as const] : [])];
  for (const profile of tries) {
    try {
      const r = await jsonCall({ profile, size: 'small', system: SYSTEM, user, maxTokens: 300 });
      const ok = SummarySchema.safeParse(r.data);
      if (!r.error && ok.success) return { summary: ok.data.summary.replace(/\s*[–—]\s*/g, ', ').trim(), model: r.usage.model, cost: r.usage.cost };
    } catch { /* next provider */ }
  }
  return null;
}

// One model call per company per day, oldest first, while the drain has time.
export async function summaryPass(deadline: number): Promise<number> {
  if (!hasDeepseek() && !hasLlm()) return 0;
  const sb = supabaseAdmin();
  const { data: rows } = await sb.from('watch_signals').select('tenant_id, signals').eq('day', today()).is('summary_at', null).limit(10);
  let done = 0;
  for (const r of (rows || []) as { tenant_id: string; signals: Signals }[]) {
    if (Date.now() > deadline - 12_000) break;
    const s = await summarise(r.signals, evaluate(r.signals));
    if (!s) continue;
    await sb.from('watch_signals').update({ summary: s.summary, summary_at: new Date().toISOString(), summary_model: s.model, summary_cost_usd: s.cost }).eq('tenant_id', r.tenant_id).eq('day', today());
    done++;
  }
  return done;
}

const DIGEST_KEY = 'watch_digest_at';
export async function digest(force = false): Promise<boolean> {
  const to = process.env.ADMIN_NOTIFY_EMAIL;
  if (!to) return false;
  const sb = supabaseAdmin();
  const { data: last } = await sb.from('app_config').select('value').eq('key', DIGEST_KEY).maybeSingle();
  if (!force && last?.value && Date.now() - Date.parse(last.value) < 20 * 3600_000) return false;
  const since = last?.value || new Date(Date.now() - 24 * 3600_000).toISOString();
  const [{ data: tenants }, { data: live }, { data: sig }, requests] = await Promise.all([
    sb.from('tenants').select('id, name'),
    sb.from('watch_findings').select(FINDING_COLS).in('status', ['open']).order('severity'),
    sb.from('watch_signals').select('tenant_id, health, summary').eq('day', today()),
    waitingRequests(),
  ]);
  const waiting = waitingLines(requests);
  const name = new Map((tenants || []).map((t) => [t.id, t.name as string]));
  const open = (live || []) as FindingRow[];
  if (!open.length && !waiting) return false;
  const health = new Map(((sig || []) as { tenant_id: string; health: Health | null; summary: string | null }[]).map((s) => [s.tenant_id, s]));
  const ids = [...new Set(open.map((f) => f.tenant_id))].sort((a, b) => (health.get(a)?.health === 'act' ? 0 : 1) - (health.get(b)?.health === 'act' ? 0 : 1));
  const paragraphs = ids.map((id) => {
    const fs = open.filter((f) => f.tenant_id === id).sort((a, b) => (a.severity === 'act' ? 0 : 1) - (b.severity === 'act' ? 0 : 1));
    const lines = fs.map((f) => `${f.severity === 'act' ? 'ACT' : 'watch'}: ${f.title}${f.first_seen_at > since ? ' (new)' : ''}`);
    return [`${name.get(id) || 'A company'}${health.get(id)?.summary ? `: ${health.get(id)!.summary}` : ''}`, ...lines.map((l) => `   ${l}`)];
  }).flat();
  const acts = open.filter((f) => f.severity === 'act').length;
  if (waiting) paragraphs.unshift(...waiting.lines);
  const subject = waiting ? waiting.subject : `Merch Watch: ${acts} to act on, ${open.length - acts} to watch`;
  const url = `${process.env.NEXT_PUBLIC_APP_URL || 'https://merch.getvia.xyz'}/admin/${waiting ? 'requests' : 'watch'}`;
  const r = await sendMail({ to, subject, text: `${paragraphs.join('\n')}\n\n${url}`, html: brandedHtml({ title: subject, paragraphs, cta: { label: waiting ? 'Open access requests' : 'Open Merch Watch', url } }) });
  if ((r as { skipped?: boolean })?.skipped) return false;
  const at = new Date().toISOString();
  await sb.from('app_config').upsert({ key: DIGEST_KEY, value: at, updated_at: at });
  return true;
}

export async function watchPass(deadline: number) {
  const r = await syncFindings();
  const summaries = await summaryPass(deadline);
  const mailed = new Date().getUTCHours() === 1 ? await digest() : false;
  return { ...r, summaries, mailed };
}
