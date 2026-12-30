// The files that arrived on one PO by mail (a customer's sample review, a factory's report), on the order page:
// the file itself, who sent it and when, and what it says as copied out by machine. Nothing here is a decision.
import { getTranslations } from 'next-intl/server';
import { supabaseServer } from '@/lib/supabase/server';

export async function OrderFiles({ tenantId, orderId, tz }: { tenantId: string; orderId: string; tz: string }) {
  const sb = await supabaseServer();
  const [t, tk, { data }] = await Promise.all([getTranslations('orders'), getTranslations('styles.kinds'), sb.from('records').select('id, kind, filename, created_at, created_by_name, parsed').eq('tenant_id', tenantId).eq('order_id', orderId).eq('track', 'production').order('created_at', { ascending: false }).limit(30)]);
  if (!(data || []).length) return null;
  return (
    <div className="card small" id="files"><h3>{t('filesTitle')}</h3>
      <div className="grid gap-3 mt-2">{(data || []).map((r) => {
        const p = r.parsed as { doc?: string; what?: string; text?: string; unclear?: string } | null;
        return (
          <div key={r.id}>
            <div className="flex justify-between gap-2 items-center flex-wrap"><a href={`/api/records/file?id=${r.id}`} target="_blank" rel="noopener">{r.filename}</a><span className="pill">{tk(r.kind)}</span></div>
            <div className="muted">{t('filesFrom', { who: r.created_by_name || '', date: new Date(r.created_at).toLocaleDateString('en-GB', { timeZone: tz, day: '2-digit', month: 'short', year: 'numeric' }) })}{p?.what ? ` · ${p.what}` : ''}</div>
            {p?.doc === 'transcript' && p.text
              ? <details className="mt-1"><summary className="btn sm">{t('filesRead')}</summary><p className="muted mt-2">{t('filesNote')}</p><pre className="mt-2" style={{ whiteSpace: 'pre-wrap', font: 'inherit', overflowWrap: 'anywhere' }}>{p.text}</pre>{p.unclear ? <p className="muted mt-2">{p.unclear}</p> : null}</details>
              : <p className="muted mt-1">{t('filesNotRead')}</p>}
          </div>
        );
      })}</div>
    </div>
  );
}
