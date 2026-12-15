// The review before quoting (docs/costing.md, Stage B): our costing beside every factory's quote, what stands out,
// and the quote to the customer: prepared by a person, approved by an owner or manager, then queued as one gated
// draft. Owners, managers and merchandisers only. Every figure is lib/costing/{calc,quote}.ts; no model is called.
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getTranslations } from 'next-intl/server';
import { requireTenant } from '@/lib/tenant';
import { supabaseServer } from '@/lib/supabase/server';
import { getStyle } from '@/lib/styles';
import { styleRecords, costingVersions, techPackVersions } from '@/lib/records';
import { buildUp, type Line } from '@/lib/costing/calc';
import { COMPARE_ROWS, buyTarget, review, suggestions, type Flag } from '@/lib/costing/quote';
import { COSTING_ROLES, RULES_ROLES, allSheets, askedTargets, counterBasis, loadRules, quoteCols, quoteLines, quoteTotals, sheetLines } from '@/lib/costing/load';
import { counterPoints, figure, relevant, standing } from '@/lib/costing/market';
import { latestCounters, marketSeries } from '@/lib/costing/market-db';
import { listMaterials } from '@/lib/samples';
import { listCm } from '@/lib/costing/library-db';
import { SubmitButton } from '@/components/submit-button';
import { addFactoryQuote, approveQuote, draftCounter, draftQuote, draftRfq, prepareQuote, setAsideSheet } from '../../quote-actions';

const fmt = (v: number | null | undefined, d = 2) => (v == null ? '—' : v.toLocaleString('en-GB', { minimumFractionDigits: d, maximumFractionDigits: d >= 2 ? 4 : d }));

