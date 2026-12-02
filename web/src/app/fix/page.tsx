// merch.getvia.xyz/fix: drop in a WIP and a factory chat, get back what is late and the chasers to send.
// Free and public; the upload is the lead. Files are read in the browser; see lib/fixer/ for the rest.
import Link from 'next/link';
import { Logo } from '@/components/logo';
import { fixLocale, fixT } from '@/lib/fixer/locale';
import { Fixer } from './fixer';
import { FixLang } from './fix-lang';

export default async function FixPage() {
  const locale = await fixLocale();
  const t = await fixT(locale);
  return (
    <main className="max-w-4xl mx-auto px-4 sm:px-6 pb-16">
      <header className="flex items-center justify-between py-4 gap-3">
        <Link href="/" aria-label="VIA Merch"><Logo merch h={44} /></Link>
        <FixLang />
      </header>
      <h1 className="mt-6" style={{ fontSize: 'clamp(26px, 5vw, 38px)', lineHeight: 1.12, letterSpacing: '-0.02em', maxWidth: '24ch' }}>{t('headline')}</h1>
      <p className="mt-4" style={{ fontSize: 16, color: 'var(--fg2)', maxWidth: '60ch' }}>{t('sub')}</p>
      <Fixer locale={locale} />
    </main>
  );
}
