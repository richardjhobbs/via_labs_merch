// How the company costs: the figures every new cost sheet starts from (docs/costing.md). Owners and managers.
// A sheet keeps the rules it was opened with, so a change here touches new sheets only.
import Link from 'next/link';
import { getTranslations } from 'next-intl/server';
import { requireTenant } from '@/lib/tenant';
import { supabaseServer } from '@/lib/supabase/server';
import { RULES_ROLES, loadRules } from '@/lib/costing/load';
import { SubmitButton } from '@/components/submit-button';
import { saveCostRules } from './actions';

const val = (v: number | null | undefined) => (v == null ? '' : String(v));

export default async function CostRulesPage({ params, searchParams }: { params: Promise<{ tenant: string }>; searchParams: Promise<{ saved?: string; error?: string }> }) {
  const { tenant: slug } = await params; const q = await searchParams;
  const { tenant, membership } = await requireTenant(slug);
  const [t, sb] = await Promise.all([getTranslations('costing'), supabaseServer()]);
  const back = <Link href={`/app/${slug}/styles`} className="btn sm">← {t('rules.back')}</Link>;
  if (!RULES_ROLES.includes(membership.role)) return <div className="max-w-4xl">{back}<h1 className="mt-2">{t('rules.title')}</h1><div className="notice mt-3">{t('rules.ownersOnly')}</div></div>;
  const R = await loadRules(sb, tenant.id), r = R.rules, canEdit = membership.id !== 'admin';
  const breaks = [...r.breaks, ...Array(4).fill(null)].slice(0, 4) as ({ from: number; uplift_pct: number } | null)[];
  const fx = [...Object.entries(r.fx), ...Array(4).fill(null)].slice(0, 4) as ([string, number] | null)[];
  const F = ({ k, v, hint }: { k: string; v: number | null; hint?: string }) => <label className="f"><span>{t(`f.${k}`)}</span><input className="input sm" name={k} inputMode="decimal" defaultValue={val(v)} />{hint ? <span className="muted" style={{ fontWeight: 400 }}>{hint}</span> : null}</label>;
  return (
    <div className="max-w-4xl">
      {back}
      <h1 className="mt-2">{t('rules.title')}</h1>
      <p className="muted small mt-1" style={{ maxWidth: '80ch' }}>{t('rules.intro')}</p>
      {q.saved && <div className="notice ok mt-3">{t('saved')}</div>}
      {q.error && <div className="notice crit mt-3">{q.error}</div>}
      <form action={saveCostRules} className="mt-3">
        <input type="hidden" name="tenant" value={slug} />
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
          {R.updated_at && <span className="muted small">{t('rules.updated', { who: R.updated_by_name || '', date: new Date(R.updated_at).toLocaleDateString('en-GB', { timeZone: tenant.tz, day: '2-digit', month: 'short', year: 'numeric' }) })}</span>}</div>}
      </form>
    </div>
  );
}
