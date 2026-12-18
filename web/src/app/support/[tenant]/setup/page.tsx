// The set-up guide: for the people who run the account (owners and managers) only. One text, lib/setup-guide.ts,
// which the company's agent also answers from (get_setup). Each section says what the area is for, who may
// change it, the steps, what happens then, and links to the page in the workspace.
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getTranslations, getLocale } from 'next-intl/server';
import { supabaseServer } from '@/lib/supabase/server';
import { supportMe, supportBase } from '@/lib/helpdesk/desk';
import { guideFor } from '@/lib/setup-guide';

export default async function SetupGuide({ params }: { params: Promise<{ tenant: string }> }) {
  const { tenant: slug } = await params;
  const me = await supportMe(slug);
  if (!['owner', 'manager'].includes(me.membership.role)) notFound();
  const [t, locale, sb] = await Promise.all([getTranslations('help.setup'), getLocale(), supabaseServer()]);
  const [{ data: agent }, { data: tn }] = await Promise.all([
    sb.from('agents').select('name').eq('tenant_id', me.tenant.id).eq('layer', 'manager').eq('scope_kind', 'tenant').limit(1).maybeSingle(),
    sb.from('tenants').select('settings').eq('id', me.tenant.id).single(),
  ]);
  const s = (tn?.settings || {}) as { tracks?: { development?: boolean }; addons?: { esg?: boolean }; features?: { network_profile?: boolean } };
  const has = { development: !!s.tracks?.development, esg: !!s.addons?.esg, network: !!s.features?.network_profile };
  const name = (agent?.name as string) || '';
  const guide = guideFor(locale, name);
  // into the workspace without a second code; the #anchor rides along after the redirect
  const ws = (path: string) => { const [p, hash] = `/app/${slug}${path}`.split('#'); return `${supportBase() ? `/auth/handoff?to=${encodeURIComponent(p)}` : p}${hash ? `#${hash}` : ''}`; };
  return (
    <div>
      <Link href={`/support/${slug}`} className="small">← {t('back')}</Link>
      <div className="flex flex-wrap items-baseline gap-x-3 mt-2"><h1>{t('title')}</h1><span className="muted small">{me.tenant.name}</span></div>
      <p className="muted small mt-2" style={{ maxWidth: '64ch' }}>{t('sub')}</p>

      <div className="card mt-4" style={{ borderColor: 'var(--accent)' }}>
        <h2 style={{ fontSize: 16 }}>{t('askTitle', { agent: name })}</h2>
        <p className="mt-2" style={{ color: 'var(--fg2)' }}>{t('askBody', { agent: name })}</p>
        <ul className="mt-3 grid gap-1 small">{(['ask1', 'ask2', 'ask3', 'ask4'] as const).map((k) => <li key={k} className="flex gap-2"><span style={{ color: 'var(--accent)' }}>→</span><span>{t(k, { agent: name })}</span></li>)}</ul>
        <p className="muted small mt-3">{t('askNote', { agent: name })}</p>
        <a className="btn primary sm mt-3" href={ws('')}>{t('askOpen')}</a>
      </div>

      <nav className="card mt-4 small"><b>{t('contents')}</b>
        <ol className="mt-2 grid gap-1" style={{ paddingLeft: 18, listStyle: 'decimal' }}>{guide.map((g) => <li key={g.id}><a href={`#${g.id}`}>{g.title}</a></li>)}</ol>
      </nav>

      {guide.map((g, i) => { const off = !!g.needs && !has[g.needs]; return (
        <section key={g.id} id={g.id} className="card mt-4" style={{ scrollMarginTop: 16 }}>
          <div className="flex flex-wrap items-baseline gap-2"><h2 style={{ fontSize: 16 }}>{i + 1}. {g.title}</h2>{off && <span className="pill warn">{t('onRequest')}</span>}</div>
          <p className="mt-2">{g.what}</p>
          <div className="small mt-3"><b>{t('who')}</b> <span style={{ color: 'var(--fg2)' }}>{g.who}</span></div>
          <div className="small mt-3"><b>{t('steps')}</b></div>
          <ol className="mt-1 grid gap-1 small" style={{ paddingLeft: 18, listStyle: 'decimal', color: 'var(--fg2)' }}>{g.steps.map((x, k) => <li key={k}>{x}</li>)}</ol>
          <div className="small mt-3"><b>{t('outcome')}</b> <span style={{ color: 'var(--fg2)' }}>{g.outcome}</span></div>
          <div className="mt-3 flex gap-2 flex-wrap">{off ? <Link className="btn sm" href={`/support/${slug}`}>{t('askVia')}</Link> : <a className="btn sm" href={ws(g.path)}>{t('open')}</a>}</div>
        </section>); })}

      <p className="muted small mt-6">{t('foot')}</p>
    </div>
  );
}
