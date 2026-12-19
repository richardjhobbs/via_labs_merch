// The company's public profile on the VIA network (docs/public-agent.md, Stage A; CLAUDE.md "Public scope").
// Owners and managers hand the agent their company profile file or website; the agent drafts the profile, the page
// shows it as buyers will see it with what the material did not say, and the person corrects and publishes it.
// The profile then sits at app.getvia.xyz/makers/<slug> and is found by buyer agents through the VIA network MCP.
// Nothing here reads orders, styles, parties or prices.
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
import { loadAccount, loadNetworkRow, prefill, kindCanPublish, networkConfigured, esgCertificates, type Draft } from '@/lib/network/profile-db';
import {
  CATEGORIES, PROCESSES, MATERIALS, SEGMENTS, PRICE_TIERS, CAPACITY_BANDS, HEADCOUNT_BANDS, INCOTERMS, CERTIFICATIONS, CERT_NAMES, MAKER_TYPES, STALE_DAYS,
} from '@/lib/network/maker-profile';
import { FoldGroup } from '@/components/fold-group';
import { loadIdentity } from '@/lib/network/identity';
import { saveNetwork, readForProfile } from './network-actions';

const MARKETS = ['US', 'CA', 'GB', 'DE', 'FR', 'NL', 'BE', 'ES', 'IT', 'SE', 'DK', 'NO', 'PL', 'JP', 'KR', 'CN', 'HK', 'AU', 'NZ', 'AE', 'SA', 'IN', 'SG', 'BR', 'MX'];
const MSGS = ['saved', 'listed', 'review', 'blocked', 'withdrawn', 'drafted', 'welcome', 'topup', 'sent_approval'];
const ERRS = ['approval', 'role', 'feature', 'kind', 'fields', 'network', 'config', 'nosource', 'toobig', 'filetype', 'site_url', 'site_unreachable', 'site_empty', 'read_model', 'read_read', 'read_not_company'];
const NEEDED = ['about', 'facilities', 'categories'] as const;

