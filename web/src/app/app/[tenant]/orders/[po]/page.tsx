import { CountrySelect } from '@/components/country-select';
import { countryName } from '@/lib/countries';
import { SubmitButton } from '@/components/submit-button';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getTranslations } from 'next-intl/server';
import { requireTenant, viewerOf } from '@/lib/tenant';
import { getOrder, exceptionsOf, ordersByPo } from '@/lib/orders';
import { supabaseServer } from '@/lib/supabase/server';
import { MILESTONES, isoOf } from '@/lib/core/path';
import { OrderFile } from '@/components/order-file';
import { MsCell, HealthPill } from '@/components/milestones';
import { setMilestone, setDestination, confirmPath } from '../actions';
import type { PathMeta } from '@/lib/core/provisional-path';
import { ComplianceCard } from '@/components/compliance-card';
import { OrderBrief } from '@/components/order-brief';
import { DevHistory } from '@/components/dev-history';
import { FactoryCard } from '@/components/factory-card';
import type { FactoryProposal } from '@/lib/path-draft';
import { SplitTable } from '@/components/split-table';
import { splitOf } from '@/lib/split';
import { OrderDocs } from '@/components/order-docs';
import { OrderFiles } from '@/components/order-files';
import { OrderSamples } from '@/components/order-samples';

