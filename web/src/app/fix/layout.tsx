// /fix: the public WIP fixer, in its own language (the seven app locales plus Hindi). Noto Sans Bengali and Noto Sans
// Devanagari are loaded by the root layout for every phone, and the print view uses them for the PDF.
import type { Metadata } from 'next';
import { NextIntlClientProvider } from 'next-intl';
import { fixLocale, fixMessages, fixT } from '@/lib/fixer/locale';

export async function generateMetadata(): Promise<Metadata> {
  const t = await fixT(await fixLocale());
  return { title: t('metaTitle'), description: t('metaDesc'), robots: { index: true, follow: true } };
}

export default async function FixLayout({ children }: { children: React.ReactNode }) {
  const locale = await fixLocale();
  const messages = await fixMessages(locale);
  return (
    <div lang={locale} style={{ background: 'var(--paper)', minHeight: '100vh', fontFamily: 'Inter, "Noto Sans Bengali", "Noto Sans Devanagari", "Noto Sans SC", "Noto Sans TC", "Noto Sans JP", -apple-system, "Segoe UI", sans-serif' }}>
      <NextIntlClientProvider locale={locale} messages={{ fixer: messages }}>{children}</NextIntlClientProvider>
    </div>
  );
}
