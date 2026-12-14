// Merch Watch never reads a company's content (founder, 13 Dec 2026). The rollup in migration 0049 is the only
// code that touches workspace tables and it may only count; everything else in Watch reads watch_* tables, the
// company's id, name and slug, and its own app_config keys. These tests fail the build when that slips.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { evaluate, healthOf, RULES } from './rules';
import { plan, type FindingRow } from './run';

const SRC = join(__dirname, '..', '..');
const WATCH_DIRS = ['lib/watch', 'app/admin/watch', 'app/api/watch'];
const TABLES = new Set(['watch_signals', 'watch_findings', 'tenants', 'app_config']);

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((n) => { const p = join(dir, n); return statSync(p).isDirectory() ? files(p) : /\.(ts|tsx)$/.test(n) && !/\.test\.ts$/.test(n) ? [p] : []; });
}

test('Watch code reads only watch tables, tenant identity and its own config', () => {
  const bad: string[] = [];
  let seen = 0;
  for (const d of WATCH_DIRS) for (const f of files(join(SRC, d))) {
    const src = readFileSync(f, 'utf8'), rel = relative(SRC, f);
    for (const m of src.matchAll(/\.from\('(\w+)'\)([^\n]*)/g)) {
      seen++;
      if (!TABLES.has(m[1])) bad.push(`${rel}: .from('${m[1]}')`);
      if (m[1] === 'tenants' && !/\.select\('id, (name|slug|name, slug)'\)/.test(m[2])) bad.push(`${rel}: tenants read beyond id, name and slug`);
      if (m[1] === 'app_config' && !/(KEY|FEED_KEY|DIGEST_KEY)/.test(m[2])) bad.push(`${rel}: app_config read outside Watch's own keys`);
    }
    for (const m of src.matchAll(/\.rpc\('(\w+)'/g)) if (m[1] !== 'watch_rollup') bad.push(`${rel}: rpc ${m[1]}`);
  }
  assert.ok(seen >= 8, 'the scan found the queries');
  assert.deepEqual(bad, []);
  for (const k of ['DIGEST_KEY', 'FEED_KEY']) {
    const all = WATCH_DIRS.flatMap((d) => files(join(SRC, d))).map((f) => readFileSync(f, 'utf8')).join('\n');
    assert.match(all, new RegExp(`${k} = 'watch_`), `${k} is a watch_ key`);
  }
});

test('the rollup only counts: every signal is a count, a duration, a flag or the plan', () => {
  // the newest migration that defines the rollup is the one in force
  const dir = join(SRC, '..', '..', 'supabase', 'migrations');
  const sql = readdirSync(dir).filter((n) => /\.sql$/.test(n)).sort().map((n) => readFileSync(join(dir, n), 'utf8')).filter((t) => t.includes('create or replace function merch.watch_rollup')).pop()!;
  const body = sql.slice(sql.indexOf('create or replace function merch.watch_rollup'), sql.indexOf('revoke all on function merch.watch_rollup'));
  const pairs = [...body.matchAll(/^\s+'(\w+)', (.+?),?$/gm)];
  assert.ok(pairs.length > 40, 'the scan found the signals');
  const OK = /^\((select (count\(|floor\(|percentile_disc\())|^coalesce\(\((tn\.settings|select round\()|^floor\(extract\(epoch from now\(\) - tn\.created_at\)|^tn\.(kind::text|plan)$/;
  const bad = pairs.filter((p) => !OK.test(p[2].trim())).map((p) => p[1]);
  assert.deepEqual(bad, [], 'signals that are not counts or flags');
  assert.doesNotMatch(body, /\b(body|body_en|subject|text_en|from_addr|to_addr|parsed|raw|output|email|display_name|account|soul)\b/, 'no content column is named in the rollup');
});

test('the daily reading is given signals and findings only, never a company name', () => {
  const run = readFileSync(join(SRC, 'lib/watch/run.ts'), 'utf8');
  assert.equal([...run.matchAll(/jsonCall\(/g)].length, 1);
  assert.match(run, /const user = JSON\.stringify\(\{ signals, findings: findings\.map\(\(f\) => \(\{ kind: f\.kind, severity: f\.severity, title: f\.title \}\)\) \}\);/);
});

const base = { age_days: 30, people: 3, owners: 1, active_people_7d: 2, channels_connected: 1, demo: false };

test('rules: a quiet, healthy company raises nothing', () => {
  assert.deepEqual(evaluate(base), []);
  assert.equal(healthOf([]), 'good');
});

test('rules: broken plumbing is act, demo companies keep only plumbing and agent rules', () => {
  const s = { ...base, channels_broken: 1, drafts_queued_48h: 6, oldest_queued_h: 100, owner_last_seen_days: 20 };
  const kinds = evaluate(s).map((f) => f.kind).sort();
  assert.deepEqual(kinds, ['channel_broken', 'owner_quiet', 'queue_stale']);
  assert.equal(healthOf(evaluate(s)), 'act');
  assert.deepEqual(evaluate({ ...s, demo: true }).map((f) => f.kind), ['channel_broken']);
});

test('rules: rates need enough volume to count', () => {
  assert.deepEqual(evaluate({ ...base, runs_24h: 3, run_errors_24h: 3 }), []);
  assert.equal(evaluate({ ...base, runs_24h: 10, run_errors_24h: 6 })[0].severity, 'act');
  assert.deepEqual(evaluate({ ...base, drafts_approved_7d: 1, drafts_rejected_7d: 3 }), []);
  assert.equal(evaluate({ ...base, drafts_approved_7d: 3, drafts_rejected_7d: 3 })[0].kind, 'drafts_rejected');
});

test('rules: no owner and nobody joined', () => {
  const f = evaluate({ ...base, owners: 0, people: 0, invites_pending: 1 });
  assert.equal(f[0].kind, 'no_owner');
  assert.match(f[0].title, /Nobody has joined/);
});

test('rule titles and actions carry no dashes', () => {
  const s = Object.fromEntries(Object.keys({ ...base }).map((k) => [k, 1]));
  for (const r of RULES) for (const v of [r.kind]) assert.doesNotMatch(v, /[–—]/);
  for (const f of evaluate({ ...s, key_errors_24h: 1, channels_broken: 2, mail_stale: 1, records_failed_7d: 3, drafts_queued_48h: 2, owners: 0 })) assert.doesNotMatch(`${f.title} ${f.action}`, /[–—]/);
});

test('sync plan: new, kept, reopened when worse, resolved when cleared', () => {
  const row = (kind: string, severity: 'watch' | 'act', status = 'open') => ({ id: kind, tenant_id: 't', kind, severity, status, title: '', evidence: {}, action: null, seen_count: 1, first_seen_at: '', last_seen_at: '', acknowledged_at: null, acknowledged_by: null, resolved_at: null, note: null }) as FindingRow;
  const f = (kind: string, severity: 'watch' | 'act') => ({ kind, severity, title: '', action: '', evidence: {} });
  const p = plan([row('a', 'watch', 'acknowledged'), row('b', 'act'), row('c', 'watch')], [f('a', 'act'), f('b', 'act'), f('d', 'watch')]);
  assert.deepEqual(p.insert.map((x) => x.kind), ['d']);
  assert.deepEqual(p.update.map((u) => [u.id, u.reopen]), [['a', true], ['b', false]]);
  assert.deepEqual(p.resolve, ['c']);
});
