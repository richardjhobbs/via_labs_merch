import { requireAdmin } from '@/lib/tenant';
// Merch Watch (founder, 13 Dec 2026; lib/watch): how the service is running for each company, from counts only.
// Companies to act on first, then to watch, then fine. VIA Labs only; members never see this.
import Link from 'next/link';
import { supabaseAdmin } from '@/lib/supabase/server';
import { SubmitButton } from '@/components/submit-button';
import { FINDING_COLS, type FindingRow } from '@/lib/watch/run';
import { AREA_OF, type Health } from '@/lib/watch/rules';
import { feedLink } from '@/lib/watch/feed';
import { runWatchNow, sendDigestNow, setFinding } from './actions';
import { FeedCard } from './feed-card';

type Sig = { tenant_id: string; day: string; signals: Record<string, number | boolean | string | null>; computed_at: string; health: Health | null; summary: string | null; summary_at: string | null };
const RANK: Record<string, number> = { act: 0, watch: 1, good: 2 };
const PILL: Record<Health, string> = { act: 'crit', watch: 'warn', good: 'ok' };
const day = (s: string) => new Date(s).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
const age = (s: string) => { const h = Math.round((Date.now() - Date.parse(s)) / 3600_000); return h < 24 ? `${h} h` : `${Math.round(h / 24)} d`; };