export default async function OrderDetail({ params, searchParams }: { params: Promise<{ tenant: string; po: string }>; searchParams: Promise<{ saved?: string; error?: string }> }) {
  const { tenant: slug, po } = await params; const { saved, error } = await searchParams;
  const ctx = await requireTenant(slug), { tenant, membership } = ctx, viewer = viewerOf(ctx);
  const t = await getTranslations('orders');
  const dm = (iso: string) => new Date(`${iso.slice(0, 10)}T12:00:00Z`).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'UTC' });
  const own = (k: string) => (['mill', 'customer', 'factory', 'qc', 'forwarder'].includes(k) ? t(`msOwner.${k}`) : k);
  const ref = decodeURIComponent(po);
  const o = await getOrder(tenant.id, ref);
  if (!o) {
    // a PO number two customers share: let the person pick the order
    const same = /^[0-9a-f-]{36}$/i.test(ref) ? [] : await ordersByPo(await supabaseServer(), tenant.id, ref);
    if (same.length < 2) notFound();
    return (
      <div className="max-w-3xl">
        <Link href={`/app/${slug}/orders`} className="btn sm">← {t('title')}</Link>
        <h1 className="mono mt-2">{ref}</h1>
        <p className="muted mt-1">{t('poShared', { po: ref, n: same.length })}</p>
        <div className="grid gap-2 mt-4">{same.map((x) => (
          <Link key={x.id} href={`/app/${slug}/orders/${x.id}`} className="card block no-underline" style={{ color: 'inherit', padding: 12 }}>
            <b>{x.customer?.name || t('noCustomer')}</b>{x.factory?.name && <span className="muted"> · {x.factory.name}</span>}
          </Link>))}</div>
      </div>
    );
  }
  const ex = exceptionsOf([o])[0];
  const canEdit = membership.role !== 'viewer';
  const path = (o.meta as { path?: PathMeta } | null)?.path || null;
  const provisional = path?.status === 'provisional';
  const split = splitOf(o.meta);
  const canConfirm = ['owner', 'manager', 'merchandiser'].includes(membership.role) && membership.id !== 'admin';
  return (
    <div className="max-w-[1760px]">
      <Link href={`/app/${slug}/orders`} className="btn sm">← {t('title')}</Link>
      <div className="flex items-baseline gap-3 mt-2 flex-wrap"><h1 className="mono">{o.po}</h1><HealthPill h={o.health} /><span className="muted">{o.style} · {o.description}</span></div>
      {saved && <div className="notice mt-3">{t('saved')}</div>}{error && <div className="notice crit mt-3">{error}</div>}
      <div className="split mt-4" style={{ '--side': '340px' } as React.CSSProperties}>
        <div className="grid gap-4">
          <div className="card tw" style={{ padding: 0 }}>
            <div className="p-4 pb-2"><h2>{t('criticalPath')}</h2><p className="muted small">{t('pathNote')}</p>
              {provisional && path && <div className="notice warn mt-3 small">
                <div className="flex items-center gap-2 flex-wrap"><span className="pill warn">{t('pathProvisional')}</span><span>{t('pathDraftedBy', { agent: path.by })}</span></div>
                {path.notes.some((n) => n.kind !== 'stated') && <ul className="mt-2 grid gap-1" style={{ paddingLeft: 18 }}>{path.notes.filter((n) => n.kind !== 'stated').map((n, i) => <li key={i} style={{ color: n.kind === 'risk' ? 'var(--crit)' : undefined }}>{n.text}</li>)}</ul>}
                {path.stated.length > 0 && <p className="mt-2 muted">{t('pathStated', { list: path.stated.map((k) => t(`ms.${k}`)).join(', ') })}</p>}
                {!o.factory && <p className="mt-2">{t('pathNoFactory')}</p>}
                <p className="mt-2">{t('pathReview')}</p>
                {canConfirm && <form action={confirmPath} className="mt-2"><input type="hidden" name="tenant" value={slug} /><input type="hidden" name="order_id" value={o.id} /><SubmitButton className="btn primary sm">{t('pathConfirm')}</SubmitButton></form>}
              </div>}
              {path?.status === 'confirmed' && <p className="small muted mt-2">{t('pathConfirmed', { agent: path.by, who: path.confirmed_by || '' })}</p>}
            </div>
            <table className="t stack"><thead><tr><th>{t('milestone')}</th><th>{t('owner')}</th><th>{t('plan')}</th><th>{t('forecast')}</th><th>{t('status')}</th><th>{t('reported')}</th>{canEdit && <th>{t('update')}</th>}</tr></thead><tbody>
              {MILESTONES.filter((k) => o.health.p[k]).map((k) => { const m = o.health.p[k]; const row = o.milestones.find((r) => r.key === k)!; return (
                <tr key={k} id={`ms-${k}`}><td><b>{t(`ms.${k}`)}</b> <span className="muted md:hidden">· {own(m.owner)}</span></td><td className="muted hidden md:table-cell">{own(m.owner)}</td><td className="nowrap" data-l={t('plan')}>{dm(isoOf(m.plan))}</td><td className="nowrap" data-l={t('forecast')}><MsCell m={m} />{m.slip > 0 && m.status !== 'done' && <span className="small" style={{ color: 'var(--warn)' }}> +{m.slip}d</span>}</td><td data-l={t('status')}><span className={`pill ${m.status === 'done' ? 'ok' : m.status === 'late' ? 'crit' : m.status === 'risk' ? 'warn' : ''}`}>{t(`msStatus.${m.status}`)}</span></td>
                  <td className="small muted" style={{ minWidth: 180 }}>{row.actual_date ? `${t('actual')} ${dm(row.actual_date)}` : row.expected_date ? `${t('expected')} ${dm(row.expected_date)}` : ''}{row.note ? ` · ${row.note}` : ''}</td>
                  {canEdit && <td className="pt-2 md:pt-0"><form action={setMilestone} className="flex gap-1 items-center flex-wrap min-[1600px]:flex-nowrap"><input type="hidden" name="tenant" value={slug} /><input type="hidden" name="order_id" value={o.id} /><input type="hidden" name="key" value={k} />
                    <select name="field" className="input" style={{ width: 'auto', padding: '3px 6px' }} defaultValue={row.actual_date ? 'actual' : 'expected'}>{provisional && <option value="plan">{t('plan')}</option>}<option value="expected">{t('expected')}</option><option value="actual">{t('actual')}</option></select>
                    <input type="date" name="date" className="input" style={{ width: 'auto', padding: '3px 6px' }} defaultValue={row.actual_date || row.expected_date || ''} /><SubmitButton className="btn sm">{t('save')}</SubmitButton></form></td>}
                </tr>); })}
            </tbody></table>
          </div>
          {ex && <div className="card" style={{ borderColor: 'var(--crit-line)' }}><h2>{t('exception')}</h2><div className="mt-2"><span className={`pill ${ex.sev}`}>{ex.sev === 'crit' ? t('sevCrit') : t('sevWarn')}</span> <b>{ex.title}</b></div>
            <div className="mt-2 small">{ex.chain.map((c, i) => <span key={i}>{i ? <span className="muted"> → </span> : ''}<span style={{ color: c.cls === 'risk' ? 'var(--crit)' : c.cls === 'cost' ? 'var(--warn)' : 'inherit', fontWeight: c.cls === 'root' ? 600 : 400 }}>{c.t}</span></span>)}</div>
            <div className="mt-3 grid gap-2">{ex.opts.map((op, j) => <div key={j} className="small" style={{ padding: '8px 10px', border: '1px solid var(--line2)', borderRadius: 6 }}><b>{op[0]}</b>{j === 0 && <span className="pill agent ml-2">{t('recommended')}</span>}<div className="muted">{op[1]}</div></div>)}</div></div>}
          <OrderSamples slug={slug} tenantId={tenant.id} orderId={o.id} factoryId={o.factory?.id || null} canWrite={['owner', 'manager', 'merchandiser', 'qc', 'compliance', 'logistics'].includes(membership.role) && membership.id !== 'admin'} />
        </div>
        <div className="grid gap-4 self-start">
          {!o.factory && <FactoryCard slug={slug} tenantId={tenant.id} orderId={o.id} proposal={(o.meta as { factory_proposal?: FactoryProposal } | null)?.factory_proposal || null} canPlace={canConfirm} />}
          <div className="card small"><h3>{t('order')}</h3><dl className="mt-2 grid gap-1" style={{ gridTemplateColumns: 'auto 1fr', columnGap: 12 }}>
            <dt className="muted">{t('customer')}</dt><dd>{o.customer?.name}</dd><dt className="muted">{t('factory')}</dt><dd>{o.factory?.name}</dd><dt className="muted">{t('msOwner.mill')}</dt><dd>{o.mill?.name || '–'}</dd><dt className="muted">{t('fibre')}</dt><dd>{o.fibre?.name || '–'}</dd>
            <dt className="muted">{t('qty')}</dt><dd>{o.qty?.toLocaleString('en-GB')}</dd><dt className="muted">FOB</dt><dd>{o.fob != null ? `${o.currency} ${o.fob.toFixed(2)}` : '–'} · {o.incoterm}</dd><dt className="muted">{t('route')}</dt><dd>{o.pol || o.pod ? `${o.pol || '–'} → ${o.pod || '–'}` : '–'}</dd><dt className="muted">{t('destination')}</dt><dd>{canEdit ? <form action={setDestination} className="flex gap-1"><input type="hidden" name="tenant" value={slug} /><input type="hidden" name="order_id" value={o.id} /><input type="hidden" name="po" value={o.po} /><div style={{ minWidth: 180 }}><CountrySelect name="destination" defaultValue={o.destination || ''} label={t('destination')} /></div><SubmitButton className="btn sm">{t('save')}</SubmitButton></form> : o.destination ? countryName(o.destination, 'en') : '—'}</dd><dt className="muted">{t('instore')}</dt><dd>{o.instore_date ? dm(o.instore_date) : '—'}</dd><dt className="muted">{t('composition')}</dt><dd>{o.composition}</dd>
          </dl></div>
          {(split || Object.keys(o.sizes || {}).length > 0 || (o.colours || []).length > 0) && <div className="card small"><h3>{t('sizes')}</h3>{split ? <SplitTable split={split} colour={t('splitColour')} total={t('splitTotal')} /> : <><div className="mt-2 flex gap-3 flex-wrap">{Object.entries(o.sizes || {}).map(([s, n]) => <span key={s}><b>{s}</b> {n}</span>)}</div><div className="mt-2">{o.colours.map((c) => <span key={c} className="pill mr-1">{c}</span>)}</div></>}</div>}
          <OrderBrief slug={slug} tenantId={tenant.id} orderId={o.id} tz={tenant.tz} />
          <OrderDocs slug={slug} tenantId={tenant.id} orderId={o.id} canWrite={['owner', 'manager', 'merchandiser', 'logistics'].includes(membership.role) && membership.id !== 'admin'} />
          <OrderFiles tenantId={tenant.id} orderId={o.id} tz={tenant.tz} />
          <DevHistory slug={slug} tenantId={tenant.id} order={{ id: o.id, po: o.po, style: o.style, style_id: o.style_id, meta: o.meta, dev_style: o.dev_style }} canEdit={canEdit} tz={tenant.tz} />
          <ComplianceCard slug={slug} tenantId={tenant.id} orderId={o.id} />
        </div>
      </div>
      <OrderFile slug={slug} viewer={viewer} tenantId={tenant.id} orderId={o.id} po={o.po} tz={tenant.tz} />
    </div>
  );
}
