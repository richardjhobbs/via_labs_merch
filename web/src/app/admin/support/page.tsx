import { requireAdmin } from '@/lib/tenant';
// VIA Labs console: the support desk across companies. Change proposals first (they wait for a decision),
// then tickets that need a person, then the rest.
import Link from 'next/link';
import { supabaseAdmin } from '@/lib/supabase/server';
import { TICKET_COLS, DONE, type Ticket } from '@/lib/helpdesk/desk';
import { decideProposal, saveTriageToken, testTriageLink } from './actions';
import { triageLink } from '@/lib/helpdesk/fire';
import { SubmitButton } from '@/components/submit-button';

type Proposal = { merged_sha: string | null; stuck_reason: string | null; id: string; number: number; kind: string; title: string; problem: string; affected: string | null; suggested: string | null; repro: string | null; status: string; lane: string | null; scope: string | null; plan: string | null; risk_flags: string[]; github_issue: number | null; pr_url: string | null; decided_by_email: string | null; decision_note: string | null; created_at: string; ticket_id: string | null; tenants: { name: string } | null; support_tickets: { number: number; opened_by_name: string | null } | null };
const OPEN_P = ['proposed', 'planned', 'greenlit', 'building', 'pr_open'];
// What the founder can do with each open proposal (actions.ts decideProposal). No manual "shipped": the app
// says a change is live only when production runs it.
const actionsFor = (p: Proposal): [string, string][] => {
  if (p.merged_sha) return [];
  if (['proposed', 'planned'].includes(p.status) && !p.decided_by_email) return [['greenlit', 'Greenlight: build and deploy'], ['declined', 'Decline']];
  return p.stuck_reason || (p.risk_flags || []).length ? [['rebuild', 'Build again'], ['declined', 'Decline']] : [['declined', 'Decline']];
};
const stage = (p: Proposal) => {
  if (p.merged_sha) return `Merged as ${p.merged_sha.slice(0, 7)}: goes live with the production deployment, then you and the person who asked are told.`;
  if (p.status === 'pr_open') return 'Pull request open.';
  if (p.status === 'building') return 'Being built.';
  if (p.status === 'greenlit') return 'Greenlit: the build agent is starting.';
  return 'Waiting for your decision. Greenlight builds, checks, merges and deploys it with no further step.';
};

