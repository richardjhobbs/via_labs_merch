// What only an owner or a manager can decide, in one card on My day for both tracks: drafts sent up to them, quotes
// to the customer to approve, bank accounts to confirm, lessons and learned CM proposed, documents waiting for
// approval. Each line opens the page where the decision is made; nothing is decided here.
import Link from 'next/link';
import { getTranslations } from 'next-intl/server';
import { supabaseServer } from '@/lib/supabase/server';

type Item = { key: string; n: number; href: string; names?: string[] };

export async function ManagerWaiting({ slug, tenantId }: { slug: string; tenantId: string }) {
  const sb = await supabaseServer();
  const base = `/app/${slug}`;
  const [t, { data: up }, { data: quotes }, { data: banks }, { count: lessons }, { count: cm }, { data: docs }] = await Promise.all([
    getTranslations('day.manager'),
    sb.from('drafts').select('seq').eq('tenant_id', tenantId).eq('status', 'escalated').order('seq'),
    sb.from('cost_sheets').select('style_id, styles(code)').eq('tenant_id', tenantId).eq('kind', 'customer_quote').eq('status', 'confirmed'),
    sb.from('party_bank_accounts').select('party_id, parties(name)').eq('tenant_id', tenantId).eq('status', 'pending'),
    sb.from('agent_lessons').select('id', { count: 'exact', head: true }).eq('tenant_id', tenantId).eq('status', 'proposed'),
    sb.from('cost_cm').select('id', { count: 'exact', head: true }).eq('tenant_id', tenantId).eq('status', 'proposed'),
    sb.from('trade_docs').select('id, number').eq('tenant_id', tenantId).eq('status', 'submitted'),
  ]);
  const q = quotes || [], b = banks || [], d = docs || [], u = up || [];
  const items: Item[] = [
    { key: 'drafts', n: u.length, href: u.length === 1 ? `${base}/queue#q-${u[0].seq}` : `${base}/queue`, names: u.slice(0, 4).map((x) => `Q-${x.seq}`) },
    { key: 'quotes', n: q.length, href: q.length ? `${base}/styles/${q[0].style_id}/costing/review` : '', names: q.slice(0, 4).map((x) => (x.styles as unknown as { code: string } | null)?.code || '') },
    { key: 'banks', n: b.length, href: b.length ? `${base}/parties/${b[0].party_id}#bank` : '', names: b.slice(0, 4).map((x) => (x.parties as unknown as { name: string } | null)?.name || '') },
    { key: 'docs', n: d.length, href: d.length === 1 ? `${base}/documents/${d[0].id}` : `${base}/documents`, names: d.slice(0, 4).map((x) => String(x.number || '')) },
    { key: 'lessons', n: lessons || 0, href: `${base}/agents#learning` },
    { key: 'cm', n: cm || 0, href: `${base}/styles/costing-rules` },
  ].filter((i) => i.n > 0);
  if (!items.length) return null;
  return (
    <div className="card mt-4" style={{ borderColor: 'var(--warn)' }}>
      <h2>{t('title')}</h2>
      <p className="muted small mt-1">{t('intro')}</p>
      <div className="grid gap-2 mt-3">
        {items.map((i) => (
          <div key={i.key} className="flex flex-wrap items-center gap-2 small">
            <span className="pill warn">{i.n}</span><span>{t(`items.${i.key}`, { n: i.n })}</span>
            {!!i.names?.filter(Boolean).length && <span className="muted">{i.names.filter(Boolean).join(', ')}{i.n > 4 ? ' …' : ''}</span>}
            <Link className="btn sm ml-auto" href={i.href}>{t('open')}</Link>
          </div>
        ))}
      </div>
    </div>
  );
}
