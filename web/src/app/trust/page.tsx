import { getTranslations } from 'next-intl/server';
import { PublicNav, PublicFoot } from '@/components/public-frame';

// Public confidentiality statement. Every claim here is enforced in code or policy; keep the two in step
// (supabase/migrations/0006_support_access.sql, src/lib/tenant.ts, src/lib/support.ts).
export default async function Trust() {
  const t = await getTranslations('trust');
  const sections = ['isolation', 'staff', 'support', 'desk', 'agents', 'mcp', 'partners', 'models', 'infra', 'signin', 'yours'] as const;
  return (
    <main className="lp min-h-screen">
      <PublicNav />
      <article className="lp-wrap lp-doc">
        <header className="lp-doc-hd">
          <div className="lp-kicker">{t('kicker')}</div>
          <h1>{t('title')}</h1>
          <p className="lp-lede">{t('intro')}</p>
        </header>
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
