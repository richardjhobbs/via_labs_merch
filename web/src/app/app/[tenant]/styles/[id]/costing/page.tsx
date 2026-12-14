// The company's own costing of a style (docs/costing.md): the lines, the build-up to a price at the company's
// margin, the margin at the customer's target, the same sheet at each volume break, and the factory's confirmed
// quote beside it. Owners, managers and merchandisers only. Every figure is lib/costing/calc.ts.
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getTranslations } from 'next-intl/server';
import { requireTenant } from '@/lib/tenant';
import { supabaseServer } from '@/lib/supabase/server';
import { getStyle } from '@/lib/styles';
import { styleRecords, costingVersions } from '@/lib/records';
import { GROUPS, buildUp, compare, lineAmount, scenarios, type Line } from '@/lib/costing/calc';
import { COSTING_ROLES, RULES_ROLES, listSheets, loadRules, sheetLines } from '@/lib/costing/load';
import { SubmitButton } from '@/components/submit-button';
import { saveCosting, startCosting } from '../costing-actions';

const fmt = (v: number | null | undefined, d = 2) => (v == null ? '—' : v.toLocaleString('en-GB', { minimumFractionDigits: d, maximumFractionDigits: d >= 2 ? 4 : d }));
const val = (v: number | null | undefined) => (v == null ? '' : String(v));

