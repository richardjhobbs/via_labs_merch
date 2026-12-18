// The company's public profile on the VIA network (docs/public-agent.md, Stage A; CLAUDE.md "Public scope").
// Owners and managers edit a draft and publish it; the profile then sits at app.getvia.xyz/makers/<slug> and is
// found by buyer agents through the VIA network MCP. Nothing here reads orders, styles, parties or prices.
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getLocale, getTranslations } from 'next-intl/server';
import { requireTenant } from '@/lib/tenant';
import { supabaseAdmin } from '@/lib/supabase/server';
import { hasFeature, type TenantSettings } from '@/lib/features';
import { SubmitButton } from '@/components/submit-button';
import { CountrySelect } from '@/components/country-select';
import { countryName, languageName, LANGUAGES } from '@/lib/countries';
import { FACILITY_SLOTS } from '@/lib/network/form';
import { loadNetworkRow, prefill, kindCanPublish, networkConfigured, esgCertificates, type Draft } from '@/lib/network/profile-db';
import {
  CATEGORIES, PROCESSES, MATERIALS, SEGMENTS, PRICE_TIERS, CAPACITY_BANDS, HEADCOUNT_BANDS, INCOTERMS, CERTIFICATIONS, CERT_NAMES, MAKER_TYPES, STALE_DAYS,
} from '@/lib/network/maker-profile';
import { saveNetwork } from './network-actions';

const MARKETS = ['US', 'CA', 'GB', 'DE', 'FR', 'NL', 'BE', 'ES', 'IT', 'SE', 'DK', 'NO', 'PL', 'JP', 'KR', 'CN', 'HK', 'AU', 'NZ', 'AE', 'SA', 'IN', 'SG', 'BR', 'MX'];
const MSGS = ['saved', 'listed', 'review', 'blocked', 'withdrawn'];
const ERRS = ['role', 'feature', 'kind', 'fields', 'network', 'config'];

