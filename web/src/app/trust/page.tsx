import { getTranslations } from 'next-intl/server';
import { PublicNav, PublicFoot } from '@/components/public-frame';

// Public confidentiality statement. Every claim here is enforced in code or policy; keep the two in step
// (supabase/migrations/0006_support_access.sql, src/lib/tenant.ts, src/lib/support.ts). The first section is the
// plain statement of the agent scopes (CLAUDE.md "Agent scopes and names", migration 0042).
export default async function Trust() {
  const t = await getTranslations('trust');
  const sections = ['isolation', 'staff', 'watch', 'support', 'desk', 'agents', 'mcp', 'partners', 'models', 'infra', 'signin', 'yours'] as const;
  return (
    <main className="lp min-h-screen">
      <PublicNav />
      <article className="lp-wrap lp-doc">
        <header className="lp-doc-hd">
          <div className="lp-kicker">{t('kicker')}</div>
          <h1>{t('title')}</h1>
          <p className="lp-lede">{t('intro')}</p>
        </header>
        <section className="lp-doc-sec">
          <h2>{t('private.title')}</h2>
          <div>
            <p>{t('private.intro')}</p>
            <p><strong>{t('private.knowsTitle')}.</strong> {t('private.knowsIntro')}</p>
            <ul>{(['platform', 'company', 'customer', 'desk'] as const).map((k) => <li key={k}>{t(`private.knows.${k}`)}</li>)}</ul>
            <p>{t('private.market')}</p>
            <p>{t('private.network')}</p>
            <p><strong>{t('private.neverTitle')}.</strong></p>
            <ul>{(['share', 'learn', 'send', 'bank', 'scope'] as const).map((k) => <li key={k}>{t(`private.never.${k}`)}</li>)}</ul>
            <p><strong>{t('private.controlTitle')}.</strong> {t('private.control')}</p>
          </div>
        </section>
        {sections.map((k) => (
          <section key={k} className="lp-doc-sec">
            <h2>{t(`${k}.title`)}</h2>
            <div><p>{t(`${k}.body`)}</p></div>
          </section>
        ))}
        <p className="lp-doc-meta lp-doc-end">{t('updated')} · {t('contact')} <a href="mailto:contact@getvia.xyz">contact@getvia.xyz</a></p>
      </article>
      <PublicFoot band />
    </main>
  );
}
