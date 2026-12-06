import { getTranslations } from 'next-intl/server';
import { PublicNav, PublicFoot } from '@/components/public-frame';

// Shared frame for /privacy and /terms. The legal text is English and governs; the frame and the
// notice saying so are translated. Keep every statement in step with what the code does.
export type LegalSection = { h: string; p: (string | string[])[] };

export async function LegalPage({ kind, updated, sections }: { kind: 'privacy' | 'terms'; updated: string; sections: LegalSection[] }) {
  const t = await getTranslations('legal');
  return (
    <main className="lp min-h-screen">
      <PublicNav />
      <article className="lp-wrap lp-doc">
        <header className="lp-doc-hd">
          <h1>{t(`${kind}Title`)}</h1>
          <p className="lp-doc-meta">{t('updated', { date: updated })}</p>
          <p className="notice mt-5" lang="en">{t('englishGoverns')}</p>
        </header>
        <div lang="en">
          {sections.map((s) => (
            <section key={s.h} className="lp-doc-sec">
              <h2>{s.h}</h2>
              <div>
                {s.p.map((x, i) => Array.isArray(x)
                  ? <ul key={i}>{x.map((li) => <li key={li}>{li}</li>)}</ul>
                  : <p key={i}>{x}</p>)}
              </div>
            </section>
          ))}
        </div>
        <p className="lp-doc-meta lp-doc-end">{t('contact')} <a href="mailto:contact@getvia.xyz">contact@getvia.xyz</a></p>
      </article>
      <PublicFoot band />
    </main>
  );
}
