import Link from 'next/link';
import { getLocale, getTranslations } from 'next-intl/server';
import { currentUser } from '@/lib/supabase/server';
import { JoinNetworkForm } from './join-network-form';
import { RequestAccessForm } from './request-access-form';
import { LandingAgents } from './landing-agents';
import { LandingVideo } from './landing-video';
import { PublicNav, PublicFoot } from '@/components/public-frame';
import { Switchboard, ConnectorBanner } from '@/components/switchboard';

// Line icons for the four points and the three confidentiality statements (24 px grid, 1.6 stroke).
const ICONS: Record<string, React.ReactNode> = {
  ontop: <><rect x="3" y="4" width="18" height="6" rx="1.5" /><rect x="3" y="14" width="18" height="6" rx="1.5" /><path d="M12 10v4" /></>,
  authority: <><path d="M4 7h10M18 7h2M4 17h2M10 17h10" /><circle cx="16" cy="7" r="2" /><circle cx="8" cy="17" r="2" /></>,
  ledger: <><path d="M6 3h9l4 4v14H6z" /><path d="M15 3v4h4M9 12h7M9 16h5" /></>,
  a2a: <><circle cx="6" cy="12" r="3" /><circle cx="18" cy="12" r="3" /><path d="M9 12h6M13 10l2 2-2 2" /></>,
  p1: <><rect x="5" y="10" width="14" height="10" rx="2" /><path d="M8 10V7a4 4 0 0 1 8 0v3" /></>,
  p2: <><circle cx="12" cy="12" r="8.5" /><path d="M12 7.5V12l3 2" /></>,
  p3: <><path d="M12 3l7 3v5c0 4.5-3 8-7 10-4-2-7-5.5-7-10V6z" /><path d="M9 12l2 2 4-4" /></>,
};
const Icon = ({ k }: { k: string }) => <svg className="lp-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{ICONS[k]}</svg>;

// The hero's sample of the approval queue: three of the switchboard scenes, two waiting for the person and one already approved.
const QUEUE: [string, 'wait' | 'sent', string[]][] = [['e4', 'wait', ['topo.png', 'gmail.svg']], ['e7', 'wait', ['sedex.png', 'outlook.png']], ['e6', 'sent', ['sap.svg', 'whatsapp.svg']]];

