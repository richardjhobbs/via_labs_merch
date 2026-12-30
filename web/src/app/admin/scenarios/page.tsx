import { requireAdmin } from '@/lib/tenant';
// Behaviour tests (founder, 30 Dec 2026; lib/scenarios): the agent's core behaviours, run through the real inbound
// pipeline on VIA's own test company after every deploy and judged in code. VIA Labs only.
import { supabaseAdmin } from '@/lib/supabase/server';
import { SubmitButton } from '@/components/submit-button';
import { SCENARIOS, type Check } from '@/lib/scenarios/defs';
import { runScenarios } from './actions';

type Row = { id: string; batch: string; key: string; po: string; step: number; status: 'running' | 'pass' | 'fail'; checks: Check[]; drafts: ({ seq?: number; title?: string; party?: string; body?: string; body_en?: string | null; impact?: string | null })[]; started_at: string; finished_at: string | null };
const when = (s: string) => new Date(s).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Singapore' });
const PILL = { running: 'warn', pass: 'ok', fail: 'crit' } as const;

export default async function Scenarios() {
  await requireAdmin();
  const { data } = await supabaseAdmin().from('scenario_runs').select('id, batch, key, po, step, status, checks, drafts, started_at, finished_at').order('started_at', { ascending: false }).limit(SCENARIOS.length * 6);
  const rows = (data || []) as Row[], batches = [...new Set(rows.map((r) => r.batch))];
  const running = rows.some((r) => r.status === 'running');
  return (
    <div className="max-w-5xl">
      <div className="flex items-center gap-3 flex-wrap">
        <h1>Behaviour tests</h1>
        <form action={runScenarios} className="ml-auto"><SubmitButton className="btn primary sm">{running ? 'Run again' : 'Run now'}</SubmitButton></form>
      </div>
      <p className="small muted mt-1" style={{ maxWidth: '70ch' }}>Each test sends a customer&apos;s or factory&apos;s message through the real agent on VIA&apos;s own test company and checks, in code, what it drafted. A run starts by itself after every deploy and takes about ten minutes. A failure is emailed to VIA Labs.</p>
      {!batches.length && <div className="card mt-4 small">No run yet. Press Run now.</div>}
      {batches.map((b, i) => { const mine = rows.filter((r) => r.batch === b).sort((x, y) => SCENARIOS.findIndex((s) => s.key === x.key) - SCENARIOS.findIndex((s) => s.key === y.key)); const bad = mine.filter((r) => r.status === 'fail').length, going = mine.some((r) => r.status === 'running'); return (
        <details key={b} className="card mt-4" open={i === 0}>
          <summary className="flex items-center gap-2 flex-wrap" style={{ cursor: 'pointer' }}><span className="font-medium">{when(mine[0].started_at)}</span><span className={`pill ${going ? 'warn' : bad ? 'crit' : 'ok'}`}>{going ? 'Running' : bad ? `${bad} failed` : 'All passed'}</span><span className="small muted">{mine.length} tests</span></summary>
          <div className="grid gap-3 mt-3">{mine.map((r) => { const s = SCENARIOS.find((x) => x.key === r.key); return (
            <div key={r.id} style={{ borderTop: '1px solid var(--line2)', paddingTop: 10 }}>
              <div className="flex items-center gap-2 flex-wrap"><span className={`pill ${PILL[r.status]}`}>{r.status === 'running' ? `Running, message ${r.step + 1} of ${s?.steps.length || 1}` : r.status === 'pass' ? 'Passed' : 'Failed'}</span><span className="font-medium small">{s?.behaviour || r.key}</span><span className="small muted">PO {r.po}</span></div>
              {!!r.checks.length && <ul className="small mt-2 grid gap-1" style={{ listStyle: 'none', padding: 0 }}>{r.checks.map((c) => <li key={c.name} style={{ color: c.ok ? 'inherit' : 'var(--crit)' }}>{c.ok ? '✓' : '✗'} {c.name}{c.detail ? <span className="muted"> · {c.detail}</span> : null}</li>)}</ul>}
              {r.drafts.filter((d) => d.body).map((d) => <details key={d.seq} className="small mt-2"><summary style={{ cursor: 'pointer' }}>Q-{d.seq} to the {d.party}: {d.title}</summary><div className="mt-1 muted">{d.impact}</div><div className="mt-1" style={{ whiteSpace: 'pre-wrap' }}>{d.body_en || d.body}</div></details>)}
            </div>); })}</div>
        </details>); })}
    </div>
  );
}
