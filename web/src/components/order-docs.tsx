// The export documents of one PO, on the order page: what has been raised, where each stands, and the way to
// start one. Shows nothing unless the company has export documents switched on.
import Link from 'next/link';
import { getTranslations } from 'next-intl/server';
import { supabaseServer } from '@/lib/supabase/server';
import { cash, type Totals } from '@/lib/tradedocs/types';
import { docsOn } from '@/lib/tradedocs/load';

const PILL: Record<string, string> = { draft: '', submitted: 'warn', approved: 'ok', void: 'crit' };

export async function OrderDocs({ slug, tenantId, orderId, canWrite }: { slug: string; tenantId: string; orderId: string; canWrite: boolean }) {
  const sb = await supabaseServer();
  if (!(await docsOn(sb, tenantId))) return null;
  const [t, { data }] = await Promise.all([getTranslations('documents'), sb.from('trade_docs').select('id, seq, number, currency, totals, status').eq('tenant_id', tenantId).eq('order_id', orderId).order('created_at', { ascending: false }).limit(20)]);
  const base = `/app/${slug}/documents`;
  return (
    <div className="card small"><h3>{t('title')}</h3>
      <div className="grid gap-1 mt-2">{(data || []).map((d) => <div key={d.id} className="flex justify-between gap-2 items-center"><Link href={`${base}/${d.id}`}>{d.number || `D-${d.seq}`}</Link><span className="nowrap">{d.currency} {cash((d.totals as Totals | null)?.total || 0, d.currency)} <span className={`pill ${PILL[d.status]}`}>{t(`status.${d.status}`)}</span></span></div>)}
        {!(data || []).length && <p className="muted">{t('orderNone')}</p>}</div>
      {canWrite && <Link href={`${base}/new?order=${orderId}`} className="btn sm mt-3">{t('orderStart')}</Link>}
    </div>
  );
}
