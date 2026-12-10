// The pack for the people who make the style (lib/pack.ts): the newest confirmed tech pack with the customer's
// confirmed answers beside each section, whole for the factory or as an extract for one supplier. A person prints
// it or queues it as one gated draft in the recipient's language. Open and unchecked points are never in it.
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getTranslations } from 'next-intl/server';
import { requireTenant } from '@/lib/tenant';
import { supabaseServer } from '@/lib/supabase/server';
import { loadPack, packRoute } from '@/lib/pack-load';
import { capFor, mb } from '@/lib/connectors/mime';
import { packCount, type Clarification } from '@/lib/pack';
import { LANG_NAMES } from '@/lib/llm';
import { SubmitButton } from '@/components/submit-button';
import { PrintButton } from '@/app/app/[tenant]/esg/report/[id]/print-button';
import { draftPack } from '../pack-actions';

export const maxDuration = 60;
const CUSTOMER = ['brand', 'retailer', 'store', 'buying_office', 'trading'];

export default async function PackPage({ params, searchParams }: { params: Promise<{ tenant: string; id: string }>; searchParams: Promise<{ for?: string; part?: string; drafted?: string; error?: string }> }) {
  const { tenant: slug, id } = await params; const q = await searchParams;
  const { tenant, membership, user } = await requireTenant(slug);
  const [t, tp, tr, sb] = await Promise.all([getTranslations('styles.pack'), getTranslations('styles.tp'), getTranslations('styles'), supabaseServer()]);
  const own = q.part === 'own';
  const [L, { data: parties }] = await Promise.all([
    loadPack(sb, tenant.id, id, q.for || null, own),
    sb.from('parties').select('id, name, kind').eq('tenant_id', tenant.id).is('archived_at', null).order('name'),
  ]);
  if (!L.style) notFound();
  const route = L.party && L.pack && !L.isCustomer ? await packRoute(sb, tenant.id, user.id, L.party.id) : null;
  const s = L.style, p = L.pack, base = `/app/${slug}/styles/${id}`;
  const canEdit = membership.role !== 'viewer' && membership.id !== 'admin';
  const makers = (parties || []).filter((x) => !CUSTOMER.includes(x.kind));
  const day = (d: string | null) => (d ? new Date(d).toLocaleDateString('en-GB', { timeZone: tenant.tz, day: '2-digit', month: 'short' }) : '');
  const Clar = ({ list }: { list: Clarification[] }) => !list.length ? null : (
    <div className="mt-2 p-3 small" style={{ border: '1px solid var(--accent)', borderRadius: 10 }}>
      <b style={{ color: 'var(--accent)' }}>{t('confirmed')}</b>
      {list.map((c, i) => <div key={i} className="mt-2"><div className="muted">{c.detail}</div><div><b>{c.answer}</b>{c.decided_at ? <span className="muted"> · {day(c.decided_at)}</span> : null}</div></div>)}
    </div>);
  const head: [string, string | null][] = p ? [[tp('customer'), p.customer], [tp('season'), p.head.season], [tp('category'), p.head.category], [tp('gender'), p.head.gender], [tp('sizes'), p.head.sizes], [tp('fabric'), p.head.fabric]] : [];
  return (
    <div className="max-w-5xl">
      <Link href={base} className="btn sm no-print">← {s.code}{s.name ? ` ${s.name}` : ''}</Link>
      <div className="flex items-baseline gap-3 mt-2 flex-wrap"><h1>{own && p?.extract ? t('titleOwn') : t('title')}</h1>{L.version != null && <span className="pill ok">{t('version', { v: L.version })}</span>}
        {p && <span className="ml-auto no-print"><PrintButton label={t('print')} /></span>}</div>
      <p className="muted small mt-1 no-print">{t('intro')}</p>
      {q.drafted && <div className="notice mt-3 no-print flex items-center gap-2 flex-wrap"><span>{t('drafted', { ref: `Q-${q.drafted}` })}</span><Link className="btn sm" href={`/app/${slug}/queue`}>{t('openQueue')}</Link></div>}
      {q.error && <div className="notice crit mt-3 no-print">{q.error}</div>}
      {!L.recordId && <div className="notice mt-3">{t('noConfirmed')}</div>}
      {!!L.recordId && L.open > 0 && <div className="notice mt-3 no-print flex items-center gap-2 flex-wrap"><span>{L.unchecked ? t('openUnchecked', { n: L.open, m: L.unchecked }) : t('open', { n: L.open })}</span><Link className="btn sm" href={`${base}/records/${L.recordId}`}>{t('openRecord')}</Link></div>}

      {!!L.recordId && <div className="card mt-3 no-print" style={L.party ? undefined : { border: '2px solid var(--accent)', background: 'var(--accent-soft)' }}>
        <h2>{L.party ? t('forTitle') : t('stepPick')}</h2>
        {!L.party && <p className="small mt-1">{t('stepPickNote')}</p>}
        <form method="get" className="flex gap-2 flex-wrap items-end mt-2">
          <label className="small" style={{ flex: 1, minWidth: 220 }}>{t('recipient')}
            <select className="input mt-1" name="for" defaultValue={q.for || ''} required style={L.party ? undefined : { borderColor: 'var(--accent)', borderWidth: 2 }}><option value="">{t('pickLong')}</option>{makers.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select></label>
          <label className="small" style={{ minWidth: 220 }}>{t('part')}
            <select className="input mt-1" name="part" defaultValue={own ? 'own' : 'all'}><option value="all">{t('partAll')}</option><option value="own">{t('partOwn')}</option></select></label>
          <SubmitButton className={L.party ? 'btn' : 'btn primary'}>{L.party ? t('show') : t('continue')}</SubmitButton>
        </form>
        {L.party && own && !L.canExtract && <p className="small mt-2" style={{ color: 'var(--crit)' }}>{t('noLines', { party: L.party.name })} <Link className="btn sm" href={`/app/${slug}/materials`}>{t('openMaterials')}</Link></p>}
        {L.party && !own && L.canExtract && <p className="muted small mt-2">{t('hasLines', { party: L.party.name, n: L.supplies.length })}</p>}
        {L.party && L.isCustomer && <p className="small mt-2">{t('notCustomer')}</p>}
        {L.party && p && !L.isCustomer && canEdit && <form action={draftPack} className="mt-4">
          <input type="hidden" name="tenant" value={slug} /><input type="hidden" name="style" value={id} /><input type="hidden" name="for" value={L.party.id} /><input type="hidden" name="part" value={own ? 'own' : 'all'} />
          <b>{t('filesTitle')}</b>
          <p className="muted small mt-1">{t('filesNote')}{own ? ` ${t('filesNoteOwn')}` : ''}</p>
          <div className="grid gap-1 mt-2"><label className="flex items-center gap-2 small"><input type="checkbox" name="pdf" value="1" defaultChecked /><span><b>{t('pdfFile', { lang: LANG_NAMES[(L.party.lang || 'en').slice(0, 2)] || L.party.lang || 'English' })}</b></span></label>
            <label className="flex items-center gap-2 small"><input type="checkbox" name="json" value="1" /><span>{t('jsonFile')} <span className="muted">{t('jsonNote')}</span></span></label>
            {L.files.map((f) => <label key={f.id} className="flex items-center gap-2 small"><input type="checkbox" name="file" value={f.id} defaultChecked={f.ticked} /><span>{f.filename}</span><span className="pill">{tr(`kinds.${f.kind}`)}</span><span className="muted">{mb(f.bytes)}</span></label>)}</div>
          {route && <p className="small mt-3" style={route.box && route.to ? undefined : { color: 'var(--crit)' }}>{!route.box ? t('routeNoBox') : !route.to ? t('routeNoEmail', { party: L.party.name }) : `${t('route', { from: route.box.account || '', to: route.to })} ${t('cap', { cap: mb(capFor(route.box.kind)) })}`}{!route.box && <> <Link className="btn sm" href={`/app/${slug}/connections`}>{t('openConnections')}</Link></>}</p>}
          <div className="flex items-center gap-2 flex-wrap mt-3">
            <SubmitButton className="btn primary">{t('draft', { party: L.party.name })}</SubmitButton>
            <span className="muted small">{t('draftNote', { lang: LANG_NAMES[(L.party.lang || 'en').slice(0, 2)] || L.party.lang || 'English' })}</span></div></form>}
      </div>}

      {p && <div className="card mt-3 small">
        <div className="flex items-baseline gap-2 flex-wrap"><h2>{s.code}{s.name ? ` ${s.name}` : ''}</h2><span className="muted">{[p.head.label, p.head.date].filter(Boolean).join(' · ')}</span>{L.party && <span className="muted ml-auto">{t('for', { party: L.party.name })}</span>}</div>
        <p className="muted mt-1">{p.extract ? t('noteOwn') : t('noteAll', { n: packCount(p) })}</p>
        <dl className="grid gap-1 mt-3" style={{ gridTemplateColumns: 'auto 1fr', columnGap: 12 }}>{head.filter(([, v]) => v).map(([k, v]) => <div key={k} className="contents"><dt className="muted">{k}</dt><dd>{v}</dd></div>)}</dl>
        {p.head.description && <p className="mt-2">{p.head.description}</p>}
        <Clar list={p.clar.general} />
        {!!p.colourways.length && <div className="mt-4"><b>{tp('colourways')}</b><div className="flex gap-1 flex-wrap mt-1">{p.colourways.map((c, i) => <span key={i} className="pill">{c.name}{c.code ? ` ${c.code}` : ''}{c.standard ? ` · ${c.standard}` : ''}</span>)}</div></div>}
        {!!p.printColours.length && <div className="mt-4"><b>{tp('printColours')}</b><div className="flex gap-1 flex-wrap mt-1">{p.printColours.map((c, i) => <span key={i} className="pill">{c.name}{c.code && c.code !== c.name ? ` ${c.code}` : ''}{c.standard ? ` · ${c.standard}` : ''}</span>)}</div></div>}
        {(!!p.bom.length || !!p.clar.materials.length) && <div className="mt-4"><b>{tp('bom')}</b>
          {!!p.bom.length && <div className="tw"><table className="t mt-1" style={{ minWidth: 640 }}><thead><tr><th>{tp('bomKind')}</th><th>{tp('bomItem')}</th><th>{tp('bomSpec')}</th><th>{tp('bomColour')}</th>{!p.extract && <th>{tp('bomSupplier')}</th>}<th>{tp('bomQty')}</th></tr></thead><tbody>
            {p.bom.map((b, i) => <tr key={i}><td className="muted" style={{ whiteSpace: 'nowrap' }}>{tp(`kind.${b.kind}`)}</td><td style={{ minWidth: 140 }}><b>{b.item}</b>{b.placement ? <div className="muted">{b.placement}</div> : null}</td><td style={{ minWidth: 220 }}>{[b.description, b.composition, b.construction, b.weight].filter(Boolean).join(' · ')}</td><td>{b.colour}</td>{!p.extract && <td style={{ whiteSpace: 'nowrap' }}>{b.supplier}</td>}<td className="text-right">{b.qty}</td></tr>)}
          </tbody></table></div>}
          <Clar list={p.clar.materials} /></div>}
        {(!!p.poms.length || !!p.clar.measurements.length) && <div className="mt-4"><b>{tp('poms')}</b>
          {!!p.poms.length && <div className="tw"><table className="t mt-1" style={{ minWidth: 640 }}><thead><tr><th>{tp('pomCode')}</th><th>{tp('pomName')}</th><th className="text-right">{tp('pomBase')}</th><th className="text-right">{tp('pomTol')}</th><th>{tp('pomSizes')}</th></tr></thead><tbody>
            {p.poms.map((m, i) => <tr key={i}><td className="mono muted" style={{ whiteSpace: 'nowrap' }}>{m.code}</td><td style={{ minWidth: 180 }}>{m.name}</td><td className="text-right" style={{ whiteSpace: 'nowrap' }}>{m.base_value != null ? `${m.base_value}${m.unit ? ` ${m.unit}` : ''}` : ''}{m.base_size ? <span className="muted"> ({m.base_size})</span> : null}</td><td className="text-right" style={{ whiteSpace: 'nowrap' }}>{m.tol_minus != null || m.tol_plus != null ? `−${m.tol_minus ?? '?'} / +${m.tol_plus ?? '?'}` : ''}</td><td className="muted">{m.by_size}</td></tr>)}
          </tbody></table></div>}
          <Clar list={p.clar.measurements} /></div>}
        {(!!p.construction.length || !!p.clar.construction.length) && <div className="mt-4"><b>{tp('construction')}</b>
          <ol className="mt-1 grid gap-1" style={{ paddingLeft: 18 }}>{p.construction.map((l, i) => <li key={i}>{l}</li>)}</ol>
          <Clar list={p.clar.construction} /></div>}
        {(p.labelling || p.packaging || p.testing || p.notes) && <dl className="grid gap-1 mt-4" style={{ gridTemplateColumns: 'auto 1fr', columnGap: 12 }}>
          {p.labelling && <><dt className="muted">{tp('labelling')}</dt><dd>{p.labelling}</dd></>}{p.packaging && <><dt className="muted">{tp('packaging')}</dt><dd>{p.packaging}</dd></>}{p.testing && <><dt className="muted">{tp('testing')}</dt><dd>{p.testing}</dd></>}{p.notes && <><dt className="muted">{tp('notes')}</dt><dd>{p.notes}</dd></>}
        </dl>}
      </div>}
    </div>
  );
}
