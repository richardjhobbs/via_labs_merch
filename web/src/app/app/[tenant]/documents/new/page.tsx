// A new export document: from a PO at the end of production, for a charged sample, or any other invoice to a
// customer or a supplier. Each starts filled from what is on file and is checked by a person before it is sent.
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { getTranslations } from 'next-intl/server';
import { requireTenant, scopeOf } from '@/lib/tenant';
import { supabaseServer } from '@/lib/supabase/server';
import { SubmitButton } from '@/components/submit-button';
import { DOC_WRITERS, docsOn } from '@/lib/tradedocs/load';
import { createDoc } from '../actions';

export default async function NewDocument({ params, searchParams }: { params: Promise<{ tenant: string }>; searchParams: Promise<{ order?: string; sample?: string; error?: string }> }) {
  const { tenant: slug } = await params; const q = await searchParams;
  const { tenant, membership } = await requireTenant(slug);
  const [t, sb, tsm, tp] = await Promise.all([getTranslations('documents'), supabaseServer(), getTranslations('samples.type'), getTranslations('parties.kinds')]);
  const base = `/app/${slug}/documents`;
  const [on, { data: orders }, { data: samples }, { data: parties }] = await Promise.all([
    docsOn(sb, tenant.id),
    sb.from('orders').select('id, po, style, qty, status, customer_id, customer:parties!orders_customer_id_fkey(name, short)').eq('tenant_id', tenant.id).in('status', ['open', 'shipped']).order('po').limit(500),
    sb.from('samples').select('id, type, round, size, style_id, styles(code, customer_id)').eq('tenant_id', tenant.id).order('created_at', { ascending: false }).limit(200),
    sb.from('parties').select('id, name, kind').eq('tenant_id', tenant.id).is('archived_at', null).order('name'),
  ]);
  if (!on || !DOC_WRITERS.includes(membership.role) || membership.id === 'admin') redirect(on ? base : `/app/${slug}`);
  const scope = scopeOf(membership);
  const os = (orders || []).filter((o) => !scope || (o.customer_id && scope.includes(o.customer_id)));
  const ss = (samples || []).map((s) => ({ ...s, st: s.styles as unknown as { code: string; customer_id: string | null } | null })).filter((s) => s.st && (!scope || (s.st.customer_id && scope.includes(s.st.customer_id))));
  const hidden = <input type="hidden" name="tenant" value={slug} />;
  return (
    <div>
      <Link href={base} className="btn sm">← {t('title')}</Link>
      <h1 className="mt-2">{t('newTitle')}</h1><p className="muted small mt-1" style={{ maxWidth: '72ch' }}>{t('newSub')}</p>
      {q.error && <div className="notice crit mt-3">{q.error}</div>}
      <div className="deck mt-4">
        <form action={createDoc} className="card">{hidden}<input type="hidden" name="mode" value="order" />
          <h2 style={{ fontSize: 15 }}>{t('fromOrder')}</h2><p className="small muted mt-1">{t('fromOrderHelp')}</p>
          <label className="f mt-3"><span>{t('pickOrder')}</span><select className="input" name="order" required defaultValue={q.order || ''}><option value="" disabled>{t('choose')}</option>{os.map((o) => { const c = o.customer as unknown as { name: string; short: string | null } | null; return <option key={o.id} value={o.id}>{o.po}{o.style ? ` · ${o.style}` : ''}{c ? ` · ${c.short || c.name}` : ''}{o.qty ? ` · ${o.qty.toLocaleString('en-US')}` : ''}</option>; })}</select></label>
          <SubmitButton className="btn primary sm">{t('start')}</SubmitButton>
        </form>
        <form action={createDoc} className="card">{hidden}<input type="hidden" name="mode" value="sample" />
          <h2 style={{ fontSize: 15 }}>{t('fromSample')}</h2><p className="small muted mt-1">{t('fromSampleHelp')}</p>
          <label className="f mt-3"><span>{t('pickSample')}</span><select className="input" name="sample" required defaultValue={q.sample || ''}><option value="" disabled>{t('choose')}</option>{ss.map((s) => <option key={s.id} value={s.id}>{s.st!.code} · {tsm(s.type)}{s.round > 1 ? ` ${s.round}` : ''}{s.size ? ` · ${s.size}` : ''}</option>)}</select></label>
          <div className="flex gap-4 small mb-3"><label className="flex gap-2 items-center"><input type="radio" name="to" value="customer" defaultChecked />{t('toCustomer')}</label><label className="flex gap-2 items-center"><input type="radio" name="to" value="supplier" />{t('toMaker')}</label></div>
          <SubmitButton className="btn primary sm" disabled={!ss.length}>{t('start')}</SubmitButton>
        </form>
        <form action={createDoc} className="card">{hidden}<input type="hidden" name="mode" value="other" />
          <h2 style={{ fontSize: 15 }}>{t('fromBlank')}</h2><p className="small muted mt-1">{t('fromBlankHelp')}</p>
          <label className="f mt-3"><span>{t('pickParty')}</span><select className="input" name="party" required defaultValue=""><option value="" disabled>{t('choose')}</option>{(parties || []).filter((p) => !scope || !['brand', 'retailer', 'store', 'buying_office', 'trading'].includes(p.kind) || scope.includes(p.id)).map((p) => <option key={p.id} value={p.id}>{p.name} · {tp(p.kind)}</option>)}</select></label>
          <SubmitButton className="btn primary sm">{t('start')}</SubmitButton>
        </form>
      </div>
    </div>
  );
}
