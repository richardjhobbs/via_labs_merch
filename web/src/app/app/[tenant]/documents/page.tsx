// Export documents: every invoice and packing list of the company, the ones waiting for approval first.
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { getTranslations } from 'next-intl/server';
import { requireTenant, scopeOf } from '@/lib/tenant';
import { supabaseServer } from '@/lib/supabase/server';
import { RowLink } from '@/components/row-link';
import { cash, type Totals } from '@/lib/tradedocs/types';
import { DOC_WRITERS, docsOn } from '@/lib/tradedocs/load';

const PILL: Record<string, string> = { draft: '', submitted: 'warn', approved: 'ok', void: 'crit' };
const RANK: Record<string, number> = { submitted: 0, draft: 1, approved: 2, void: 3 };
type Row = { id: string; seq: number; kind: string; direction: string; number: string | null; issue_date: string | null; currency: string; totals: Totals; status: string; party_id: string | null; order_id: string | null; style_id: string | null; created_by: string | null; updated_at: string; data: { buyer?: { name?: string }; po?: string }; orders: { po: string; customer_id: string | null } | null; styles: { code: string; customer_id: string | null } | null };

export default async function Documents({ params, searchParams }: { params: Promise<{ tenant: string }>; searchParams: Promise<{ status?: string }> }) {
  const { tenant: slug } = await params; const f = await searchParams;
  const { tenant, membership, user } = await requireTenant(slug);
  const [t, sb] = await Promise.all([getTranslations('documents'), supabaseServer()]);
  const [on, { data }] = await Promise.all([
    docsOn(sb, tenant.id),
    sb.from('trade_docs').select('id, seq, kind, direction, number, issue_date, currency, totals, status, party_id, order_id, style_id, created_by, updated_at, data, orders(po, customer_id), styles(code, customer_id)').eq('tenant_id', tenant.id).order('created_at', { ascending: false }).limit(300),
  ]);
  if (!on) redirect(`/app/${slug}`);
  const scope = scopeOf(membership);
  const all = ((data || []) as unknown as Row[]).filter((d) => !scope || [d.party_id, d.orders?.customer_id, d.styles?.customer_id].some((x) => x && scope.includes(x)) || (!d.order_id && !d.style_id && d.created_by === user.id));
  const count = (s: string) => all.filter((d) => d.status === s).length;
  const rows = all.filter((d) => !f.status || d.status === f.status).sort((a, b) => RANK[a.status] - RANK[b.status] || b.updated_at.localeCompare(a.updated_at));
  const base = `/app/${slug}/documents`, canWrite = DOC_WRITERS.includes(membership.role) && membership.id !== 'admin';
  const day = (x: string | null) => (x ? new Date(x + 'T00:00:00Z').toLocaleDateString('en-GB', { timeZone: 'UTC', day: '2-digit', month: 'short', year: 'numeric' }) : '—');
  return (
    <div>
      <div className="flex items-start justify-between gap-3 flex-wrap">
        <div><h1>{t('title')}</h1><p className="muted small mt-1" style={{ maxWidth: '72ch' }}>{t('sub')}</p></div>
        <div className="flex gap-2 flex-wrap"><Link href={`${base}/formats`} className="btn sm">{t('formatsLink')}</Link>{canWrite && <Link href={`${base}/new`} className="btn primary sm">{t('new')}</Link>}</div>
      </div>
      <div className="grid gap-3 mt-4" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))' }}>
        <div className={`kpi ${count('submitted') ? 'warn' : 'ok'}`}><div className="n">{count('submitted')}</div><div className="l">{t('status.submitted')}</div></div>
        <div className="kpi"><div className="n">{count('draft')}</div><div className="l">{t('status.draft')}</div></div>
        <div className="kpi ok"><div className="n">{count('approved')}</div><div className="l">{t('status.approved')}</div></div>
      </div>
      <div className="chips flex gap-2 flex-wrap mt-4 small"><Link className={`pill ${!f.status ? 'agent' : ''}`} href={base}>{t('all')}</Link>{Object.keys(RANK).map((s) => <Link key={s} className={`pill ${f.status === s ? 'agent' : ''}`} href={`${base}?status=${s}`}>{t(`status.${s}`)}</Link>)}</div>
      <div className="card tw mt-4" style={{ padding: 0 }}><table className="t stack"><thead><tr><th>{t('colDoc')}</th><th>{t('colTo')}</th><th>{t('colFor')}</th><th>{t('colDate')}</th><th style={{ textAlign: 'right' }}>{t('colPieces')}</th><th style={{ textAlign: 'right' }}>{t('colTotal')}</th><th>{t('colStatus')}</th></tr></thead><tbody>
        {rows.map((d) => (
          <RowLink key={d.id} href={`${base}/${d.id}`}>
            <td><Link href={`${base}/${d.id}`} className="font-medium">{d.number || `D-${d.seq}`}</Link><div className="muted small">{t(`kind.${d.kind}`)}</div></td>
            <td data-l={t('colTo')}>{d.data?.buyer?.name || '—'}{d.direction === 'supplier' && <span className="pill ml-1">{t('toSupplier')}</span>}</td>
            <td data-l={t('colFor')}>{d.orders?.po ? `PO ${d.orders.po}` : d.styles?.code || d.data?.po || '—'}</td>
            <td data-l={t('colDate')} className="small nowrap">{day(d.issue_date)}</td>
            <td data-l={t('colPieces')} style={{ textAlign: 'right' }}>{(d.totals?.qty || 0).toLocaleString('en-US')}</td>
            <td data-l={t('colTotal')} style={{ textAlign: 'right' }} className="nowrap">{d.currency} {cash(d.totals?.total || 0, d.currency)}</td>
            <td data-l={t('colStatus')}><span className={`pill ${PILL[d.status]}`}>{t(`status.${d.status}`)}</span></td>
          </RowLink>))}
        {!rows.length && <tr><td colSpan={7} className="muted">{t('none')}</td></tr>}
      </tbody></table></div>
    </div>
  );
}