export default async function CostingPage({ params, searchParams }: { params: Promise<{ tenant: string; id: string }>; searchParams: Promise<{ v?: string; saved?: string; confirmed?: string; error?: string }> }) {
  const { tenant: slug, id } = await params; const q = await searchParams;
  const { tenant, membership } = await requireTenant(slug);
  const [t, tc, sb] = await Promise.all([getTranslations('costing'), getTranslations('styles.costing'), supabaseServer()]);
  const base = `/app/${slug}/styles/${id}`;
  const s = await getStyle(tenant.id, id, sb);
  if (!s) notFound();
  const back = <Link href={base} className="btn sm">← {s.code}{s.name ? ` ${s.name}` : ''}</Link>;
  if (!COSTING_ROLES.includes(membership.role)) return <div className="max-w-5xl">{back}<h1 className="mt-2">{t('title')}</h1><div className="notice mt-3">{t('noAccess')}</div></div>;
  const canEdit = membership.id !== 'admin';
  const [sheets, R, records] = await Promise.all([listSheets(sb, tenant.id, id), loadRules(sb, tenant.id, s.customer?.id), styleRecords(sb, tenant.id, id)]);
  const sheet = sheets.find((x) => String(x.version) === q.v) || sheets.find((x) => x.status === 'draft') || sheets[0] || null;
  const lines: Line[] = sheet ? await sheetLines(sb, tenant.id, sheet.id) : [];
  const quote = costingVersions(records)[0] || null;
  const cur = sheet?.currency || s.currency, draft = sheet?.status === 'draft' && canEdit;
  const b = sheet ? buildUp(lines, sheet.rules, { qty: sheet.quantity }) : null;
  const target = s.target_price != null && sheet ? buildUp(lines, sheet.rules, { qty: sheet.quantity, price: s.target_price }).at : null;
  const vols = sheet ? scenarios(lines, sheet.rules, { qty: sheet.quantity, price: s.target_price }) : [];
  const rows = sheet && b && quote?.parsed ? compare(b, { currency: quote.parsed.currency, price: quote.parsed.price, lines: quote.parsed.lines }, sheet.rules, cur) : null;
  const rulesLink = RULES_ROLES.includes(membership.role) ? <Link className="btn sm" href={`/app/${slug}/styles/costing-rules`}>{t('rules.link')}</Link> : null;
  const money = (v: number | null | undefined) => (v == null ? '—' : `${cur} ${fmt(v)}`);
  const pill = sheet ? (sheet.status === 'draft' ? 'warn' : sheet.status === 'superseded' ? '' : 'ok') : '';
  const blank: Line = { group: 'trim', item: '', consumption: null, unit: null, wastage_pct: null, unit_price: null, amount: null, source: 'manual' };
  const grid: Line[] = draft ? [...lines, blank, blank, blank] : lines;
  const pct: [string, number][] = sheet ? [['overhead_pct', sheet.rules.overhead_pct], ['finance_pct', sheet.rules.finance_pct], ['commission_pct', sheet.rules.commission_pct], ['allowance_pct', sheet.rules.allowance_pct], ['margin_pct', sheet.rules.margin_pct]] : [];

  return (
    <div className="max-w-6xl">
      {back}
      <div className="flex items-baseline gap-3 mt-2 flex-wrap"><h1>{t('title')}</h1>
        {sheet && <span className={`pill ${pill}`}>v{sheet.version} · {t(`status.${sheet.status}`)}</span>}
        <span className="ml-auto flex gap-2 flex-wrap">{rulesLink}</span></div>
      <p className="muted small mt-1" style={{ maxWidth: '80ch' }}>{t('intro')}</p>
      {q.saved && <div className="notice ok mt-3">{t('saved')}</div>}
      {q.confirmed && <div className="notice ok mt-3">{t('confirmedNote')}</div>}
      {q.error && <div className="notice crit mt-3">{q.error}</div>}
      {!R.set && <div className="notice warn mt-3 flex items-center gap-2 flex-wrap"><span>{t('noRules')}</span>{rulesLink}</div>}

      {!sheet && <div className="card mt-3">
        <h2>{t('start.title')}</h2>
        <p className="muted small mt-1">{t('start.note')}</p>
        {canEdit && <form action={startCosting} className="grid gap-2 mt-3" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))' }}>
          <input type="hidden" name="tenant" value={slug} /><input type="hidden" name="style" value={id} />
          <label className="f"><span>{t('f.quantity')}</span><input className="input sm" name="quantity" inputMode="numeric" /></label>
          <label className="f"><span>{t('f.incoterm')}</span><input className="input sm" name="incoterm" maxLength={12} placeholder="FOB" /></label>
          <label className="f"><span>{t('f.sam')}</span><input className="input sm" name="sam" inputMode="decimal" /><span className="muted" style={{ fontWeight: 400 }}>{R.rules.minute_cost ? t('f.samHint', { cost: `${s.currency} ${R.rules.minute_cost}` }) : t('f.samNoRule')}</span></label>
          <label className="f"><span>{t('f.garment', { cur: s.currency })}</span><input className="input sm" name="garment" inputMode="decimal" /><span className="muted" style={{ fontWeight: 400 }}>{t('f.garmentHint')}</span></label>
          <div style={{ gridColumn: '1 / -1' }}><SubmitButton className="btn primary">{t('start.go')}</SubmitButton></div>
        </form>}
      </div>}

      {sheet && b && <>
        <div className="card mt-3">
          <div className="flex gap-3 flex-wrap items-stretch small">
            <div className="p-3" style={{ background: 'var(--accent-soft)', borderRadius: 10, minWidth: 180 }}><div className="muted">{t('sum.price', { m: sheet.rules.margin_pct })}{sheet.incoterm ? ` ${sheet.incoterm}` : ''}</div><div style={{ fontSize: 22, fontWeight: 600 }}>{money(b.price)}</div></div>
            <div className="p-3" style={{ background: 'var(--paper)', borderRadius: 10, minWidth: 150 }}><div className="muted">{t('sum.cost')}</div><div style={{ fontSize: 18, fontWeight: 600 }}>{money(b.cost)}</div></div>
            {s.target_price != null && <div className="p-3" style={{ background: 'var(--paper)', borderRadius: 10, minWidth: 150 }}><div className="muted">{tc('target')}</div><div style={{ fontSize: 18, fontWeight: 600 }}>{s.currency} {fmt(s.target_price)}</div>
              {target && s.currency === cur && <div className={`pill ${target.margin_pct < sheet.rules.margin_pct ? 'crit' : 'ok'}`} style={{ marginTop: 4 }}>{t('sum.marginAtTarget', { m: fmt(target.margin_pct, 1) })}</div>}</div>}
            {sheet.quantity != null && <div className="p-3" style={{ background: 'var(--paper)', borderRadius: 10 }}><div className="muted">{t('f.quantity')}</div><div style={{ fontSize: 18, fontWeight: 600 }}>{sheet.quantity.toLocaleString('en-GB')}</div></div>}
          </div>
          {b.unpriced > 0 && <div className="notice warn mt-3">{t('unpriced', { n: b.unpriced })}</div>}
          {sheet.confirmed_at && <p className="muted small mt-3">{t('confirmedBy', { who: sheet.confirmed_by_name || '', date: new Date(sheet.confirmed_at).toLocaleDateString('en-GB', { timeZone: tenant.tz, day: '2-digit', month: 'short', year: 'numeric' }) })}</p>}
          {sheets.length > 1 && <div className="mt-3 small"><span className="muted">{t('versions')}:</span> {sheets.map((x) => <Link key={x.id} className={`pill mr-1 ${x.id === sheet.id ? 'agent' : ''}`} href={`${base}/costing?v=${x.version}`}>v{x.version} · {t(`status.${x.status}`)}</Link>)}</div>}
          {!draft && canEdit && !sheets.some((x) => x.status === 'draft') && <form action={startCosting} className="mt-3"><input type="hidden" name="tenant" value={slug} /><input type="hidden" name="style" value={id} /><input type="hidden" name="from" value={sheet.id} /><SubmitButton className="btn sm">{t('newVersion')}</SubmitButton></form>}
        </div>

        <form action={saveCosting} className="card mt-3">
          <input type="hidden" name="tenant" value={slug} /><input type="hidden" name="style" value={id} /><input type="hidden" name="sheet" value={sheet.id} />
          <h2>{t('sheet')}</h2>
          <fieldset disabled={!draft} style={{ border: 0, padding: 0, margin: 0, minWidth: 0 }}>
            <div className="grid gap-2 mt-3" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(130px, 1fr))' }}>
              <label className="f"><span>{t('f.label')}</span><input className="input sm" name="label" defaultValue={sheet.label || ''} maxLength={60} /></label>
              <label className="f"><span>{t('f.quantity')}</span><input className="input sm" name="quantity" inputMode="numeric" defaultValue={val(sheet.quantity)} /></label>
              <label className="f"><span>{t('f.incoterm')}</span><input className="input sm" name="incoterm" defaultValue={sheet.incoterm || ''} maxLength={12} /></label>
              <label className="f"><span>{t('f.sam')}</span><input className="input sm" name="sam" inputMode="decimal" defaultValue={val(sheet.sam)} /></label>
              {pct.map(([k, v]) => <label key={k} className="f"><span>{t(`f.${k}`)}</span><input className="input sm" name={k} inputMode="decimal" defaultValue={val(v)} /></label>)}
            </div>
            <div className="tw mt-2"><table className="t small" style={{ minWidth: 940 }}><thead><tr><th>{tc('group')}</th><th>{tc('item')}</th><th className="text-right">{tc('consumption')}</th><th>{t('col.unit')}</th><th className="text-right">{t('col.wastage')}</th><th className="text-right">{tc('unitPrice')}</th><th className="text-right">{t('col.stated')}</th><th className="text-right">{tc('amount')} ({cur})</th>{draft && <th>{t('col.remove')}</th>}</tr></thead><tbody>
              {grid.map((l, i) => { const a = lineAmount(l); return (
                <tr key={i} style={l.item && a == null ? { background: 'var(--warn-bg)' } : undefined}>
                  <td><select className="input sm" name="g" defaultValue={l.group} style={{ minWidth: 110 }}>{GROUPS.map((g) => <option key={g} value={g}>{t(`group.${g}`)}</option>)}</select>
                    <input type="hidden" name="src" value={l.source} /><input type="hidden" name="mat" value={l.material_id || ''} /><input type="hidden" name="note" value={l.note || ''} /></td>
                  <td style={{ minWidth: 200 }}><input className="input sm" name="item" defaultValue={l.item} maxLength={200} placeholder={l.item ? undefined : t('col.addLine')} />{l.note ? <div className="muted mt-1">{l.note}</div> : null}</td>
                  <td><input className="input sm text-right" name="cons" inputMode="decimal" defaultValue={val(l.consumption)} style={{ width: 80 }} /></td>
                  <td><input className="input sm" name="unit" defaultValue={l.unit || ''} maxLength={12} style={{ width: 60 }} /></td>
                  <td><input className="input sm text-right" name="waste" inputMode="decimal" defaultValue={val(l.wastage_pct)} style={{ width: 64 }} /></td>
                  <td><input className="input sm text-right" name="price" inputMode="decimal" defaultValue={val(l.unit_price)} style={{ width: 90 }} /></td>
                  <td><input className="input sm text-right" name="amount" inputMode="decimal" defaultValue={val(l.amount)} style={{ width: 90 }} /></td>
                  <td className="text-right" style={{ whiteSpace: 'nowrap' }}><b>{l.item ? fmt(a, 2) : ''}</b></td>
                  {draft && <td>{l.item ? <input type="checkbox" name="del" value={i} aria-label={t('col.remove')} /> : null}</td>}
                </tr>); })}
            </tbody></table></div>
            <p className="muted small mt-2">{t('lineNote')}</p>
            <label className="f mt-3"><span>{t('f.note')}</span><input className="input sm" name="note" defaultValue={sheet.note || ''} maxLength={1000} /></label>
          </fieldset>
          {draft && <div className="flex items-center gap-2 flex-wrap mt-2">
            <SubmitButton className="btn primary" name="intent" value="save">{t('save')}</SubmitButton>
            <SubmitButton className="btn" name="intent" value="confirm">{t('confirm')}</SubmitButton>
            <span className="muted small">{t('confirmNote')}</span></div>}
        </form>

        <div className="deck mt-3">
          <div className="card small">
            <h2>{t('build.title')}</h2>
            <table className="t mt-2"><tbody>
              {GROUPS.filter((g) => b.groups[g] > 0).map((g) => <tr key={g}><td className="muted">{t(`group.${g}`)}</td><td className="text-right">{fmt(b.groups[g])}</td></tr>)}
              <tr><td><b>{t('build.direct')}</b></td><td className="text-right"><b>{fmt(b.direct)}</b></td></tr>
              {b.uplift > 0 && <tr><td className="muted">{t('build.uplift', { p: b.uplift_pct })}</td><td className="text-right">{fmt(b.uplift)}</td></tr>}
              {b.overhead > 0 && <tr><td className="muted">{t('build.overhead', { p: sheet.rules.overhead_pct })}</td><td className="text-right">{fmt(b.overhead)}</td></tr>}
              {b.finance > 0 && <tr><td className="muted">{t('build.finance', { p: sheet.rules.finance_pct })}</td><td className="text-right">{fmt(b.finance)}</td></tr>}
              <tr><td><b>{t('sum.cost')}</b></td><td className="text-right"><b>{fmt(b.cost)}</b></td></tr>
              {b.at && <>
                {b.at.commission > 0 && <tr><td className="muted">{t('build.commission', { p: sheet.rules.commission_pct })}</td><td className="text-right">{fmt(b.at.commission)}</td></tr>}
                {b.at.allowance > 0 && <tr><td className="muted">{t('build.allowance', { p: sheet.rules.allowance_pct })}</td><td className="text-right">−{fmt(b.at.allowance)}</td></tr>}
                <tr><td className="muted">{t('build.profit', { p: fmt(b.at.margin_pct, 1) })}</td><td className="text-right">{fmt(b.at.profit)}</td></tr>
                <tr><td><b>{t('build.price')}</b></td><td className="text-right"><b>{money(b.at.price)}</b></td></tr></>}
              {!b.price && b.cost > 0 && <tr><td colSpan={2} style={{ color: 'var(--crit)' }}>{t('build.noPrice')}</td></tr>}
            </tbody></table>
          </div>

          {vols.length > 0 && <div className="card small">
            <h2>{t('vol.title')}</h2>
            <p className="muted mt-1">{t('vol.note')}</p>
            <table className="t mt-2"><thead><tr><th className="text-right">{t('f.quantity')}</th><th className="text-right">{t('vol.uplift')}</th><th className="text-right">{t('sum.cost')}</th><th className="text-right">{t('vol.price', { m: sheet.rules.margin_pct })}</th>{s.target_price != null && <th className="text-right">{t('vol.atTarget')}</th>}</tr></thead><tbody>
              {vols.map((v) => <tr key={v.qty} style={v.qty === sheet.quantity ? { fontWeight: 600 } : undefined}><td className="text-right">{v.qty.toLocaleString('en-GB')}</td><td className="text-right">{v.uplift_pct ? `${v.uplift_pct}%` : '—'}</td><td className="text-right">{fmt(v.cost)}</td><td className="text-right">{fmt(v.price)}</td>{s.target_price != null && <td className="text-right">{v.margin_at_price != null ? `${fmt(v.margin_at_price, 1)}%` : '—'}</td>}</tr>)}
            </tbody></table>
          </div>}

          {quote?.parsed && <div className="card small">
            <div className="flex items-center gap-2 flex-wrap"><h2>{t('cmp.title')}</h2><span className="muted">{[quote.parsed.supplier, `v${quote.version}`].filter(Boolean).join(' · ')}</span><Link className="btn sm ml-auto" href={`${base}/records/${quote.id}`}>{tc('open')}</Link></div>
            {!rows && <div className="notice warn mt-2">{t('cmp.noRate', { cur: quote.parsed.currency || '' })}</div>}
            {rows && <table className="t mt-2"><thead><tr><th></th><th className="text-right">{t('cmp.ours')}</th><th className="text-right">{t('cmp.theirs')}</th><th className="text-right">{t('cmp.diff')}</th></tr></thead><tbody>
              {rows.map((r) => <tr key={r.key} style={r.key === 'price' ? { fontWeight: 600 } : undefined}><td className="muted">{r.key === 'price' ? t('build.price') : r.key === 'overhead' ? t('cmp.overhead') : r.key === 'profit' ? t('cmp.profit') : t(`group.${r.key}`)}</td><td className="text-right">{fmt(r.ours)}</td><td className="text-right">{fmt(r.theirs)}</td>
                <td className="text-right" style={{ whiteSpace: 'nowrap', color: r.diff != null && r.diff > 0.005 ? 'var(--crit)' : r.diff != null && r.diff < -0.005 ? 'var(--ok)' : undefined }}>{r.diff == null ? '—' : `${r.diff > 0 ? '+' : ''}${fmt(r.diff)}${r.diff_pct != null ? ` (${r.diff_pct > 0 ? '+' : ''}${fmt(r.diff_pct, 0)}%)` : ''}`}</td></tr>)}
            </tbody></table>}
            <p className="muted mt-2">{t('cmp.note')}</p>
          </div>}
        </div>
      </>}
    </div>
  );
}
