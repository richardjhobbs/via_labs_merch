// How the company costs: the figures every new cost sheet starts from (docs/costing.md). Owners and managers.
// A sheet keeps the rules it was opened with, so a change here touches new sheets only.
import Link from 'next/link';
import { getTranslations } from 'next-intl/server';
import { requireTenant } from '@/lib/tenant';
import { supabaseServer } from '@/lib/supabase/server';
import { RULES_ROLES, customerRules, loadRules } from '@/lib/costing/load';
import { listCm } from '@/lib/costing/library-db';
import { SubmitButton } from '@/components/submit-button';
import { decideCm, saveCostRules } from './actions';

const CUSTOMER = ['brand', 'retailer', 'store', 'buying_office', 'trading'];
const fmt = (v: number | null | undefined) => (v == null ? '' : Number(v).toLocaleString('en-GB', { minimumFractionDigits: 2, maximumFractionDigits: 4 }));

const val = (v: number | null | undefined) => (v == null ? '' : String(v));

export default async function CostRulesPage({ params, searchParams }: { params: Promise<{ tenant: string }>; searchParams: Promise<{ saved?: string; error?: string; customer?: string }> }) {
  const { tenant: slug } = await params; const q = await searchParams;
  const { tenant, membership } = await requireTenant(slug);
  const [t, sb] = await Promise.all([getTranslations('costing'), supabaseServer()]);
  const back = <Link href={`/app/${slug}/styles`} className="btn sm">← {t('rules.back')}</Link>;
  if (!RULES_ROLES.includes(membership.role)) return <div className="max-w-4xl">{back}<h1 className="mt-2">{t('rules.title')}</h1><div className="notice mt-3">{t('rules.ownersOnly')}</div></div>;
  const canEdit = membership.id !== 'admin';
  const [{ data: ps }, cms] = await Promise.all([sb.from('parties').select('id, name, kind').eq('tenant_id', tenant.id).is('archived_at', null).order('name'), listCm(sb, tenant.id)]);
  const customers = ((ps || []) as { id: string; name: string; kind: string }[]).filter((p) => CUSTOMER.includes(p.kind));
  const customer = customers.find((c) => c.id === q.customer) || null;
  const [R, C] = await Promise.all([loadRules(sb, tenant.id, customer?.id), customer ? customerRules(sb, tenant.id, customer.id) : Promise.resolve(null)]);
  const r = R.rules, own = new Set(Object.keys(C?.own || {}));
  const breaks = [...r.breaks, ...Array(4).fill(null)].slice(0, 4) as ({ from: number; uplift_pct: number } | null)[];
  const fx = [...Object.entries(r.fx), ...Array(4).fill(null)].slice(0, 4) as ([string, number] | null)[];
  const F = ({ k, v, hint }: { k: string; v: number | null; hint?: string }) => <label className="f"><span>{t(`f.${k}`)}{own.has(k) ? <span className="pill agent ml-1">{t('rules.differs')}</span> : null}</span><input className="input sm" name={k} inputMode="decimal" defaultValue={val(v)} />{hint ? <span className="muted" style={{ fontWeight: 400 }}>{hint}</span> : null}</label>;
  return (
    <div className="max-w-4xl">
      {back}
      <h1 className="mt-2">{t('rules.title')}</h1>
      <p className="muted small mt-1" style={{ maxWidth: '80ch' }}>{t('rules.intro')}</p>
      {q.saved && <div className="notice ok mt-3">{t('saved')}</div>}
      {q.error && <div className="notice crit mt-3">{q.error}</div>}
      {customers.length > 0 && <form method="get" className="flex gap-2 items-end flex-wrap mt-3">
        <label className="f"><span>{t('rules.customer')}</span><select className="input sm" name="customer" defaultValue={customer?.id || ''}><option value="">{t('rules.company')}</option>{customers.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
        <SubmitButton className="btn sm">{t('lib.show')}</SubmitButton>
      </form>}
      {customer && <div className="notice mt-3">{t('rules.customerNote', { name: customer.name })}</div>}
      <form action={saveCostRules} className="mt-3">
        <input type="hidden" name="tenant" value={slug} />{customer && <input type="hidden" name="customer" value={customer.id} />}
        <fieldset disabled={!canEdit} style={{ border: 0, padding: 0, margin: 0, minWidth: 0 }}>
          <div className="deck">
            <div className="card"><h2>{t('rules.cm')}</h2><p className="muted small mt-1">{t('rules.cmNote')}</p>
              <div className="grid gap-2 mt-3" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))' }}><F k="minute_cost" v={r.minute_cost} /><F k="efficiency_pct" v={r.efficiency_pct} /></div></div>
            <div className="card"><h2>{t('rules.wastage')}</h2><p className="muted small mt-1">{t('rules.wastageNote')}</p>
              <div className="grid gap-2 mt-3" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))' }}><F k="wastage_fabric_pct" v={r.wastage_fabric_pct} /><F k="wastage_trim_pct" v={r.wastage_trim_pct} /></div></div>
            <div className="card"><h2>{t('rules.provisions')}</h2><p className="muted small mt-1">{t('rules.provisionsNote')}</p>
              <div className="grid gap-2 mt-3" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))' }}><F k="overhead_pct" v={r.overhead_pct} /><F k="finance_pct" v={r.finance_pct} /></div></div>
            <div className="card"><h2>{t('rules.price')}</h2><p className="muted small mt-1">{t('rules.priceNote')}</p>
              <div className="grid gap-2 mt-3" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))' }}><F k="margin_pct" v={r.margin_pct} /><F k="commission_pct" v={r.commission_pct} /><F k="allowance_pct" v={r.allowance_pct} /></div></div>
            <div className="card"><h2>{t('rules.breaks')}</h2><p className="muted small mt-1">{t('rules.breaksNote')}</p>
              <table className="t small mt-2"><thead><tr><th>{t('rules.breakFrom')}</th><th>{t('rules.breakUplift')}</th></tr></thead><tbody>
                {breaks.map((b, i) => <tr key={i}><td><input className="input sm" name="break_from" inputMode="numeric" defaultValue={b ? String(b.from) : ''} /></td><td><input className="input sm" name="break_uplift" inputMode="decimal" defaultValue={b ? String(b.uplift_pct) : ''} /></td></tr>)}
              </tbody></table></div>
            <div className="card"><h2>{t('rules.fx')}</h2><p className="muted small mt-1">{t('rules.fxNote')}</p>
              <table className="t small mt-2"><thead><tr><th>{t('rules.fxCur')}</th><th>{t('rules.fxRate')}</th></tr></thead><tbody>
                {fx.map((x, i) => <tr key={i}><td><input className="input sm" name="fx_cur" maxLength={3} defaultValue={x ? x[0] : ''} placeholder="CNY" /></td><td><input className="input sm" name="fx_rate" inputMode="decimal" defaultValue={x ? String(x[1]) : ''} /></td></tr>)}
              </tbody></table></div>
          </div>
        </fieldset>
        {canEdit && <div className="flex items-center gap-2 flex-wrap mt-3"><SubmitButton className="btn primary">{t('save')}</SubmitButton>
          {!customer && R.updated_at && <span className="muted small">{t('rules.updated', { who: R.updated_by_name || '', date: new Date(R.updated_at).toLocaleDateString('en-GB', { timeZone: tenant.tz, day: '2-digit', month: 'short', year: 'numeric' }) })}</span>}</div>}
      </form>

      {!customer && <div className="card mt-3 small" id="cm">
        <h2>{t('cm.title')}</h2>
        <p className="muted mt-1" style={{ maxWidth: '90ch' }}>{t('cm.note')}</p>
        {!cms.length ? <p className="muted mt-2">{t('cm.none')}</p> : <div className="tw mt-2"><table className="t" style={{ minWidth: 720 }}><thead><tr><th>{t('cm.factory')}</th><th>{t('cm.category')}</th><th className="text-right">{t('cm.value')}</th><th className="text-right">{t('cm.range')}</th><th className="text-right">{t('cm.quotes')}</th><th></th></tr></thead><tbody>
          {cms.map((c) => <tr key={c.id}><td><b>{c.party?.name || ''}</b></td><td>{c.category}</td><td className="text-right" style={{ whiteSpace: 'nowrap' }}><b>{c.currency} {fmt(c.cm)}</b></td><td className="text-right muted" style={{ whiteSpace: 'nowrap' }}>{c.low != null && c.high != null ? t('lib.range', { low: fmt(c.low), high: fmt(c.high) }) : ''}</td><td className="text-right">{c.samples}</td>
            <td className="text-right">{c.status === 'accepted' ? <span className="pill ok">{t('cm.accepted')}{c.decided_by_name ? ` · ${c.decided_by_name}` : ''}</span> : <span className="flex gap-2 justify-end items-center flex-wrap"><span className="pill warn">{t('cm.proposed')}</span>
              {canEdit && <><form action={decideCm}><input type="hidden" name="tenant" value={slug} /><input type="hidden" name="id" value={c.id} /><input type="hidden" name="decision" value="accept" /><SubmitButton className="btn primary sm">{t('cm.accept')}</SubmitButton></form>
              <form action={decideCm}><input type="hidden" name="tenant" value={slug} /><input type="hidden" name="id" value={c.id} /><input type="hidden" name="decision" value="dismiss" /><SubmitButton className="btn sm">{t('cm.dismiss')}</SubmitButton></form></>}</span>}</td></tr>)}
        </tbody></table></div>}
      </div>}
    </div>
  );
}