export default async function Watch({ searchParams }: { searchParams: Promise<{ saved?: string; error?: string }> }) {
  await requireAdmin();   // the layout checks too, but a page can be asked for without its layout
  const { saved, error } = await searchParams;
  const sb = supabaseAdmin();
  const since = new Date(Date.now() - 7 * 86400_000).toISOString();
  const [{ data: tenants }, { data: sig }, { data: fs }, link] = await Promise.all([
    sb.from('tenants').select('id, name, slug'),
    sb.from('watch_signals').select('tenant_id, day, signals, computed_at, health, summary, summary_at').gte('day', new Date(Date.now() - 2 * 86400_000).toISOString().slice(0, 10)).order('day', { ascending: false }),
    sb.from('watch_findings').select(FINDING_COLS).or(`status.in.(open,acknowledged),resolved_at.gte.${since}`).order('last_seen_at', { ascending: false }).limit(500),
    feedLink(),
  ]);
  // newest row per company
  const latest = new Map<string, Sig>();
  for (const r of (sig || []) as Sig[]) if (!latest.has(r.tenant_id)) latest.set(r.tenant_id, r);
  const findings = (fs || []) as FindingRow[];
  const live = findings.filter((f) => f.status === 'open' || f.status === 'acknowledged');
  const closed = findings.filter((f) => f.status === 'resolved' || f.status === 'dismissed');
  const companies = (tenants || []).map((t) => ({ ...t, s: latest.get(t.id), live: live.filter((f) => f.tenant_id === t.id).sort((a, b) => (a.severity === 'act' ? 0 : 1) - (b.severity === 'act' ? 0 : 1)) }))
    .sort((a, b) => RANK[a.s?.health || 'good'] - RANK[b.s?.health || 'good'] || a.name.localeCompare(b.name));
  const name = new Map((tenants || []).map((t) => [t.id, t.name as string]));
  const open = live.filter((f) => f.status === 'open');
  const checked = [...latest.values()].map((x) => x.computed_at).sort().pop();
  const url = `${process.env.NEXT_PUBLIC_APP_URL || 'https://merch.getvia.xyz'}/api/watch/feed`;
  const head = (s: string) => <div className="small font-medium muted mt-8" style={{ letterSpacing: '.08em', textTransform: 'uppercase', fontSize: 11 }}>{s}</div>;
  const n = (s: Sig | undefined, k: string) => Number(s?.signals?.[k] ?? 0);

  return (
    <div>
      <div className="flex flex-wrap items-center gap-3">
        <h1>Merch Watch</h1>
        <span className="pill crit">{open.filter((f) => f.severity === 'act').length} to act on</span>
        <span className="pill warn">{open.filter((f) => f.severity === 'watch').length} to watch</span>
        <span className="muted small">{checked ? `Checked ${day(checked)}` : 'Not checked yet'} · hourly at :47</span>
        <form action={runWatchNow} className="ml-auto"><SubmitButton className="btn sm">Check now</SubmitButton></form>
        <form action={sendDigestNow}><SubmitButton className="btn sm">Email the digest</SubmitButton></form>
      </div>
      <p className="muted small mt-2" style={{ maxWidth: 760 }}>Counts, states and durations only: who signs in by role, agent runs and errors, the approval queue, connections, document reads, alerts and support. Nothing from inside a company&apos;s records. Jordan gets the same findings through the feed.</p>
      {saved && <div className="notice mt-3">{saved}</div>}
      {error && <div className="notice crit mt-3">{error}</div>}

      <div className="rowdeck grid gap-3 mt-4">
        {companies.map((c) => (
          <div key={c.id} className="card">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <Link href={`/admin/tenants/${c.id}`}><b>{c.name}</b></Link>
              {c.s?.health ? <span className={`pill ${PILL[c.s.health]}`}>{c.s.health === 'act' ? 'act' : c.s.health === 'watch' ? 'watch' : 'fine'}</span> : <span className="pill">not checked</span>}
              {c.s?.signals?.demo === true && <span className="pill">demo</span>}
              <span className="muted small ml-auto">{n(c.s, 'active_people_7d')}/{n(c.s, 'people')} active this week · {n(c.s, 'runs_24h')} runs today · {n(c.s, 'drafts_queued')} in queue · {n(c.s, 'channels_connected')} connected · ${n(c.s, 'cost_24h').toFixed(2)} today</span>
            </div>
            {c.s?.summary && <p className="small mt-2">{c.s.summary}</p>}
            {c.live.map((f) => (
              <div key={f.id} className="mt-3 pt-3" style={{ borderTop: '1px solid var(--line)' }}>
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                  <span className={`pill ${f.severity === 'act' ? 'crit' : 'warn'}`}>{f.severity}</span>
                  <b className="small">{f.title}</b>
                  {f.status === 'acknowledged' && <span className="pill">acknowledged{f.acknowledged_by ? ` · ${f.acknowledged_by.split('@')[0]}` : ''}</span>}
                </div>
                <div className="muted small mt-1">{f.action} · {AREA_OF[f.kind] || 'other'} · since {age(f.first_seen_at)} · seen {f.seen_count}×{f.note ? ` · note: ${f.note}` : ''}</div>
                <div className="flex flex-wrap gap-2 mt-2">
                  {f.status === 'open' && <form action={setFinding}><input type="hidden" name="id" value={f.id} /><input type="hidden" name="to" value="acknowledged" /><SubmitButton className="btn sm">Acknowledge</SubmitButton></form>}
                  {f.status === 'acknowledged' && <form action={setFinding}><input type="hidden" name="id" value={f.id} /><input type="hidden" name="to" value="open" /><SubmitButton className="btn sm">Reopen</SubmitButton></form>}
                  <form action={setFinding} className="flex gap-2"><input type="hidden" name="id" value={f.id} /><input type="hidden" name="to" value="dismissed" /><input className="input sm" name="note" placeholder="Why (optional)" style={{ maxWidth: 220 }} /><SubmitButton className="btn sm">Dismiss</SubmitButton></form>
                </div>
              </div>
            ))}
          </div>
        ))}
      </div>

      {head('Cleared in the last 7 days')}
      <div className="card mt-2" style={{ padding: 0 }}>
        <table className="t stack"><tbody>
          {closed.map((f) => <tr key={f.id}><td>{name.get(f.tenant_id)}</td><td>{f.title}</td><td className="muted">{f.status === 'dismissed' ? `dismissed${f.note ? `: ${f.note}` : ''}` : 'cleared'}</td><td className="muted">{f.resolved_at ? day(f.resolved_at) : ''}</td></tr>)}
          {!closed.length && <tr><td className="muted">Nothing cleared this week.</td></tr>}
        </tbody></table>
      </div>

      {head('Team link')}
      <div className="mt-2" style={{ maxWidth: 760 }}><FeedCard since={link.since} url={url} /></div>
    </div>
  );
}