export default async function SupportDesk({ searchParams }: { searchParams: Promise<{ saved?: string; all?: string; error?: string }> }) {
  await requireAdmin();   // the layout checks too, but a page can be asked for without its layout
  const { saved, all, error } = await searchParams;
  const sb = supabaseAdmin();
  const [{ data: pr }, { data: tk }, link] = await Promise.all([
    sb.from('change_proposals').select('*, tenants(name), support_tickets(number, opened_by_name)').order('created_at', { ascending: false }).limit(200),
    sb.from('support_tickets').select(`${TICKET_COLS}, tenants(name)`).order('last_message_at', { ascending: false }).limit(300),
    triageLink(),
  ]);
  const proposals = (pr || []) as unknown as Proposal[];
  const tickets = (tk || []) as unknown as (Ticket & { tenants: { name: string } | null })[];
  const openP = proposals.filter((p) => OPEN_P.includes(p.status)), closedP = proposals.filter((p) => !OPEN_P.includes(p.status));
  const waiting = tickets.filter((x) => x.status === 'with_via');
  const rest = tickets.filter((x) => x.status !== 'with_via' && (all || !DONE.includes(x.status)));
  const day = (s: string) => new Date(s).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
  const head = (s: string) => <div className="small font-medium muted mt-8" style={{ letterSpacing: '.08em', textTransform: 'uppercase', fontSize: 11 }}>{s}</div>;
  const ticketRow = (x: (typeof tickets)[number]) => (
    <Link key={x.id} href={`/admin/support/${x.id}`} className="card flex flex-wrap items-center gap-x-3 gap-y-1 no-underline" style={{ color: 'inherit', padding: '10px 14px' }}>
      <span className="mono muted">#{x.number}</span>
      <b className="min-w-0" style={{ flex: '1 1 220px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{x.title}</b>
      <span className="muted small">{x.tenants?.name} · {x.opened_by_name} · {x.kind} · {day(x.last_message_at)}</span>
      <span className={`pill ${x.status === 'with_via' ? 'warn' : ''}`}>{x.status.replace('_', ' ')}</span>
    </Link>
  );
  return (
    <div style={{ maxWidth: 820 }}>
      <h1>Support desk</h1>
      {saved && <div className="notice mt-3">{saved === '1' ? 'Saved.' : saved}</div>}
      {error && <div className="notice crit mt-3">{error}</div>}

      <div className="card mt-4">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <b>Build agent link</b>
          {link.connected ? <span className="pill ok">connected</span> : <span className="pill crit">not connected</span>}
          <span className="muted small">{link.connected ? 'Greenlight starts the build at once.' : 'Greenlight is recorded but nothing is built until this is connected.'}</span>
          {link.connected && <form action={testTriageLink} className="ml-auto"><SubmitButton className="btn sm">Test</SubmitButton></form>}
        </div>
        {link.source !== 'env' && <details className="mt-2" open={!link.connected}>
          <summary className="small" style={{ cursor: 'pointer' }}>{link.connected ? 'Replace the token' : 'Connect'}</summary>
          <ol className="small mt-2" style={{ paddingLeft: 18, listStyle: 'decimal', color: 'var(--fg2)' }}>
            <li>Open <a href="https://claude.ai/code/routines" target="_blank" rel="noopener">claude.ai/code/routines</a> and click <b>VIA Merch support triage (on Greenlight)</b>.</li>
            <li>Open its menu, choose <b>Edit</b>. In the <b>Trigger</b> row click <b>+</b>, choose <b>API</b>, then <b>Generate token</b>.</li>
            <li>Copy the token (it is shown once) and paste it here. Saving tests the link straight away.</li>
          </ol>
          <form action={saveTriageToken} className="flex flex-wrap gap-2 mt-2">
            <input className="input" name="token" type="password" autoComplete="off" required placeholder="sk-ant-..." style={{ flex: '1 1 260px', padding: '5px 8px', fontSize: 12.5 }} />
            <SubmitButton className="btn primary sm">Save and test</SubmitButton>
          </form>
        </details>}
      </div>

      {head(`Change proposals (${openP.length})`)}
      <div className="grid gap-3 mt-3">
        {!openP.length && <div className="muted small">None waiting.</div>}
        {openP.map((p) => (
          <div key={p.id} className="card">
            <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
              <span className="mono muted">P{p.number}</span><b style={{ fontSize: 15 }}>{p.title}</b>
              <span className="pill">{p.kind}</span><span className="pill agent">{p.status.replace('_', ' ')}</span>
              
              <span className="muted small ml-auto">{p.tenants?.name}{p.support_tickets ? <> · <Link href={`/admin/support/${p.ticket_id}`}>#{p.support_tickets.number} {p.support_tickets.opened_by_name}</Link></> : null} · {day(p.created_at)}</span>
            </div>
            <p className="small mt-2" style={{ whiteSpace: 'pre-wrap', color: 'var(--fg2)' }}>{p.problem}</p>
            {p.affected && <p className="small mt-1"><b>Affected:</b> {p.affected}</p>}
            {p.suggested && <p className="small mt-1" style={{ whiteSpace: 'pre-wrap' }}><b>Suggested:</b> {p.suggested}</p>}
            {p.repro && <p className="small mt-1" style={{ whiteSpace: 'pre-wrap' }}><b>Steps:</b> {p.repro}</p>}
            {p.plan && <details className="mt-2"><summary className="small" style={{ cursor: 'pointer' }}>Plan{p.scope ? ` · ${p.scope}` : ''}</summary><p className="small mt-1" style={{ whiteSpace: 'pre-wrap' }}>{p.plan}</p></details>}
            {!!p.risk_flags?.length && <div className="flex flex-wrap gap-1 mt-2">{p.risk_flags.map((f) => <span key={f} className="pill crit">{f}</span>)}</div>}
            {p.github_issue && <p className="small mt-1"><a href={`https://github.com/richardjhobbs/via_labs_merch/issues/${p.github_issue}`} target="_blank" rel="noopener">Issue #{p.github_issue}</a></p>}
            {p.pr_url && <p className="small mt-1"><a href={p.pr_url} target="_blank" rel="noopener">{p.pr_url}</a></p>}
            <p className="muted small mt-2">{stage(p)}</p>
            {p.stuck_reason && <div className="notice crit mt-2 small">{p.stuck_reason}{p.merged_sha ? <> <a href="https://vercel.com/richard-entrepotasis-projects/via-labs-merch-sanj/deployments" target="_blank" rel="noopener">Open the deployments in Vercel</a>.</> : ' Deal with the cause, then press Build again.'}</div>}
            <div className="flex flex-wrap items-center gap-2 mt-3">
              {actionsFor(p).map(([v, label]) => (
                <form key={v} action={decideProposal} className="flex items-center gap-2">
                  <input type="hidden" name="id" value={p.id} />
                  <input type="hidden" name="status" value={v} />
                  {v === 'declined' && <input className="input" name="note" placeholder="Reason (shown to the person)" style={{ width: 220, padding: '5px 8px', fontSize: 12.5 }} />}
                  <SubmitButton className={`btn sm ${v === 'greenlit' || v === 'rebuild' ? 'primary' : v === 'declined' ? 'red' : ''}`}>{label}</SubmitButton>
                </form>
              ))}
            </div>
          </div>
        ))}
      </div>

      {head(`Waiting for VIA Labs (${waiting.length})`)}
      <div className="grid gap-2 mt-3">{waiting.length ? waiting.map(ticketRow) : <div className="muted small">None.</div>}</div>

      {head(all ? 'All other tickets' : 'Other open tickets')}
      <div className="grid gap-2 mt-3">{rest.length ? rest.map(ticketRow) : <div className="muted small">None.</div>}</div>
      <p className="small mt-3">{all ? <Link className="btn sm" href="/admin/support">Open only</Link> : <Link className="btn sm" href="/admin/support?all=1">Show closed too</Link>}</p>

      {!!closedP.length && <>
        {head('Decided proposals')}
        <div className="grid gap-1 mt-3 small">{closedP.slice(0, 50).map((p) => <div key={p.id}><span className="mono muted">P{p.number}</span> {p.title} · <span className="muted">{p.status}{p.decided_by_email ? ` · ${p.decided_by_email}` : ''}{p.decision_note ? ` · ${p.decision_note}` : ''}</span>{p.pr_url && <> · <a href={p.pr_url} target="_blank" rel="noopener">PR</a></>}</div>)}</div>
      </>}
    </div>
  );
}
