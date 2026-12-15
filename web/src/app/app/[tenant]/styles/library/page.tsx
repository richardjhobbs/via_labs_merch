// The materials library (docs/costing.md, Stage C): every material the company has priced, with its newest price
// and how many prices are on file. The company library, and a library per brand for the people who handle that
// brand. Owners, managers and merchandisers.
import Link from 'next/link';
import { getTranslations } from 'next-intl/server';
import { requireTenant, scopeOf } from '@/lib/tenant';
import { supabaseServer } from '@/lib/supabase/server';
import { COSTING_ROLES } from '@/lib/costing/load';
import { LIB_GROUPS } from '@/lib/costing/library';
import { SubmitButton } from '@/components/submit-button';
import { addEntry } from './actions';

const CUSTOMER = ['brand', 'retailer', 'store', 'buying_office', 'trading'];
const fmt = (v: number | null | undefined) => (v == null ? '' : Number(v).toLocaleString('en-GB', { minimumFractionDigits: 2, maximumFractionDigits: 4 }));
type Row = { id: string; customer_id: string | null; linked_id: string | null; grp: string; item: string; unit: string | null; currency: string | null; price: number | null; price_at: string | null; price_party: string | null; points: number; archived_at: string | null; quality: string; customer: { name: string } | null };

export default async function LibraryPage({ params, searchParams }: { params: Promise<{ tenant: string }>; searchParams: Promise<{ q?: string; lib?: string; archived?: string; saved?: string; error?: string }> }) {
  const { tenant: slug } = await params; const q = await searchParams;
  const { tenant, membership } = await requireTenant(slug);
  const [t, sb] = await Promise.all([getTranslations('costing'), supabaseServer()]);
  const base = `/app/${slug}/styles/library`;
  const back = <Link href={`/app/${slug}/styles`} className="btn sm">← {t('rules.back')}</Link>;
  if (!COSTING_ROLES.includes(membership.role)) return <div className="max-w-5xl">{back}<h1 className="mt-2">{t('lib.title')}</h1><div className="notice mt-3">{t('noAccess')}</div></div>;
  const scope = scopeOf(membership), canEdit = membership.id !== 'admin';
  const [{ data }, { data: ps }] = await Promise.all([
    sb.from('cost_library').select('id, customer_id, linked_id, grp, item, unit, currency, price, price_at, price_party, points, archived_at, quality, customer:parties!cost_library_customer_id_fkey(name)').eq('tenant_id', tenant.id).order('grp').order('item').limit(1500),
    sb.from('parties').select('id, name, kind').eq('tenant_id', tenant.id).is('archived_at', null).order('name'),
  ]);
  const parties = (ps || []) as { id: string; name: string; kind: string }[];
  const customers = parties.filter((p) => CUSTOMER.includes(p.kind) && (!scope || scope.includes(p.id)));
  const all = (data || []) as unknown as Row[], text = (q.q || '').trim().toLowerCase(), lib = q.lib || '';
  const rows = all.filter((r) => (q.archived ? r.archived_at : !r.archived_at) && (!text || r.item.toLowerCase().includes(text) || (r.price_party || '').toLowerCase().includes(text)) && (!lib || (lib === 'company' ? !r.customer_id : r.customer_id === lib)));
  const nArch = all.filter((r) => r.archived_at).length;
  const day = (v: string | null) => (v ? new Date(v).toLocaleDateString('en-GB', { timeZone: tenant.tz, day: '2-digit', month: 'short', year: 'numeric' }) : '');

  return (
    <div className="max-w-7xl">
      {back}
      <h1 className="mt-2">{t('lib.title')}</h1>
      <p className="muted small mt-1" style={{ maxWidth: '90ch' }}>{t('lib.intro')}</p>
      {q.saved && <div className="notice ok mt-3">{t('saved')}</div>}
      {q.error && <div className="notice crit mt-3">{q.error}</div>}
      <form method="get" className="flex gap-2 items-end flex-wrap mt-3">
        <label className="f"><span>{t('lib.search')}</span><input className="input sm" name="q" defaultValue={q.q || ''} /></label>
        <label className="f"><span>{t('lib.fLib')}</span><select className="input sm" name="lib" defaultValue={lib}><option value="">{t('lib.all')}</option><option value="company">{t('lib.company')}</option>{customers.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
        <SubmitButton className="btn sm">{t('lib.show')}</SubmitButton>
        {nArch > 0 && <Link className="btn sm" href={q.archived ? base : `${base}?archived=1`}>{q.archived ? t('lib.live') : t('lib.archivedN', { n: nArch })}</Link>}
      </form>

      <div className="card mt-3 small">
        {!rows.length ? <p className="muted">{t('lib.none')}</p> : <div className="tw"><table className="t" style={{ minWidth: 860 }}><thead><tr><th>{t('lib.colItem')}</th><th>{t('lib.fGroup')}</th><th>{t('lib.fLib')}</th><th>{t('q.colQuality')}</th><th className="text-right">{t('lib.colPrice')}</th><th>{t('lib.colFrom')}</th><th>{t('lib.colDate')}</th><th className="text-right">{t('lib.colPoints')}</th><th></th></tr></thead><tbody>
          {rows.map((r) => <tr key={r.id}><td><b>{r.item}</b></td><td className="muted">{t(`group.${r.grp}`)}</td>
            <td>{r.customer_id ? <span className="pill agent">{r.customer?.name || ''}</span> : <span className="muted">{t('lib.company')}</span>}{r.linked_id ? <span className="pill ml-1">{t('lib.linked')}</span> : null}</td>
            <td><span className={`pill ${r.quality === 'approved' ? 'ok' : r.quality === 'rejected' ? 'crit' : 'warn'}`}>{t(`q.quality.${r.quality}`)}</span></td>
            <td className="text-right" style={{ whiteSpace: 'nowrap' }}>{r.price != null ? <b>{r.currency} {fmt(r.price)}{r.unit ? ` / ${r.unit}` : ''}</b> : <span className="muted">{t('lib.noPrice')}</span>}</td>
            <td>{r.price_party || ''}</td><td className="muted">{day(r.price_at)}</td><td className="text-right">{r.points}</td>
            <td className="text-right"><Link className="btn sm" href={`${base}/${r.id}`}>{t('lib.open')}</Link></td></tr>)}
        </tbody></table></div>}
        <p className="muted mt-2">{t('lib.usedNote')}</p>
      </div>

      {canEdit && <form action={addEntry} className="card mt-3 small">
        <input type="hidden" name="tenant" value={slug} />
        <h2>{t('lib.add')}</h2>
        <p className="muted mt-1">{t('lib.addNote')}</p>
        <div className="grid gap-2 mt-3" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))' }}>
          <label className="f"><span>{t('lib.colItem')}</span><input className="input sm" name="item" required maxLength={200} /></label>
          <label className="f"><span>{t('lib.fGroup')}</span><select className="input sm" name="grp" defaultValue="fabric">{LIB_GROUPS.map((g) => <option key={g} value={g}>{t(`group.${g}`)}</option>)}</select></label>
          <label className="f"><span>{t('lib.fLib')}</span><select className="input sm" name="customer" defaultValue=""><option value="">{t('lib.company')}</option>{customers.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
          <label className="f"><span>{t('col.unit')}</span><input className="input sm" name="unit" maxLength={12} placeholder="m" /></label>
          <label className="f"><span>{t('lib.fPrice')}</span><input className="input sm" name="price" inputMode="decimal" /></label>
          <label className="f"><span>{t('lib.fCurrency')}</span><input className="input sm" name="currency" maxLength={3} defaultValue={tenant.currency || 'USD'} /></label>
          <label className="f"><span>{t('lib.fFrom')}</span><select className="input sm" name="from" defaultValue=""><option value="">…</option>{parties.filter((p) => !CUSTOMER.includes(p.kind) || p.kind === 'trading').map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
          <label className="f"><span>{t('lib.fFromName')}</span><input className="input sm" name="from_name" maxLength={120} /></label>
          <label className="f" style={{ gridColumn: '1 / -1' }}><span>{t('lib.fDesc')}</span><input className="input sm" name="description" maxLength={400} /></label>
        </div>
        <div className="mt-2"><SubmitButton className="btn primary sm">{t('lib.addGo')}</SubmitButton></div>
      </form>}
    </div>
  );
}