export default async function Landing({ searchParams }: { searchParams: Promise<{ name?: string; email?: string; company?: string }> }) {
  const [t, user, locale, sp] = await Promise.all([getTranslations(), currentUser(), getLocale(), searchParams]);
  // the WIP fixer's "Run this every morning" button arrives here with the visitor's details filled in
  const prefill = { name: (sp.name || '').slice(0, 80), email: (sp.email || '').slice(0, 120), company: (sp.company || '').slice(0, 120) };
  return (
    <main className="lp min-h-screen">
      <PublicNav signedIn={!!user} home>
        <a href="#video">{t('landing.video.title')}</a>
        <a href="#works-with">{t('landing.worksWith')}</a>
        <a href="#agents">{t('landing.agents.kicker')}</a>
        <a href="#trust">{t('landing.trust.kicker')}</a>
        <a href="#join">{t('landing.join.nav')}</a>
      </PublicNav>

      <section className="lp-wrap lp-hero">
        <div>
          <div className="lp-kicker">{t('landing.kicker')}</div>
          <h1>{t('app.tagline')}</h1>
          <p className="lp-lede">{t('landing.lede')}</p>
          <div className="lp-cta">
            <a className="lp-btn primary" href="#request">{t('landing.cta')}</a>
            <a className="lp-btn" href="#video">{t('landing.video.title')}</a>
          </div>
          <a className="lp-join-hero" href="#join"><span>{t('landing.join.hero')}</span><b>{t('landing.join.heroLink')}</b></a>
        </div>
        <div className="lp-stage" aria-hidden="true">
          <div className="lp-queue">
            <div className="lp-queue-hd"><b>{t('queue.title')}</b><span className="pill">{t('common.demoData')}</span></div>
            {QUEUE.map(([e, st, logos]) => (
              <div key={e} className="lp-q">
                <div className="lp-q-top">
                  <span className="lp-logos">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    {logos.map((l) => <img key={l} src={`/brands/${l}`} alt="" width={14} height={14} />)}
                  </span>
                  <span className={'pill ' + (st === 'wait' ? 'warn' : 'ok')}>{t(`switchboard.status.${st}`)}</span>
                </div>
                <p>{t(`switchboard.events.${e}`)}</p>
                {st === 'wait' && <div className="lp-q-act"><span className="btn sm primary">{t('queue.approve')}</span><span className="btn sm">{t('queue.edit')}</span></div>}
              </div>
            ))}
          </div>
        </div>
      </section>

      <section id="video" className="lp-wide lp-sec">
        {/* Captions in every locale (public/video/via-merch-intro.<locale>.vtt); the page's language is on by default. Keyed on locale so a language change reloads the tracks. */}
        <LandingVideo key={locale} locale={locale} />
        <div className="lp-video-cap"><b>{t('landing.video.title')}</b><span>{t('landing.video.note')}</span></div>
      </section>

      <section className="lp-wrap lp-sec">
        <ul className="lp-points">
          {(['ontop', 'authority', 'ledger', 'a2a'] as const).map((k, i) => (
            <li key={k}><div className="lp-points-hd"><Icon k={k} /><span className="mono">0{i + 1}</span></div><p>{t(`landing.points.${k}`)}</p></li>
          ))}
        </ul>
      </section>

      <section id="works-with" className="lp-wrap lp-sec">
        <div className="lp-head">
          <div className="lp-kicker">{t('landing.worksWith')}</div>
          <h2>{t('switchboard.title')}</h2>
          <p>{t('switchboard.lede')}</p>
        </div>
        <Switchboard />
        <ConnectorBanner label={t('landing.worksWith')} />
        <p className="muted small mt-2">{t('switchboard.note')}</p>
      </section>

      <section id="agents" className="lp-wrap lp-sec">
        <div className="lp-head center">
          <div className="lp-kicker">{t('landing.agents.kicker')}</div>
          <h2>{t('landing.agents.title')}</h2>
        </div>
        <LandingAgents />
      </section>

      <section id="trust" className="lp-wrap lp-sec lp-two">
        <div className="lp-head">
          <div className="lp-kicker">{t('landing.trust.kicker')}</div>
          <h2>{t('landing.trust.title')}</h2>
          <Link href="/trust" className="lp-btn mt-6">{t('landing.trust.link')}</Link>
        </div>
        <ul className="lp-list">
          {(['p1', 'p2', 'p3'] as const).map((k) => <li key={k}><Icon k={k} /><p>{t(`landing.trust.${k}`)}</p></li>)}
        </ul>
      </section>

      <section id="network" className="lp-wrap lp-sec lp-two">
        <div className="lp-head">
          <div className="lp-kicker">{t('landing.network.kicker')}</div>
          <h2>{t('landing.network.title')}</h2>
        </div>
        <div className="lp-net">
          <p>{t('landing.network.body')}</p>
          <p className="muted small mt-4">{t('landing.network.note')}</p>
        </div>
      </section>

      <section id="join" className="lp-join">
        <div className="lp-wrap lp-two">
          <div>
            <div className="lp-kicker">{t('landing.join.kicker')}</div>
            <h2>{t('landing.join.titleA')} <span>{t('landing.join.titleB')}</span></h2>
            <p className="lp-join-lede">{t('landing.join.intro')}</p>
            <ol className="lp-join-steps">
              {(['s1', 's2', 's3'] as const).map((k, i) => (
                <li key={k}><span className="mono">0{i + 1}</span><div><b>{t(`landing.join.${k}h`)}</b><p>{t(`landing.join.${k}`)}</p></div></li>
              ))}
            </ol>
            <p className="lp-join-note">{t('landing.join.private')}</p>
          </div>
          <div className="lp-join-card">
            <div className="lp-join-card-hd"><span className="mono">{t('landing.join.cardKicker')}</span><b>{t('landing.join.cardTitle')}</b></div>
            <JoinNetworkForm />
          </div>
        </div>
      </section>

      <section id="about" className="lp-wrap lp-sec lp-two lp-about">
        <div className="lp-head">
          <div className="lp-kicker">{t('landing.about.kicker')}</div>
          <h2>{t('landing.about.title')}</h2>
        </div>
        <div>
          <p>{t('landing.about.body')}</p>
          <a href="https://getvia.xyz" target="_blank" rel="noopener" className="lp-btn mt-6">{t('landing.about.link')}</a>
        </div>
      </section>

      <section id="request" className="lp-dark">
        <span id="request-access" />
        <div className="lp-wrap lp-two lp-request">
          <div className="lp-head">
            <h2>{t('landing.request.title')}</h2>
            <p>{t('landing.request.intro')}</p>
            <ul className="lp-kinds">{(['buying_office', 'brand', 'factory', 'trading', 'retailer'] as const).map((k) => <li key={k}>{t(`landing.kinds.${k}`)}</li>)}</ul>
          </div>
          <div className="lp-form"><RequestAccessForm prefill={prefill} /></div>
        </div>
        <PublicFoot signedIn={!!user} />
      </section>
    </main>
  );
}