export default async function NetworkProfile({ params, searchParams }: { params: Promise<{ tenant: string }>; searchParams: Promise<{ msg?: string; err?: string; f?: string }> }) {
  const { tenant: slug } = await params;
  const { msg, err, f } = await searchParams;
  const { tenant, membership, viewingAs } = await requireTenant(slug, { network: true });
  if (!['owner', 'manager'].includes(membership.role)) notFound();
  const admin = supabaseAdmin();
  const [{ data: tn }, [row, ident, acct], t, locale] = await Promise.all([
    admin.from('tenants').select('settings, kind, name').eq('id', tenant.id).single(),
    loadNetworkRow(tenant.id).then(async (r) => { const on = !!r?.via_slug && ['listed', 'review'].includes(r.status); return [r, on ? await loadIdentity(r!.via_slug) : null, on ? await loadAccount(tenant.id, slug) : null] as const; }),
    getTranslations('network'),
    getLocale(),
  ]);
  if (!hasFeature(tn?.settings as TenantSettings, 'network_profile')) notFound();
  const canEdit = !viewingAs && membership.id !== 'admin';
  const netOnly = !!tenant.settings?.network_only;
  const direct = acct?.lane === 'direct' || netOnly;
  const canPublish = kindCanPublish(String(tn?.kind));
  // a company that joined the network directly publishes only once VIA has approved its profile
  const approval = row?.approval || 'none';
  const needsApproval = netOnly && approval !== 'approved';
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
  const label = (pre: string, list?: readonly string[]) => (list?.length ? list.map((x) => t(`${pre}.${x}` as never)).join(', ') : '');
  const hasContent = !!(d.about || d.categories?.length || d.facilities?.length);
  const missing = NEEDED.filter((k) => (k === 'about' ? !d.about || d.about.length < 20 : !(d[k] as unknown[] | undefined)?.length));
  const rows: [string, string][] = [
    [t('field.facilities'), (d.facilities || []).map((x) => [x.name, x.city, countryName(x.country, locale)].filter(Boolean).join(', ')).join(' · ')],
    [t('field.categories'), label('cat', d.categories)],
    [t('field.segments'), label('seg', d.segments)],
    [t('field.processes'), label('proc', d.processes)],
    [t('field.materials'), label('mat', d.materials)],
    [t('field.price_tier'), d.price_tier ? t(`tier.${d.price_tier}` as never) : ''],
    [t('field.moq_style'), d.moq_per_style ? d.moq_per_style.toLocaleString(locale) : ''],
    [t('field.moq_colour'), d.moq_per_colour ? d.moq_per_colour.toLocaleString(locale) : ''],
    [t('field.capacity'), d.capacity ? t(`cap.${d.capacity}` as never) : ''],
    [t('field.dev_days'), d.dev_lead_days ? String(d.dev_lead_days) : ''],
    [t('field.bulk_days'), d.bulk_lead_days ? String(d.bulk_lead_days) : ''],
    [t('field.incoterms'), (d.incoterms || []).join(', ')],
    [t('field.ports'), (d.ports || []).join(', ')],
    [t('field.markets'), (d.markets || []).map((c) => countryName(c, locale)).join(', ')],
    [t('field.certifications'), (d.certifications || []).map((c) => `${CERT_NAMES[c.code]}${c.valid_until ? ` (${c.valid_until})` : ''}${c.source === 'esg' ? ` · ${t('certEsg')}` : ''}`).join(', ')],
    [t('field.headcount'), d.headcount ? t(`head.${d.headcount}` as never) : ''],
    [t('field.founded_year'), d.founded_year ? String(d.founded_year) : ''],
    [t('field.website'), d.website || ''],
    [t('field.languages'), (d.languages || []).map((l) => languageName(l, locale)).join(', ')],
    [t('field.wants'), [label('cat', d.wants?.categories), d.wants?.min_order_usd ? `${t('field.want_min')}: ${d.wants.min_order_usd.toLocaleString(locale)}` : '', d.wants?.note || ''].filter(Boolean).join('. ')],
  ];
  const edge = (k: string) => (badFields.has(k) ? { borderColor: 'var(--crit)' } : undefined);
  const Head = ({ k, title, sub }: { k: string; title: string; sub?: string }) => (
    <div><h2 style={{ fontSize: 16 }}>{title}{badFields.has(k) && <span className="pill crit ml-2">{t('check')}</span>}</h2>{sub && <p className="muted small mt-1">{sub}</p>}</div>
  );

  return (
    <div className="max-w-[960px]">
      <div className="flex flex-wrap items-baseline gap-3">
        <h1>{t('title')}</h1>
        {!netOnly && <Link className="btn sm ml-auto" href={`/app/${slug}/settings`}>{t('back')}</Link>}
      </div>
      <p className="muted mt-2">{t('intro')}</p>
      <p className="muted small mt-1">{t('scope')}</p>

      {msg && MSGS.includes(msg) && <div className={`notice mt-3 ${msg === 'blocked' ? 'crit' : msg === 'review' ? 'warn' : ''}`}>{t(`msg.${netOnly && msg === 'drafted' ? 'draftedApproval' : msg}` as never)}</div>}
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
            {row.last_error && <div className="small" style={{ color: 'var(--crit)' }}>{t('status.lastError')}: {row.last_error}</div>}
          </div>
        )}
        {netOnly && (
          <div className="mt-3 p-3" style={{ borderRadius: 10, border: `1px solid ${approval === 'approved' ? 'var(--ok-line)' : approval === 'declined' ? 'var(--crit-line)' : 'var(--warn-line)'}`, background: approval === 'approved' ? 'var(--ok-bg)' : approval === 'declined' ? 'var(--crit-bg)' : 'var(--warn-bg)' }}>
            <div className="flex flex-wrap items-center gap-2"><b>{t('approval.title')}</b><span className={`pill ${approval === 'approved' ? 'ok' : approval === 'declined' ? 'crit' : 'warn'}`}>{t(`approval.pill.${approval}` as never)}</span></div>
            <p className="small mt-1">{approval === 'requested' ? t('approval.requested', { when: when(row?.approval_requested_at || null) })
              : approval === 'approved' ? t('approval.approved', { when: when(row?.approval_decided_at || null) })
              : approval === 'declined' ? t('approval.declined', { note: row?.approval_note || '' })
              : t('approval.none')}</p>
          </div>
        )}
        <p className="muted small mt-3">{t('status.help', { days: STALE_DAYS })}</p>
      </section>

      {ident && (
        <section className="card mt-3" id="agent">
          <h2 style={{ fontSize: 16 }}>{t('agent.title')}</h2>
          <p className="muted small mt-1">{t('agent.intro', { company: String(tn?.name || tenant.name) })}</p>
          <FoldGroup id="agentinfo" initial="agent-id" className="grid gap-2 mt-3">
            <div className="card" id="agent-id">
              <h3>{t('agent.id.title')}</h3>
              {ident.state === 'ready' ? <p className="mt-1"><b>{t('agent.id.ready', { id: ident.agentId! })}</b></p> : <p className="mt-1"><span className="pill warn">{t('agent.id.pending')}</span></p>}
              <p className="small muted mt-2">{t('agent.id.what')}</p>
              {ident.verifyUrl && <a className="btn sm mt-2" href={ident.verifyUrl} target="_blank" rel="noopener">{t('agent.id.verify')}</a>}
            </div>
            <div className="card" id="agent-wallet">
              <h3>{t('agent.wallet.title')}</h3>
              {ident.wallet && <p className="mt-1 small" style={{ fontFamily: 'var(--font-mono, monospace)', wordBreak: 'break-all' }}>{ident.wallet}</p>}
              <p className="small muted mt-2">{t('agent.wallet.what')}</p>
              {ident.walletUrl && <a className="btn sm mt-2" href={ident.walletUrl} target="_blank" rel="noopener">{t('agent.wallet.view')}</a>}
            </div>
            <div className="card" id="agent-answers">
              <h3>{t('agent.answers.title')}</h3>
              <p className="small muted mt-1">{t('agent.answers.now', { mcp: ident.mcpUrl })}</p>
              <div className="flex flex-wrap gap-2 mt-2">
                <a className="btn sm" href={ident.pageUrl} target="_blank" rel="noopener">{t('agent.answers.page')}</a>
                <a className="btn sm" href={ident.cardUrl} target="_blank" rel="noopener">{t('agent.answers.card')}</a>
              </div>
            </div>
            <div className="card" id="agent-briefs">
              <h3>{t('agent.briefs.title')}</h3>
              <p className="small muted mt-1">{t('agent.briefs.what')}</p>
            </div>
            <div className="card" id="agent-pay">
              <h3>{t('agent.pay.title')}</h3>
              {direct ? <>
                {acct && <p className="mt-1">{t('agent.pay.balance')}: <b>{acct.balance_usdc.toLocaleString(locale, { minimumFractionDigits: 2, maximumFractionDigits: 2 })} USD</b></p>}
                <p className="small muted mt-1">{t('agent.pay.direct')}</p>
                {acct?.topup_url && canEdit && <a className="btn primary sm mt-2" href={acct.topup_url}>{t('agent.pay.topup')}</a>}
                {acct?.history.length ? <ul className="small mt-3" style={{ paddingLeft: 18, listStyle: 'disc' }}>{acct.history.map((h, i) => <li key={i}>{when(h.at)} · {t(`agent.pay.kind.${['grant', 'topup', 'deduction', 'refund'].includes(h.type) ? h.type : 'topup'}` as never)} · {h.amount_usdc > 0 ? '+' : ''}{h.amount_usdc.toFixed(2)} USD</li>)}</ul> : null}
              </> : <p className="small muted mt-1">{t('agent.pay.what')}</p>}
            </div>
          </FoldGroup>
        </section>
      )}

      <section className="card mt-3">
        <h2 style={{ fontSize: 16 }}>{t('preview.title')}</h2>
        {!hasContent ? <p className="muted mt-2">{t('preview.empty')}</p> : (
          <div className="mt-2 grid gap-2 small">
            <div style={{ fontSize: 15 }}><b>{d.name}</b>{d.trading_name ? <span className="muted"> ({d.trading_name})</span> : null}{d.type ? <span className="pill ml-2">{t(`type.${d.type}` as never)}</span> : null}</div>
            {d.about && <p style={{ whiteSpace: 'pre-wrap' }}>{d.about}</p>}
            {rows.filter(([, v]) => v).map(([k, v]) => <div key={k} className="grid gap-2 sm:grid-cols-[200px_1fr]"><span className="muted">{k}</span><span>{v}</span></div>)}
          </div>
        )}
        {hasContent && missing.length > 0 && <div className="notice warn mt-3 small">{t('preview.missing', { fields: missing.map((k) => t(`field.${k}` as never)).join(', ') })}</div>}
        {canEdit && canPublish && hasContent && (
          <form action={saveNetwork} className="flex flex-wrap items-center gap-3 mt-3">
            <input type="hidden" name="slug" value={slug} />
            {needsApproval ? <>
              {approval !== 'requested' && <SubmitButton className="btn primary" name="intent" value="request_approval_saved">{t('approval.send')}</SubmitButton>}
              <span className="muted small">{approval === 'requested' ? t('approval.waitNote') : t('approval.sendNote')}</span>
            </> : <>
              <SubmitButton className="btn primary" name="intent" value="publish_saved">{row?.status === 'listed' ? t('republish') : t('publish')}</SubmitButton>
              <span className="muted small">{t('publishNote')}</span>
            </>}
          </form>
        )}
        {hasContent && <a className="btn sm mt-3" href="#edit">{t('preview.edit')}</a>}
      </section>

      {canEdit && (
        <form action={readForProfile} className="card mt-3" style={{ borderColor: 'var(--accent)' }}>
          <input type="hidden" name="slug" value={slug} />
          <h2 style={{ fontSize: 16 }}>{row?.read_meta ? t('build.titleAgain') : t('build.title')}</h2>
          <p className="muted small mt-1">{t('build.intro')}</p>
          <div className="grid gap-3 mt-3 sm:grid-cols-2">
            <label className="f" style={{ margin: 0 }}><span>{t('build.files')}</span><input type="file" name="file" multiple accept=".pdf,.png,.jpg,.jpeg,.webp,.xlsx,.xls,.csv" /></label>
            <label className="f" style={{ margin: 0 }}><span>{t('build.url')}</span><input className="input" name="url" maxLength={500} placeholder="https://" defaultValue={d.website || ''} /></label>
          </div>
          <label className="f mt-3"><span>{t('build.note')}</span><textarea className="input" name="note" rows={2} maxLength={1000} placeholder={t('build.notePh')} /></label>
          <div className="flex flex-wrap items-center gap-3 mt-2">
            <SubmitButton className="btn primary">{row?.read_meta ? t('build.again') : t('build.go')}</SubmitButton>
            <span className="muted small">{row?.read_meta ? t('build.replaces') : t('build.chat')}</span>
          </div>
          {row?.read_meta && <p className="small muted mt-3">{t('build.last', { sources: row.read_meta.sources.join(', '), when: when(row.read_meta.at), who: row.read_meta.by })}</p>}
          {row?.read_meta?.unclear?.length ? <div className="mt-2 small"><b>{t('build.unclear')}</b><ul className="mt-1" style={{ paddingLeft: 18, listStyle: 'disc' }}>{row.read_meta.unclear.map((x, i) => <li key={i}>{x}</li>)}</ul></div> : null}
        </form>
      )}

      <details className="mt-3" id="edit" open={badFields.size > 0 || (!hasContent && !canEdit) || (needsApproval && hasContent)}>
        <summary className="btn sm" style={{ display: 'inline-flex' }}>{t('preview.edit')}</summary>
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
          <p className="small">{needsApproval ? t('approval.sendNote') : t('publishNote')}</p>
          <div className="flex flex-wrap gap-2 mt-3">
            <SubmitButton className="btn" name="intent" value="save">{t('save')}</SubmitButton>
            {canPublish && (needsApproval
              ? (approval !== 'requested' && <SubmitButton className="btn primary" name="intent" value="request_approval">{t('approval.saveSend')}</SubmitButton>)
              : <SubmitButton className="btn primary" name="intent" value="publish">{row?.status === 'listed' ? t('republish') : t('publish')}</SubmitButton>)}
          </div>
        </section>
        </fieldset>
      </form>
      </details>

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
