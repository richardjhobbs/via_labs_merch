// VIA Labs console: market references (docs/costing.md, Stage D). The one set of figures every company's costing
// and agent may read: public or licensed, each row dated and sourced, entered here by hand. Never fed by a company.
import { requireAdmin } from '@/lib/tenant';
import { marketAll } from '@/lib/costing/market-db';
import { MARKET_KINDS, figure, seriesOf } from '@/lib/costing/market';
import { SubmitButton } from '@/components/submit-button';
import { addRef, deleteRef, publishRef, withdrawRef } from './actions';

export default async function Market({ searchParams }: { searchParams: Promise<{ saved?: string; error?: string }> }) {
  await requireAdmin();
  const { saved, error } = await searchParams;
  const rows = await marketAll();
  const drafts = rows.filter((r) => r.status === 'draft'), live = seriesOf(rows.filter((r) => r.status === 'published')), gone = rows.filter((r) => r.status === 'withdrawn');
  const head = (s: string) => <div className="small font-medium muted mt-8" style={{ letterSpacing: '.08em', textTransform: 'uppercase', fontSize: 11 }}>{s}</div>;
  const src = (r: { source: string; source_url: string | null; licence: string }) => <>{r.source_url ? <a href={r.source_url} target="_blank" rel="noreferrer">{r.source}</a> : r.source} · {r.licence}</>;
  const act = (fn: (f: FormData) => Promise<void>, id: string, label: string, cls = 'btn sm') => <form action={fn}><input type="hidden" name="id" value={id} /><SubmitButton className={cls}>{label}</SubmitButton></form>;
  return (
    <div style={{ maxWidth: 1100 }}>
      <h1>Market references</h1>
      <p className="muted small mt-2" style={{ maxWidth: '90ch' }}>Fibre, yarn and fabric prices, wages, exchange rates, freight, energy, duty and country notes that every company&apos;s costing review and agent can read. Public or licensed sources only, every row dated and sourced. Nothing here comes from a company&apos;s quotes, costings or library, and nothing may be copied in from one. A new figure is a new row with the same series name, so the series keeps its history. A published figure is fixed: withdraw it and add the correction.</p>
      {saved && <div className="notice ok mt-3">{saved}</div>}
      {error && <div className="notice crit mt-3">{error}</div>}

      <div className="card mt-4 small"><h2 style={{ fontSize: 15 }} className="mb-3">New figure</h2>
        <form action={addRef} className="grid gap-2" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))' }}>
          <label className="f"><span>Series (same for every figure of it)</span><input className="input sm" name="series" maxLength={60} required placeholder="cotton-a-index" list="series" /></label>
          <datalist id="series">{[...new Set(rows.map((r) => r.series))].map((s) => <option key={s} value={s} />)}</datalist>
          <label className="f"><span>Kind</span><select className="input sm" name="kind" required>{MARKET_KINDS.map((k) => <option key={k} value={k}>{k}</option>)}</select></label>
          <label className="f"><span>Name, as people read it</span><input className="input sm" name="name" maxLength={200} required /></label>
          <label className="f"><span>Country code (empty: world)</span><input className="input sm" name="region" maxLength={2} placeholder="BD" /></label>
          <label className="f"><span>Value</span><input className="input sm" name="value" inputMode="decimal" /></label>
          <label className="f"><span>Currency</span><input className="input sm" name="currency" maxLength={3} placeholder="USD" /></label>
          <label className="f"><span>Unit</span><input className="input sm" name="unit" maxLength={40} placeholder="per kg" /></label>
          <label className="f"><span>Date the figure is for</span><input className="input sm" type="date" name="as_of" required /></label>
          <label className="f"><span>Source</span><input className="input sm" name="source" maxLength={200} required /></label>
          <label className="f"><span>Source link</span><input className="input sm" name="source_url" maxLength={500} placeholder="https://" /></label>
          <label className="f"><span>Licence (public, or the licence)</span><input className="input sm" name="licence" maxLength={200} required /></label>
          <label className="f"><span>Material words it matches</span><input className="input sm" name="match" maxLength={300} placeholder="cotton, cvc" /></label>
          <label className="f" style={{ gridColumn: '1 / -1' }}><span>Note (a country note needs no value)</span><textarea className="input sm" name="note" rows={2} maxLength={2000} /></label>
          <div style={{ gridColumn: '1 / -1' }}><SubmitButton className="btn sm">Add as a draft</SubmitButton></div>
        </form>
      </div>

      {head(`Drafts (${drafts.length})`)}
      {drafts.map((r) => <div key={r.id} className="card mt-3 small flex items-start gap-3 flex-wrap">
        <div style={{ flex: 1, minWidth: 240 }}><b>{r.name}</b> <span className="muted">{r.series} · {r.kind}{r.region ? ` · ${r.region}` : ''} · {r.as_of}</span>
          <div>{figure(r)}</div>{r.note && <div className="muted">{r.note}</div>}<div className="muted">{src(r)}{r.match.length ? ` · matches: ${r.match.join(', ')}` : ''}</div></div>
        <div className="flex gap-2">{act(publishRef, r.id, 'Publish', 'btn primary sm')}{act(deleteRef, r.id, 'Delete')}</div>
      </div>)}

      {head(`Published (${live.length} series)`)}
      {!live.length && <p className="muted small mt-3">Nothing published. Companies see an empty Market references card and the agent says there are none.</p>}
      {live.map((s) => <div key={s.series} className="card mt-3 small">
        <div><b>{s.name}</b> <span className="muted">{s.series} · {s.kind}{s.region ? ` · ${s.region}` : ''}{s.match.length ? ` · matches: ${s.match.join(', ')}` : ''}</span>{s.change_pct != null && <span className="pill" style={{ marginLeft: 8 }}>{s.change_pct > 0 ? '+' : ''}{s.change_pct}%</span>}</div>
        <div className="tw mt-2"><table className="t"><tbody>{s.rows.map((r) => <tr key={r.id}><td style={{ whiteSpace: 'nowrap' }}>{r.as_of}</td><td>{figure(r)}{r.note ? <div className="muted">{r.note}</div> : null}</td><td className="muted">{src(r)}</td><td className="text-right">{act(withdrawRef, r.id, 'Withdraw')}</td></tr>)}</tbody></table></div>
      </div>)}

      {gone.length > 0 && <>{head(`Withdrawn (${gone.length})`)}
        <div className="card mt-3 small">{gone.map((r) => <div key={r.id} className="muted">{r.as_of} · {r.name} · {figure(r)} · {r.source}</div>)}</div></>}
    </div>
  );
}
