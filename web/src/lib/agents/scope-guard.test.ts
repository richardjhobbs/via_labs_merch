// Scope guard (migration 0042): every read or write of what an agent is told or remembers names the company it
// belongs to. This test reads the source and fails when a query on those tables carries no company filter, so a
// new feature cannot quietly read one company's lessons, library or agent memory into another company's run.
// A query keyed by one row of the company (an agent, an order, a draft, the row itself) counts, because that row
// was itself fetched for the company. Anything that crosses companies on purpose is listed in CROSS with its reason.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';

const ROOT = join(__dirname, '..', '..');
const TABLES = ['agent_lessons', 'knowledge_docs', 'agent_memory', 'agent_messages', 'market_refs'];
const KEYED = /tenant_id|\.eq\('(agent_id|order_id|id|to_agent_id|from_agent_id|draft_id)'|\.in\('(id|agent_id)'/;
// file: the reason it may read across companies
const CROSS: Record<string, string> = {
  'lib/agents/manager.ts#deliverBriefs': 'the minute job emails each person their own brief; rows are matched back to the person by tenant_id and agent before anything is sent',
  'lib/costing/market-db.ts#marketSeries': 'market_refs has no company on purpose (founder, 14 Dec 2026): public or licensed figures VIA Labs enters by hand, dated and sourced, the same for every company; published rows only',
  'lib/costing/market-db.ts#marketAll': 'market_refs has no company on purpose (founder, 14 Dec 2026): public or licensed figures VIA Labs enters by hand, dated and sourced, the same for every company; the console list',
  'app/admin/market/actions.ts#addRef': 'market_refs has no company on purpose (founder, 14 Dec 2026): public or licensed figures VIA Labs enters by hand, dated and sourced, the same for every company; written only by a platform admin in the console',
};

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((n) => { const p = join(dir, n); return statSync(p).isDirectory() ? files(p) : /\.(ts|tsx)$/.test(n) && !/\.test\.ts$/.test(n) ? [p] : []; });
}

// the statement a query starts: up to the end of the line that closes it (queries here are one statement per line)
function statementAt(src: string, i: number) {
  const end = src.indexOf('\n', i);
  return src.slice(i, end === -1 ? src.length : end);
}

test('every query on lessons, the library and agent memory names its company', () => {
  const bad: string[] = [];
  let seen = 0;
  for (const f of files(ROOT)) {
    const src = readFileSync(f, 'utf8'), rel = relative(ROOT, f);
    for (const t of TABLES) {
      const re = new RegExp(`\\.from\\('${t}'\\)`, 'g');
      for (let m = re.exec(src); m; m = re.exec(src)) {
        seen++;
        const st = statementAt(src, m.index);
        if (KEYED.test(st)) continue;
        const fn = [...src.slice(0, m.index).matchAll(/function (\w+)/g)].pop()?.[1] || '';
        if (CROSS[`${rel}#${fn}`]) continue;
        bad.push(`${rel} (${fn || 'top level'}): ${st.trim().slice(0, 140)}`);
      }
    }
  }
  assert.ok(seen > 10, 'the scan found the queries');
  assert.deepEqual(bad, [], 'queries with no company filter');
});

test('library search always passes the company and never a customer the caller did not resolve', () => {
  let seen = 0;
  for (const f of files(ROOT)) {
    const src = readFileSync(f, 'utf8');
    for (let i = src.indexOf("rpc('search_knowledge'"); i !== -1; i = src.indexOf("rpc('search_knowledge'", i + 1)) {
      seen++;
      const st = statementAt(src, i);
      assert.match(st, /p_tenant: T\b/, 'the company comes from the run, not from the model');
      assert.match(st, /p_customer: cust\?\.id \|\| null/, 'the customer is the one resolved and scope-checked in code');
    }
  }
  assert.equal(seen, 1, 'one caller: the search_knowledge tool');
});

test('the company prompt holds company lessons only, and a proposal can only come from chat', () => {
  const learning = readFileSync(join(ROOT, 'lib/agents/learning.ts'), 'utf8');
  assert.match(learning, /confirmedLessons[\s\S]{0,400}\.eq\('scope', 'company'\)/);
  assert.match(learning, /customerRules[\s\S]{0,600}\.eq\('scope', 'customer'\)\.eq\('scope_id', customer\.id\)/);
  const tools = readFileSync(join(ROOT, 'lib/agents/tools.ts'), 'utf8');
  assert.match(tools, /ctx\.trigger === 'chat' && ctx\.userId && ctx\.role && !\['viewer', 'partner'\]\.includes\(ctx\.role\) \? \[propose_lesson\]/);
  const mcp = readFileSync(join(ROOT, 'lib/mcp/core.ts'), 'utf8');
  assert.doesNotMatch(mcp, /propose_lesson|search_knowledge/, 'neither is offered to an outside agent');
});

test('market references are read in one file, written only by the console, and fed by no company table', () => {
  const where: string[] = [];
  for (const f of files(ROOT)) if (readFileSync(f, 'utf8').includes("from('market_refs')")) where.push(relative(ROOT, f));
  assert.deepEqual(where.sort(), ['app/admin/market/actions.ts', 'lib/costing/market-db.ts']);
  const db = readFileSync(join(ROOT, 'lib/costing/market-db.ts'), 'utf8'), admin = readFileSync(join(ROOT, 'app/admin/market/actions.ts'), 'utf8');
  // the reader writes nothing to it, and the only other table it touches is the company's own counters
  assert.doesNotMatch(db, /from\('market_refs'\)\.(insert|update|upsert|delete)/);
  assert.deepEqual([...new Set([...db.matchAll(/\.from\('(\w+)'\)/g)].map((m) => m[1]))].sort(), ['cost_counters', 'market_refs']);
  // the console writes from the typed form only: it reads no workspace table at all
  assert.deepEqual([...new Set([...admin.matchAll(/\.from\('(\w+)'\)/g)].map((m) => m[1]))], ['market_refs']);
  assert.match(admin, /requireAdmin\(\)/);
});

// Public scope (CLAUDE.md "Public scope", docs/public-agent.md): the network profile is built only from the
// company's own profile files and website that an owner or manager hands the agent, what that person corrects on
// the profile page, and the company's own accepted certificates from its ESG records.
// Nothing reads orders, styles, records, conversations, drafts, the ledger, parties, prices, lessons or the library,
// with one exception (founder, 21 Dec 2026): merch.network_facts(), aggregates of the company's own work, called from
// profile-db.ts only and mapped to the profile's codes and bands by lib/network/facts.ts ("Suggested from your work").
test('the VIA network profile reads only its own table, the company row and its own ESG certificates', () => {
  const ALLOWED = new Set(['network_profiles', 'tenants', 'esg_tasks', 'esg_submissions']);
  const dirs = ['lib/network', 'app/app/[tenant]/network'];
  const bad: string[] = [];
  for (const d of dirs) for (const f of files(join(ROOT, d))) {
    const src = readFileSync(f, 'utf8');
    for (const m of src.matchAll(/\.from\('(\w+)'\)/g)) if (!ALLOWED.has(m[1])) bad.push(`${relative(ROOT, f)}: ${m[1]}`);
    for (const m of src.matchAll(/\.rpc\('(\w+)'/g)) if (m[1] !== 'ledger_append' && !(m[1] === 'network_facts' && relative(ROOT, f) === 'lib/network/profile-db.ts')) bad.push(`${relative(ROOT, f)}: rpc ${m[1]}`);
  }
  assert.deepEqual(bad, []);
  const where: string[] = [];
  for (const f of files(ROOT)) if (readFileSync(f, 'utf8').includes("from('network_profiles')")) where.push(relative(ROOT, f));
  assert.deepEqual(where.sort(), ['app/app/[tenant]/network/network-actions.ts', 'lib/network/profile-db.ts']);
  const facts: string[] = [];
  for (const f of files(ROOT)) if (/rpc\('network_facts'/.test(readFileSync(f, 'utf8'))) facts.push(relative(ROOT, f));
  assert.deepEqual(facts, ['lib/network/profile-db.ts']);
  // only codes, bands and counts are kept: the stored facts carry no free text but loading ports
  const pure = readFileSync(join(ROOT, 'lib/network/facts.ts'), 'utf8');
  assert.doesNotMatch(pure, /supabase|\.from\(|\.rpc\(/);
});
