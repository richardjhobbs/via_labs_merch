// Drafts an owner or manager decided on this person's behalf in the last seven days, with the reason (founder, 15 Dec 2026).
import Link from 'next/link';
import { getTranslations } from 'next-intl/server';
import { supabaseServer } from '@/lib/supabase/server';

export async function DecidedForYou({ slug, tenantId, me, track, tz }: { slug: string; tenantId: string; me: string; track: string; tz: string }) {
  const sb = await supabaseServer();
  const [{ data }, t] = await Promise.all([
    sb.from('drafts').select('id, seq, title, status, decided_at, decided_by, decision_note').eq('tenant_id', tenantId).eq('track', track).contains('on_behalf_of', [me]).gte('decided_at', new Date(Date.now() - 7 * 864e5).toISOString()).order('decided_at', { ascending: false }).limit(10),
    getTranslations('day.behalf'),
  ]);
  if (!data?.length) return null;
  const ids = [...new Set(data.map((d) => d.decided_by as string).filter(Boolean))];
  const { data: ppl } = await sb.from('memberships').select('user_id, display_name').eq('tenant_id', tenantId).in('user_id', ids);
  const nameOf = new Map((ppl || []).map((p) => [p.user_id as string, p.display_name as string | null]));
  return (
    <div className="card mt-4" style={{ borderLeft: '3px solid var(--highlight)' }}>
      <h2>{t('title')}</h2><p className="muted small mt-1">{t('sub')}</p>
      {data.map((d) => (
        <div key={d.id} className="small mt-2" style={{ borderTop: '1px solid var(--line2)', paddingTop: 8 }}>
          <div className="flex items-center gap-2 flex-wrap"><span className="mono muted">Q-{d.seq}</span><span className="font-medium">{d.title}</span>
            <span className="pill who ml-auto">{t(d.status === 'rejected' ? 'rejectedBy' : 'approvedBy', { name: nameOf.get(d.decided_by as string) || t('someone') })}</span></div>
          <div className="mt-1"><span className="muted">{t('reason')}:</span> {d.decision_note}</div>
          <div className="muted mt-1">{new Date(d.decided_at as string).toLocaleString('en-GB', { timeZone: tz, day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })} · <Link className="btn sm" href={`/app/${slug}/ledger`}>{t('ledger')}</Link></div>
        </div>
      ))}
    </div>
  );
}