export default async function CostingReview({ params, searchParams }: { params: Promise<{ tenant: string; id: string }>; searchParams: Promise<{ added?: string; saved?: string; prepared?: string; approved?: string; error?: string }> }) {
  const { tenant: slug, id } = await params; const q = await searchParams;
  const { tenant, membership } = await requireTenant(slug);
  const [t, sb] = await Promise.all([getTranslations('costing'), supabaseServer()]);
  const base = `/app/${slug}/styles/${id}`;
  const s = await getStyle(tenant.id, id, sb);
  if (!s) notFound();
  const back = <Link href={`${base}/costing`} className="btn sm">← {t('review.back')}</Link>;
  if (!COSTING_ROLES.includes(membership.role)) return <div className="max-w-5xl">{back}<h1 className="mt-2">{t('review.title')}</h1><div className="notice mt-3">{t('noAccess')}</div></div>;
  const canEdit = membership.id !== 'admin', canApprove = canEdit && RULES_ROLES.includes(membership.role);
  const [sheets, R, records, askedBy, cms, market, counters, mats, partiesQ] = await Promise.all([allSheets(sb, tenant.id, id), loadRules(sb, tenant.id, s.customer?.id), styleRecords(sb, tenant.id, id), askedTargets(sb, tenant.id, id), s.category ? listCm(sb, tenant.id, { category: s.category, status: ['accepted'] }) : Promise.resolve([]), marketSeries(), latestCounters(sb, tenant.id, id), listMaterials(tenant.id, id, sb),
    sb.from('parties').select('id, name, kind, country').eq('tenant_id', tenant.id).is('archived_at', null).order('name')]);
  const internal = sheets.filter((x) => x.kind === 'internal');
  const basis = internal.find((x) => x.status === 'confirmed' || x.status === 'approved') || null;
  const shown = basis || internal[0] || null;
  const fq = sheets.filter((x) => x.kind === 'factory_quote' && x.status !== 'superseded' && x.status !== 'draft');
  const [lines, qLines] = await Promise.all([shown ? sheetLines(sb, tenant.id, shown.id) : Promise.resolve([] as Line[]), quoteLines(sb, tenant.id, fq.map((x) => x.id))]);
  const rules = shown?.rules || R.rules, cur = shown?.currency || s.currency;
  const qty = shown?.quantity ?? null, target = s.target_price != null && s.currency === cur ? s.target_price : null;
  const ours = shown ? buildUp(lines, rules, { qty }) : null;
  const cols0 = quoteCols(sheets, qLines).map((c) => { const a = c.party_id ? askedBy.get(c.party_id) : null; return a ? { ...c, asked: a.target, asked_currency: a.currency } : c; });
  const { cols, flags } = review(ours, cols0, rules, cur, { qty, target, today: new Date().toLocaleDateString('en-CA', { timeZone: tenant.tz }) });
  const sugg = suggestions(basis ? ours : null, lines, rules, cols, { qty, target });
  const files = costingVersions(records).filter((r) => r.parsed && !fq.some((x) => x.record_id === r.id));
  const parties = ((partiesQ.data || []) as { id: string; name: string; kind: string; country: string | null }[]).filter((p) => p.id !== s.customer?.id);
  const guess = (name: string | null | undefined) => { const n = (name || '').trim().toLowerCase(); return n ? parties.find((p) => p.name.toLowerCase() === n || p.name.toLowerCase().includes(n) || n.includes(p.name.toLowerCase()))?.id || '' : ''; };
  const factories = parties.filter((p) => p.kind === 'factory' || p.kind === 'trading');
  const asked = shown ? buyTarget(lines, rules, { qty, price: target }) : null;
  const tp = techPackVersions(records)[0] || null;
  const cq = sheets.find((x) => x.kind === 'customer_quote' && (x.status === 'confirmed' || x.status === 'approved')) || null;
  const cqT = cq ? quoteTotals(cq) : null;
  const date = (v: string | null) => (v ? new Date(v).toLocaleDateString('en-GB', { timeZone: tenant.tz, day: '2-digit', month: 'short', year: 'numeric' }) : '');
  const money = (v: number | null | undefined) => (v == null ? '—' : `${cur} ${fmt(v)}`);
  const rowName = (k: (typeof COMPARE_ROWS)[number]) => (k === 'price' ? t('build.price') : k === 'overhead' ? t('cmp.overhead') : k === 'profit' ? t('cmp.profit') : t(`group.${k}`));
  const flagText = (f: Flag) => {
    switch (f.kind) {
      case 'noRate': return t('flag.noRate', { party: f.party, cur: f.cur });
      case 'expired': return t('flag.expired', { party: f.party, date: f.date });
      case 'moq': return t('flag.moq', { party: f.party, moq: f.moq.toLocaleString('en-GB'), qty: f.qty.toLocaleString('en-GB') });
      case 'aboveAsked': case 'metAsked': return t(`flag.${f.kind}`, { party: f.party, diff: money(f.diff) });
      case 'aboveTarget': case 'withinTarget': return t(`flag.${f.kind}`, { party: f.party, diff: money(f.diff) });
      case 'groupHigh': case 'groupLow': return t(`flag.${f.kind}`, { party: f.party, group: rowName(f.group), diff: money(f.diff), pct: fmt(f.pct, 0) });
      case 'lowest': return t('flag.lowest', { party: f.party, price: money(f.price) });
      default: return t(`flag.${f.kind}`, { diff: money(f.diff), margin: fmt(f.margin, 1) });
    }
  };
  const tone = (f: Flag) => (['expired', 'moq', 'aboveTarget', 'aboveAsked', 'groupHigh', 'oursAboveTarget', 'noRate'].includes(f.kind) ? 'var(--crit)' : ['withinTarget', 'metAsked', 'groupLow', 'oursWithinTarget', 'lowest'].includes(f.kind) ? 'var(--ok)' : undefined);
  const first = sugg[0]?.price ?? null;
  // Stage D: the published references that bear on this style, and what a counter to each factory can rest on
  const countryOf = (pid: string | null) => parties.find((p) => p.id === pid)?.country || '';
  const matWords = [...mats.filter((m) => !['rejected', 'not_needed'].includes(m.status)).map((m) => `${m.item} ${m.composition || ''}`), ...lines.filter((l) => l.group === 'fabric' || l.group === 'trim').map((l) => l.item)];
  const rel = (pids: (string | null)[], curs: string[]) => relevant(market, { countries: pids.map(countryOf), currencies: [cur, ...curs], materials: matWords });
  const refs = rel(fq.map((x) => x.party_id), fq.map((x) => x.currency));
  const live = fq.filter((x) => x.party_id && cols.some((c) => c.id === x.id));
  const nego = live.map((x) => { const b = counterBasis(x, sheets, qLines, askedBy.get(x.party_id!), cms.find((m) => m.party_id === x.party_id)); const c = counters.get(x.party_id!) || null;
    return { sheet: x, basis: b, last: c, state: standing(c && c.currency === x.currency ? b.price : null, c), points: counterPoints(b, rel([x.party_id], [x.currency])), start: c && c.currency === x.currency ? c.counter : b.asked != null && (b.asked_currency || x.currency) === x.currency ? b.asked : x.currency === cur ? asked : null }; });
  const kindName = (k: string) => t(`mkt.kind.${k}`);
  const hidden = <><input type="hidden" name="tenant" value={slug} /><input type="hidden" name="style" value={id} /></>;

  return (
    <div className="max-w-7xl">
      {back}
      <div className="flex items-baseline gap-3 mt-2 flex-wrap"><h1>{t('review.title')}</h1><span className="muted">{s.code}{s.name ? ` ${s.name}` : ''}{s.customer ? ` · ${s.customer.name}` : ''}</span></div>
      <p className="muted small mt-1" style={{ maxWidth: '90ch' }}>{t('review.intro')}</p>
      {q.added && <div className="notice ok mt-3">{t('fq.added')}</div>}
      {q.saved && <div className="notice ok mt-3">{t('saved')}</div>}
      {q.prepared && <div className="notice ok mt-3">{t('quote.prepared')}</div>}
      {q.approved && <div className="notice ok mt-3">{t('quote.approvedNote')}</div>}
      {q.error && <div className="notice crit mt-3">{q.error}</div>}
      {!shown && <div className="notice warn mt-3 flex items-center gap-2 flex-wrap"><span>{t('review.noOurs')}</span><Link className="btn sm" href={`${base}/costing`}>{t('openOurs')}</Link></div>}
      {shown && !basis && <div className="notice warn mt-3 flex items-center gap-2 flex-wrap"><span>{t('review.oursDraft', { v: shown.version })}</span><Link className="btn sm" href={`${base}/costing`}>{t('openOurs')}</Link></div>}

      <div className="grid gap-3 mt-3">
        <div className="card small">
          <h2>{t('rfq.title')}</h2>
          <p className="muted mt-1">{t('rfq.note')}</p>
          {!factories.length && <p className="muted mt-3">{t('rfq.none')}</p>}
          {canEdit && factories.length > 0 && <form action={draftRfq} className="grid gap-2 mt-3" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))' }}>
            {hidden}
            <div style={{ gridColumn: '1 / -1' }}><div className="muted">{t('rfq.to')}</div>
              <div className="flex gap-3 flex-wrap mt-1">{factories.map((p) => <label key={p.id} className="flex items-center gap-2"><input type="checkbox" name="to" value={p.id} />{p.name}{askedBy.get(p.id) ? <span className="pill">{t('rfq.asked', { price: `${askedBy.get(p.id)!.currency} ${fmt(askedBy.get(p.id)!.target)}`, date: date(askedBy.get(p.id)!.created_at) })}</span> : null}{fq.some((x) => x.party_id === p.id) ? <span className="pill ok">{t('rfq.quoted')}</span> : null}</label>)}</div></div>
            <label className="f" style={{ gridColumn: '1 / -1' }}><span>{t('rfq.target', { cur })}</span><input className="input sm" name="target" inputMode="decimal" required defaultValue={asked != null ? String(asked) : ''} style={{ maxWidth: 200 }} /><span className="muted" style={{ fontWeight: 400 }}>{asked != null ? t('rfq.targetHint') : t('rfq.targetEmpty')}</span></label>
            <label className="f"><span>{t('f.quantity')}</span><input className="input sm" name="quantity" inputMode="numeric" defaultValue={qty != null ? String(qty) : ''} /></label>
            <label className="f"><span>{t('f.incoterm')}</span><input className="input sm" name="incoterm" maxLength={12} defaultValue={shown?.incoterm || ''} /></label>
            <label className="f"><span>{t('rfq.delivery')}</span><input className="input sm" type="date" name="delivery" defaultValue={s.target_delivery || ''} /></label>
            <label className="f"><span>{t('rfq.replyBy')}</span><input className="input sm" type="date" name="reply_by" /></label>
            <label className="f" style={{ gridColumn: '1 / -1' }}><span>{t('rfq.noteField')}</span><input className="input sm" name="note" maxLength={1000} /></label>
            <div style={{ gridColumn: '1 / -1' }}>{tp ? <label className="flex items-center gap-2"><input type="checkbox" name="pack" value="1" defaultChecked />{t('rfq.pack', { v: tp.version })}</label> : <span className="muted">{t('rfq.noPack')}</span>}</div>
            <div style={{ gridColumn: '1 / -1' }}><SubmitButton className="btn primary sm">{t('rfq.go')}</SubmitButton></div>
          </form>}
        </div>

        <div className="card small">
          <h2>{t('fq.title')}</h2>
          <p className="muted mt-1">{t('fq.note')}</p>
          {fq.map((x) => <div key={x.id} className="flex items-center gap-2 flex-wrap mt-2">
            <b>{x.party?.name || '?'}</b><span className="muted">v{x.version}{x.confirmed_by_name ? ` · ${x.confirmed_by_name}` : ''}</span>
            <span className="ml-auto flex gap-2">{x.record_id && <Link className="btn sm" href={`${base}/records/${x.record_id}`}>{t('fq.open')}</Link>}
              {canEdit && <form action={setAsideSheet}>{hidden}<input type="hidden" name="sheet" value={x.id} /><SubmitButton className="btn sm">{t('fq.setAside')}</SubmitButton></form>}</span></div>)}
          {canEdit && (files.length ? <form action={addFactoryQuote} className="grid gap-2 mt-3">
            {hidden}
            <label className="f"><span>{t('fq.file')}</span><select className="input sm" name="record" required>{files.map((r) => <option key={r.id} value={r.id}>{[r.parsed?.supplier, r.filename, `v${r.version}`].filter(Boolean).join(' · ')}</option>)}</select></label>
            <label className="f"><span>{t('fq.party')}</span><select className="input sm" name="party" required defaultValue={guess(files[0].parsed?.supplier)}><option value="">…</option>{parties.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
            <div><SubmitButton className="btn primary sm">{t('fq.add')}</SubmitButton></div>
          </form> : <p className="muted mt-3">{t('fq.noFiles')} <Link className="btn sm" href={`${base}#upload`}>{t('fq.addFile')}</Link></p>)}
        </div>

        <div className="card small">
          <h2>{t('review.matrix')}</h2>
          <p className="muted mt-1">{t('review.matrixNote', { cur })}</p>
          {!cols.length && <div className="notice mt-2">{t('review.none')}</div>}
          {(shown || cols.length > 0) && <div className="tw mt-2"><table className="t" style={{ minWidth: 260 + 190 * (cols.length + 1) }}><thead><tr><th></th>
            <th className="text-right">{shown ? t('review.oursCol', { v: shown.version }) : t('cmp.ours')}</th>
            {cols.map((c) => <th key={c.id} className="text-right">{c.party}<div className="muted" style={{ fontWeight: 400 }}>v{c.version}{c.currency !== cur ? ` · ${c.currency} ${fmt(c.price)}` : ''}</div></th>)}</tr></thead><tbody>
            {COMPARE_ROWS.map((k) => { const mine = cols.find((c) => c.rows)?.rows?.find((r) => r.key === k)?.ours ?? (k === 'price' ? ours?.price ?? null : null); return (
              <tr key={k} style={k === 'price' ? { fontWeight: 600 } : undefined}><td className="muted">{rowName(k)}</td><td className="text-right">{fmt(mine)}</td>
                {cols.map((c) => { const r = c.rows?.find((x) => x.key === k); return <td key={c.id} className="text-right" style={{ whiteSpace: 'nowrap' }}>{fmt(r?.theirs)}
                  {r?.diff != null && Math.abs(r.diff) > 0.005 && <span style={{ marginLeft: 6, color: r.diff > 0 ? 'var(--crit)' : 'var(--ok)', fontWeight: 400 }}>{r.diff > 0 ? '+' : ''}{fmt(r.diff)}{r.diff_pct != null ? ` (${r.diff_pct > 0 ? '+' : ''}${fmt(r.diff_pct, 0)}%)` : ''}</span>}</td>; })}</tr>); })}
            {cols.some((c) => c.asked != null) && <tr><td className="muted">{t('review.asked')}</td><td></td>{cols.map((c) => { const d = c.asked_ours != null && c.price_ours != null ? c.price_ours - c.asked_ours : null; return <td key={c.id} className="text-right" style={{ whiteSpace: 'nowrap' }}>{c.asked == null ? '—' : c.asked_ours != null ? fmt(c.asked_ours) : `${c.asked_currency} ${fmt(c.asked)}`}
              {d != null && <span style={{ marginLeft: 6, color: d > 0.004 ? 'var(--crit)' : 'var(--ok)' }}>{d > 0.004 ? t('review.overAsked', { diff: fmt(d) }) : t('review.metAsked')}</span>}</td>; })}</tr>}
            {cols.some((c) => cms.some((m) => m.party_id === c.party_id)) && <tr><td className="muted">{t('cm.row')}</td><td></td>{cols.map((c) => { const m = cms.find((x) => x.party_id === c.party_id); return <td key={c.id} className="text-right" style={{ whiteSpace: 'nowrap' }}>{m ? `${m.currency} ${fmt(m.cm)}` : '—'}</td>; })}</tr>}
            {target != null && <tr><td className="muted">{t('review.target')}</td><td className="text-right">{fmt(target)}</td>{cols.map((c) => <td key={c.id} className="text-right">{fmt(target)}</td>)}</tr>}
            <tr><td className="muted">{t('f.quantity')}</td><td className="text-right">{qty != null ? qty.toLocaleString('en-GB') : '—'}</td>{cols.map((c) => <td key={c.id} className="text-right">{c.quantity != null ? c.quantity.toLocaleString('en-GB') : '—'}</td>)}</tr>
            <tr><td className="muted">{t('review.moq')}</td><td></td>{cols.map((c) => <td key={c.id} className="text-right">{c.moq || '—'}</td>)}</tr>
            <tr><td className="muted">{t('review.leadTime')}</td><td></td>{cols.map((c) => <td key={c.id} className="text-right">{c.lead_time || '—'}</td>)}</tr>
            <tr><td className="muted">{t('review.validUntil')}</td><td></td>{cols.map((c) => <td key={c.id} className="text-right">{c.valid_until || '—'}</td>)}</tr>
            {cols.some((c) => c.buy) && <tr><td className="muted">{t('review.ifBuy', { m: rules.margin_pct })}</td><td></td>{cols.map((c) => <td key={c.id} className="text-right">{fmt(c.buy?.price)}</td>)}</tr>}
            {target != null && cols.some((c) => c.buy) && <tr><td className="muted">{t('review.ifBuyTarget')}</td><td></td>{cols.map((c) => <td key={c.id} className="text-right">{c.buy?.margin_at_target != null ? <span className={`pill ${c.buy.margin_at_target < rules.margin_pct ? 'crit' : 'ok'}`}>{fmt(c.buy.margin_at_target, 1)}%</span> : '—'}</td>)}</tr>}
          </tbody></table></div>}
        </div>
        <div className="card small">
          <h2>{t('review.obs')}</h2>
          <p className="muted mt-1">{t('review.obsNote')}</p>
          {!flags.length ? <p className="mt-2">{t('flag.none')}</p> : <ul className="mt-2" style={{ paddingLeft: 18, listStyle: 'disc' }}>{flags.map((f, i) => <li key={i} style={{ color: tone(f), marginTop: 4 }}>{flagText(f)}</li>)}</ul>}
        </div>

        <div className="card small">
          <h2>{t('counter.title')}</h2>
          <p className="muted mt-1">{t('counter.note')}</p>
          {!nego.length && <p className="muted mt-3">{t('counter.none')}</p>}
          {nego.map((n) => <div key={n.sheet.id} className="mt-3" style={{ borderTop: '1px solid var(--card-line)', paddingTop: 10 }}>
            <div className="flex items-center gap-2 flex-wrap"><b>{n.sheet.party?.name || '?'}</b><span className="muted">{t('counter.their', { price: n.basis.price != null ? `${n.sheet.currency} ${fmt(n.basis.price)}` : '—' })}</span>
              {n.state !== 'none' && <span className={`pill ${n.state === 'over' ? 'crit' : 'ok'}`}>{t(`counter.state.${n.state}`)}</span>}</div>
            {n.last && <div className="muted mt-1">{t('counter.last', { price: `${n.last.currency} ${fmt(n.last.counter)}`, limit: `${n.last.currency} ${fmt(n.last.walk_away)}`, date: date(n.last.created_at), who: n.last.created_by_name || '' })}</div>}
            {canEdit && <details className="mt-2"><summary className="btn sm" style={{ display: 'inline-block', cursor: 'pointer' }}>{t('counter.open', { name: n.sheet.party?.name || '' })}</summary>
              <form action={draftCounter} className="grid gap-2 mt-3" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))' }}>
                {hidden}<input type="hidden" name="sheet" value={n.sheet.id} />
                <label className="f"><span>{t('counter.price', { cur: n.sheet.currency })}</span><input className="input sm" name="counter" inputMode="decimal" required defaultValue={n.start != null ? String(n.start) : ''} /></label>
                <label className="f"><span>{t('counter.walk', { cur: n.sheet.currency })}</span><input className="input sm" name="walk_away" inputMode="decimal" required defaultValue={n.last && n.last.currency === n.sheet.currency ? String(n.last.walk_away) : ''} /><span className="muted" style={{ fontWeight: 400 }}>{t('counter.walkHint')}</span></label>
                <label className="f"><span>{t('rfq.replyBy')}</span><input className="input sm" type="date" name="reply_by" /></label>
                <div style={{ gridColumn: '1 / -1' }}><div className="muted">{t('counter.points')}</div>
                  {!n.points.length ? <p className="muted mt-1">{t('counter.noPoints')}</p> : n.points.map((p) => <label key={p.key} className="flex items-start gap-2 mt-1"><input type="checkbox" name="point" value={p.key} defaultChecked={!p.key.startsWith('market:')} style={{ marginTop: 3 }} /><span>{p.text}</span></label>)}</div>
                <label className="f" style={{ gridColumn: '1 / -1' }}><span>{t('rfq.noteField')}</span><input className="input sm" name="note" maxLength={1000} /></label>
                <div style={{ gridColumn: '1 / -1' }}><SubmitButton className="btn primary sm">{t('counter.go')}</SubmitButton></div>
              </form></details>}
          </div>)}
        </div>

        <div className="card small">
          <h2>{t('mkt.title')}</h2>
          <p className="muted mt-1">{t('mkt.note')}</p>
          {!refs.length ? <p className="muted mt-3">{t('mkt.none')}</p> : <div className="tw mt-2"><table className="t"><thead><tr><th>{t('mkt.colRef')}</th><th className="text-right">{t('mkt.colValue')}</th><th>{t('mkt.colMove')}</th><th>{t('mkt.colSource')}</th></tr></thead><tbody>
            {refs.map((r) => <tr key={r.series}><td>{r.name}<div className="muted">{kindName(r.kind)} · {r.region || t('mkt.world')}</div>{r.latest.note && <div className="muted">{r.latest.note}</div>}</td>
              <td className="text-right" style={{ whiteSpace: 'nowrap' }}>{figure(r.latest) || '—'}<div className="muted">{r.latest.as_of}</div></td>
              <td>{r.change_pct != null && r.prev ? <span style={{ color: r.change_pct > 0.9 ? 'var(--crit)' : r.change_pct < -0.9 ? 'var(--ok)' : undefined }}>{t('mkt.since', { pct: `${r.change_pct > 0 ? '+' : ''}${r.change_pct}`, date: r.prev.as_of })}</span> : '—'}</td>
              <td className="muted">{r.latest.source_url ? <a href={r.latest.source_url} target="_blank" rel="noreferrer">{r.latest.source}</a> : r.latest.source}</td></tr>)}
          </tbody></table></div>}
        </div>

        <div className="card small">
          <h2>{t('quote.title')}</h2>
          <p className="muted mt-1">{t('quote.note')}</p>
          {sugg.length > 0 && <table className="t mt-2"><thead><tr><th>{t('quote.suggest')}</th><th className="text-right">{cur}</th><th className="text-right">{t('quote.marginCol')}</th></tr></thead><tbody>
            {sugg.map((g) => <tr key={g.key}><td>{t(`sug.${g.key}`)}</td><td className="text-right"><b>{fmt(g.price)}</b></td><td className="text-right">{g.margin_pct != null ? <span className={`pill ${g.margin_pct < rules.margin_pct ? 'crit' : 'ok'}`}>{fmt(g.margin_pct, 1)}%</span> : '—'}</td></tr>)}
          </tbody></table>}

          {cq && cqT && <div className="mt-3 p-3" style={{ background: 'var(--accent-soft)', borderRadius: 10 }}>
            <div className="flex items-center gap-2 flex-wrap"><b>{t('quote.current', { v: cq.version })}</b><span className={`pill ${cq.status === 'approved' ? 'ok' : 'warn'}`}>{cq.status === 'approved' ? t('status.approved') : t('quote.waiting')}</span></div>
            <div style={{ fontSize: 22, fontWeight: 600 }}>{money(cqT.price)}{cq.incoterm ? ` ${cq.incoterm}` : ''}</div>
            <div className="muted">{[cq.quantity != null ? `${cq.quantity.toLocaleString('en-GB')} pcs` : null, cqT.lead_time, cqT.payment, cqT.valid_until ? `${t('review.validUntil')}: ${cqT.valid_until}` : null].filter(Boolean).join(' · ')}</div>
            {cq.note && <div className="mt-1">{cq.note}</div>}
            {cqT.margin_pct != null && <div className="mt-1" style={{ color: cqT.margin_pct < cq.rules.margin_pct ? 'var(--crit)' : undefined }}>{t('quote.marginLine', { m: fmt(cqT.margin_pct, 1), cost: money(cqT.cost) })}{cqT.margin_pct < cq.rules.margin_pct ? ` ${t('quote.belowMargin', { m: cq.rules.margin_pct })}` : ''}</div>}
            <div className="muted mt-1">{t('quote.preparedBy', { who: cq.created_by_name || '' })}{cq.approved_at ? ` · ${t('quote.approvedBy', { who: cq.approved_by_name || '', date: date(cq.approved_at) })}` : ''}</div>
            {canEdit && <div className="flex items-center gap-2 flex-wrap mt-2">
              {cq.status === 'confirmed' && (canApprove ? <form action={approveQuote}>{hidden}<input type="hidden" name="sheet" value={cq.id} /><SubmitButton className="btn primary sm">{t('quote.approve')}</SubmitButton></form> : <span className="muted">{t('quote.approveRole')}</span>)}
              {(cq.status === 'confirmed' || canApprove) && <form action={setAsideSheet}>{hidden}<input type="hidden" name="sheet" value={cq.id} /><SubmitButton className="btn sm">{t('fq.setAside')}</SubmitButton></form>}
            </div>}
            {canEdit && cq.status === 'approved' && <form action={draftQuote} className="mt-3">
              {hidden}<input type="hidden" name="sheet" value={cq.id} />
              <label className="flex items-center gap-2"><input type="checkbox" name="json" value="1" />{t('quote.json')}</label>
              <div className="mt-2"><SubmitButton className="btn primary sm">{t('quote.draft', { name: s.customer?.name || '' })}</SubmitButton></div>
              <p className="muted mt-2">{t('quote.draftNote')}</p>
            </form>}
          </div>}

          {canEdit && basis && s.customer && <form action={prepareQuote} className="grid gap-2 mt-3" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))' }}>
            {hidden}
            <label className="f"><span>{t('quote.price', { cur })}</span><input className="input sm" name="price" inputMode="decimal" required defaultValue={first != null ? String(first) : ''} /></label>
            <label className="f"><span>{t('f.quantity')}</span><input className="input sm" name="quantity" inputMode="numeric" defaultValue={qty != null ? String(qty) : ''} /></label>
            <label className="f"><span>{t('f.incoterm')}</span><input className="input sm" name="incoterm" maxLength={12} defaultValue={basis.incoterm || ''} /></label>
            <label className="f"><span>{t('review.validUntil')}</span><input className="input sm" type="date" name="valid_until" /></label>
            <label className="f"><span>{t('review.leadTime')}</span><input className="input sm" name="lead_time" maxLength={120} /></label>
            <label className="f"><span>{t('quote.payment')}</span><input className="input sm" name="payment" maxLength={160} /></label>
            <label className="f" style={{ gridColumn: '1 / -1' }}><span>{t('quote.noteField')}</span><input className="input sm" name="note" maxLength={1000} /></label>
            <div style={{ gridColumn: '1 / -1' }}><SubmitButton className="btn sm">{cq ? t('quote.prepareAgain') : t('quote.prepare')}</SubmitButton></div>
          </form>}
          {!basis && <p className="muted mt-3">{t('quote.noBasis')}</p>}
          {basis && !s.customer && <p className="muted mt-3">{t('quote.noCustomer')}</p>}
        </div>
      </div>
    </div>
  );
}