export default async function NetworkProfile({ params, searchParams }: { params: Promise<{ tenant: string }>; searchParams: Promise<{ msg?: string; err?: string; f?: string }> }) {
  const { tenant: slug } = await params;
  const { msg, err, f } = await searchParams;
  const { tenant, membership, viewingAs } = await requireTenant(slug);
  if (!['owner', 'manager'].includes(membership.role)) notFound();
  const admin = supabaseAdmin();
  const [{ data: tn }, row, t, locale] = await Promise.all([
    admin.from('tenants').select('settings, kind, name').eq('id', tenant.id).single(),
    loadNetworkRow(tenant.id),
    getTranslations('network'),
    getLocale(),
  ]);
  if (!hasFeature(tn?.settings as TenantSettings, 'network_profile')) notFound();
  const canEdit = !viewingAs && membership.id !== 'admin';
  const canPublish = kindCanPublish(String(tn?.kind));
  const d: Draft = row?.draft && Object.keys(row.draft).length ? row.draft : await prefill({ id: tenant.id, name: String(tn?.name || tenant.name), kind: String(tn?.kind) });
  // certificates on file in ESG stay marked as such, even on a draft saved before they were accepted
  const esg = new Map((await esgCertificates(tenant.id)).map((c) => [c.code, c]));
  const certs = new Map((d.certifications || []).map((c) => [c.code, c]));
  const has = (list: readonly string[] | undefined, v: string) => !!list?.includes(v);
  const badFields = new Set((f || '').split(',').filter(Boolean));
  const stale = row?.confirmed_at ? Date.now() - new Date(row.confirmed_at).getTime() > STALE_DAYS * 86400e3 : false;
  const when = (s: string | null) => (s ? new Date(s).toLocaleDateString(locale, { day: 'numeric', month: 'short', year: 'numeric' }) : '');
  const box = (name: string, value: string, label: string, on: boolean) => (
    <label key={`${name}:${value}`} className="pill" style={{ cursor: 'pointer', padding: '5px 9px' }}>
      <input type="checkbox" name={name} value={value} defaultChecked={on} disabled={!canEdit} style={{ marginRight: 6 }} />{label}
    </label>
  );
  const edge = (k: string) => (badFields.has(k) ? { borderColor: 'var(--crit)' } : undefined);
  const Head = ({ k, title, sub }: { k: string; title: string; sub?: string }) => (
    <div><h2 style={{ fontSize: 16 }}>{title}{badFields.has(k) && <span className="pill crit ml-2">{t('check')}</span>}</h2>{sub && <p className="muted small mt-1">{sub}</p>}</div>
  );

  return (
    <div className="max-w-[960px]">
      <div className="flex flex-wrap items-baseline gap-3">
        <h1>{t('title')}</h1>
        <Link className="btn sm ml-auto" href={`/app/${slug}/settings`}>{t('back')}</Link>
      </div>
      <p className="muted mt-2">{t('intro')}</p>
      <p className="muted small mt-1">{t('scope')}</p>

      {msg && MSGS.includes(msg) && <div className={`notice mt-3 ${msg === 'blocked' ? 'crit' : msg === 'review' ? 'warn' : ''}`}>{t(`msg.${msg}` as never)}</div>}
      {err && ERRS.includes(err) && <div className="notice crit mt-3">{t(`err.${err}` as never)}{err === 'fields' && badFields.size ? ` ${[...badFields].map((k) => t(`field.${['name', 'type', 'about', 'website', 'facilities', 'categories', 'certifications', 'wants', 'languages', 'founded_year'].includes(k) ? k : 'other'}` as never)).join(', ')}` : ''}</div>}
      {!canPublish && <div className="notice warn mt-3">{t('err.kind')}</div>}
      {!networkConfigured() && <div className="notice warn mt-3">{t('err.config')}</div>}
      {!canEdit && <div className="notice warn mt-3">{t('readOnly')}</div>}

      <section className="card mt-4">
        <h2 style={{ fontSize: 16 }}>{t('status.title')}</h2>
        {!row || row.status === 'none' ? <p className="mt-2">{t('status.none')}</p> : (
          <div className="mt-2 grid gap-1">
            <div><span className={`pill ${row.status === 'listed' && !stale ? 'ok' : row.status === 'blocked' ? 'crit' : 'warn'}`}>{t(`status.${row.status}` as never)}</span>{stale && row.status === 'listed' && <span className="pill warn ml-2">{t('status.stale', { days: STALE_DAYS })}</span>}</div>
            {row.published_at && <div className="small muted">{t('status.published', { when: when(row.published_at), who: row.published_by_name || '', version: row.version })}</div>}
            {row.via_url && row.status === 'listed' && <div className="small"><a href={row.via_url} target="_blank" rel="noopener">{row.via_url}</a></div>}
            {row.via_agent_id && <div className="small muted">{t('status.identity', { id: row.via_agent_id })}</div>}
            {row.last_error && <div className="small" style={{ color: 'var(--crit)' }}>{t('status.lastError')}: {row.last_error}</div>}
          </div>
        )}
        <p className="muted small mt-3">{t('status.help', { days: STALE_DAYS })}</p>
      </section>

      <form action={saveNetwork}>
        <input type="hidden" name="slug" value={slug} />
        <fieldset disabled={!canEdit} style={{ border: 0, padding: 0, margin: 0 }}>

        <section className="card mt-3" style={edge('name')}>
          <Head k="name" title={t('sec.company')} />
          <div className="grid gap-3 mt-3 sm:grid-cols-2">
            <label className="f"><span>{t('field.name')}</span><input className="input" name="name" required minLength={2} maxLength={120} defaultValue={d.name || ''} /></label>
            <label className="f"><span>{t('field.trading_name')}</span><input className="input" name="trading_name" maxLength={120} defaultValue={d.trading_name || ''} /></label>
            <label className="f"><span>{t('field.type')}</span><select className="input" name="type" defaultValue={d.type || 'factory'}>{MAKER_TYPES.map((x) => <option key={x} value={x}>{t(`type.${x}` as never)}</option>)}</select></label>
            <label className="f"><span>{t('field.website')}</span><input className="input" name="website" maxLength={200} placeholder="https://" defaultValue={d.website || ''} /></label>
            <label className="f"><span>{t('field.founded_year')}</span><input className="input" name="founded_year" inputMode="numeric" maxLength={4} defaultValue={d.founded_year || ''} /></label>
            <label className="f"><span>{t('field.headcount')}</span><select className="input" name="headcount" defaultValue={d.headcount || ''}><option value="">{t('notSaid')}</option>{HEADCOUNT_BANDS.map((x) => <option key={x} value={x}>{t(`head.${x}` as never)}</option>)}</select></label>
          </div>
          <label className="f mt-1"><span>{t('field.about')}</span><textarea className="input" name="about" rows={5} minLength={20} maxLength={800} defaultValue={d.about || ''} /><span className="muted small mt-1" style={{ fontWeight: 400 }}>{t('help.about')}</span></label>
          <div className="mt-2"><div className="small" style={{ fontWeight: 500 }}>{t('field.languages')}</div><div className="flex gap-2 flex-wrap mt-1">{LANGUAGES.map((l) => box('lang', l, languageName(l, locale), has(d.languages, l)))}</div></div>
        </section>

        <section className="card mt-3" style={edge('facilities')}>
          <Head k="facilities" title={t('sec.facilities')} sub={t('help.facilities')} />
          {Array.from({ length: FACILITY_SLOTS }, (_, i) => {
            const fac = d.facilities?.[i];
            return (
              <div key={i} className="grid gap-2 mt-3 sm:grid-cols-[2fr_1.2fr_1fr_1.2fr]">
                <label className="f" style={{ margin: 0 }}><span>{t('field.facility', { n: i + 1 })}</span><input className="input" name={`fac_name_${i}`} maxLength={120} defaultValue={fac?.name || ''} /></label>
                <CountrySelect name={`fac_country_${i}`} defaultValue={fac?.country || ''} label={t('field.country')} />
                <label className="f" style={{ margin: 0 }}><span>{t('field.city')}</span><input className="input" name={`fac_city_${i}`} maxLength={80} defaultValue={fac?.city || ''} /></label>
                <label className="f" style={{ margin: 0 }}><span>{t('field.os_id')}</span><input className="input" name={`fac_os_${i}`} maxLength={20} placeholder="CN2019..." defaultValue={fac?.os_id || ''} /></label>
              </div>
            );
          })}
          <p className="muted small mt-2">{t('help.os_id')} <a href="https://opensupplyhub.org" target="_blank" rel="noopener">opensupplyhub.org</a></p>
        </section>

        <section className="card mt-3" style={edge('categories')}>
          <Head k="categories" title={t('sec.make')} />
          <div className="small mt-3" style={{ fontWeight: 500 }}>{t('field.categories')}</div>
          <div className="flex gap-2 flex-wrap mt-1">{CATEGORIES.map((c) => box('cat', c, t(`cat.${c}` as never), has(d.categories, c)))}</div>
          <div className="small mt-4" style={{ fontWeight: 500 }}>{t('field.segments')}</div>
          <div className="flex gap-2 flex-wrap mt-1">{SEGMENTS.map((c) => box('seg', c, t(`seg.${c}` as never), has(d.segments, c)))}</div>
          <div className="small mt-4" style={{ fontWeight: 500 }}>{t('field.processes')}</div>
          <div className="flex gap-2 flex-wrap mt-1">{PROCESSES.map((c) => box('proc', c, t(`proc.${c}` as never), has(d.processes, c)))}</div>
          <div className="small mt-4" style={{ fontWeight: 500 }}>{t('field.materials')}</div>
          <div className="flex gap-2 flex-wrap mt-1">{MATERIALS.map((c) => box('mat', c, t(`mat.${c}` as never), has(d.materials, c)))}</div>
          <label className="f mt-4" style={{ maxWidth: 320 }}><span>{t('field.price_tier')}</span><select className="input" name="price_tier" defaultValue={d.price_tier || ''}><option value="">{t('notSaid')}</option>{PRICE_TIERS.map((x) => <option key={x} value={x}>{t(`tier.${x}` as never)}</option>)}</select></label>
        </section>

        <section className="card mt-3" style={edge('moq_per_style')}>
          <Head k="moq_per_style" title={t('sec.terms')} sub={t('help.terms')} />
          <div className="grid gap-3 mt-3 sm:grid-cols-3">
            <label className="f"><span>{t('field.moq_style')}</span><input className="input" name="moq_style" inputMode="numeric" defaultValue={d.moq_per_style || ''} /></label>
            <label className="f"><span>{t('field.moq_colour')}</span><input className="input" name="moq_colour" inputMode="numeric" defaultValue={d.moq_per_colour || ''} /></label>
            <label className="f"><span>{t('field.capacity')}</span><select className="input" name="capacity" defaultValue={d.capacity || ''}><option value="">{t('notSaid')}</option>{CAPACITY_BANDS.map((x) => <option key={x} value={x}>{t(`cap.${x}` as never)}</option>)}</select></label>
            <label className="f"><span>{t('field.dev_days')}</span><input className="input" name="dev_days" inputMode="numeric" defaultValue={d.dev_lead_days || ''} /></label>
            <label className="f"><span>{t('field.bulk_days')}</span><input className="input" name="bulk_days" inputMode="numeric" defaultValue={d.bulk_lead_days || ''} /></label>
            <label className="f"><span>{t('field.ports')}</span><input className="input" name="ports" maxLength={300} placeholder="Cat Lai, Hai Phong" defaultValue={(d.ports || []).join(', ')} /></label>
          </div>
          <div className="small" style={{ fontWeight: 500 }}>{t('field.incoterms')}</div>
          <div className="flex gap-2 flex-wrap mt-1">{INCOTERMS.map((c) => box('inco', c, c, has(d.incoterms, c)))}</div>
          <div className="small mt-4" style={{ fontWeight: 500 }}>{t('field.markets')}</div>
          <div className="flex gap-2 flex-wrap mt-1">{[...new Set([...MARKETS, ...(d.markets || [])])].map((c) => box('market', c, countryName(c, locale), has(d.markets, c)))}</div>
        </section>

        <section className="card mt-3" style={edge('certifications')}>
          <Head k="certifications" title={t('sec.certs')} sub={t('help.certs')} />
          <div className="grid gap-2 mt-3 sm:grid-cols-2">
            {CERTIFICATIONS.map((c) => {
              const cur = certs.get(c), fromEsg = esg.get(c);
              return (
                <div key={c} className="flex items-center gap-2 flex-wrap">
                  <label className="pill" style={{ cursor: 'pointer', padding: '5px 9px' }}><input type="checkbox" name="cert" value={c} defaultChecked={!!cur || !!fromEsg} style={{ marginRight: 6 }} />{CERT_NAMES[c]}</label>
                  {fromEsg ? <>
                    <input type="hidden" name={`cert_src_${c}`} value="esg" />
                    <input type="hidden" name={`cert_until_${c}`} value={fromEsg.valid_until || ''} />
                    <span className="pill ok">{t('certEsg')}{fromEsg.valid_until ? ` · ${fromEsg.valid_until}` : ''}</span>
                  </> : <label className="small muted flex items-center gap-1">{t('validUntil')}<input className="input" type="date" name={`cert_until_${c}`} defaultValue={cur?.valid_until || ''} style={{ width: 150, padding: '3px 6px' }} /></label>}
                </div>
              );
            })}
          </div>
        </section>

        <section className="card mt-3" style={edge('wants')}>
          <Head k="wants" title={t('sec.wants')} sub={t('help.wants')} />
          <div className="flex gap-2 flex-wrap mt-3">{CATEGORIES.map((c) => box('want_cat', c, t(`cat.${c}` as never), has(d.wants?.categories, c)))}</div>
          <div className="grid gap-3 mt-3 sm:grid-cols-[220px_1fr]">
            <label className="f"><span>{t('field.want_min')}</span><input className="input" name="want_min" inputMode="numeric" defaultValue={d.wants?.min_order_usd || ''} /></label>
            <label className="f"><span>{t('field.want_note')}</span><textarea className="input" name="want_note" rows={2} maxLength={400} defaultValue={d.wants?.note || ''} /></label>
          </div>
        </section>

        <section className="card mt-3">
          <p className="small">{t('publishNote')}</p>
          <div className="flex flex-wrap gap-2 mt-3">
            <SubmitButton className="btn" name="intent" value="save">{t('save')}</SubmitButton>
            {canPublish && <SubmitButton className="btn primary" name="intent" value="publish">{row?.status === 'listed' ? t('republish') : t('publish')}</SubmitButton>}
          </div>
        </section>
        </fieldset>
      </form>

      {canEdit && row && (row.status === 'listed' || row.status === 'review') && (
        <form action={saveNetwork} className="card mt-3">
          <input type="hidden" name="slug" value={slug} />
          <p className="small">{t('withdrawNote')}</p>
          <SubmitButton className="btn sm red mt-2" name="intent" value="withdraw">{t('withdraw')}</SubmitButton>
        </form>
      )}
    </div>
  );
}
