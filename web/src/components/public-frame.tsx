import Link from 'next/link';
import { getTranslations } from 'next-intl/server';
import { Logo } from '@/components/logo';
import { LangSwitch } from '@/components/lang-switch';

// The public pages' shared frame (landing, /trust, /privacy, /terms, /login): the sticky bar and the dark footer.
// Styles are the .lp rules in globals.css, so the page's <main> carries className="lp".
export async function PublicNav({ signedIn = false, home = false, children }: { signedIn?: boolean; home?: boolean; children?: React.ReactNode }) {
  const t = await getTranslations();
  return (
    <header className="lp-nav">
      <div className="lp-wrap lp-nav-in">
        <Link href="/" aria-label="VIA Merch"><Logo merch h={40} /></Link>
        {children && <nav className="lp-links">{children}</nav>}
        <div className="lp-nav-r">
          <LangSwitch />
          <Link className="lp-signin" href={signedIn ? '/app' : '/login'}>{signedIn ? t('nav.day') : t('landing.login')}</Link>
          <a className="lp-btn primary lp-nav-cta" href={home ? '#request' : '/#request'}>{t('landing.cta')}</a>
        </div>
      </div>
    </header>
  );
}

// `band` wraps the footer in its own dark band; the landing page leaves it off because its request section is already dark.
export async function PublicFoot({ signedIn = false, band = false }: { signedIn?: boolean; band?: boolean }) {
  const t = await getTranslations();
  const foot = (
    <footer className="lp-wrap lp-foot">
      <Link href="/" aria-label="VIA Merch"><Logo merch h={36} tone="white" /></Link>
      <nav>
        <Link href="/trust">{t('landing.trust.footer')}</Link>
        <Link href="/privacy">{t('legal.privacyLink')}</Link>
        <Link href="/terms">{t('legal.termsLink')}</Link>
        <Link href={signedIn ? '/app' : '/login'}>{signedIn ? t('nav.day') : t('landing.login')}</Link>
      </nav>
      <span className="lp-copy">© VIA Labs Pte Ltd · <a href="https://getvia.xyz" target="_blank" rel="noopener">getvia.xyz</a></span>
    </footer>
  );
  return band ? <div className="lp-dark lp-footband">{foot}</div> : foot;
}
