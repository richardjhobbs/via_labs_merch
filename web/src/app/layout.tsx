import type { Metadata } from 'next';
import { NextIntlClientProvider } from 'next-intl';
import { getLocale, getMessages } from 'next-intl/server';
import { cookies, headers } from 'next/headers';
import { Suspense } from 'react';
import { NavProgress } from '@/components/nav-progress';
import './globals.css';

export const metadata: Metadata = {
  title: 'VIA Merch',
  description: 'An agent for every merchandiser. VIA Labs.',
  robots: { index: false, follow: false },
  icons: { icon: [{ url: '/favicon.ico' }, { url: '/favicon.svg', type: 'image/svg+xml' }, { url: '/icon-32.png', sizes: '32x32', type: 'image/png' }, { url: '/icon-512.png', sizes: '512x512', type: 'image/png' }], apple: '/icon-180.png' },
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const locale = await getLocale();
  const messages = await getMessages();
  // a workspace page in night view: the dark background is on <html> from the first byte, so a full load never
  // shows a white screen while the workspace layout is still reading (the theme itself sits on .ws further down)
  const where = (await headers()).get('x-merch-ws');
  const tv = where ? (await cookies()).get('merch_theme')?.value : undefined;
  const pre = tv === 'dark' || tv === 'system' ? `${where === 'console' ? 'console-' : ''}${tv}` : undefined;
  return (
    <html lang={locale} data-ws-pre={pre}>
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=Roboto:wght@400;500;700&family=STIX+Two+Text:wght@400&family=Noto+Sans+Bengali:wght@400;500;600&family=Noto+Sans+Devanagari:wght@400;500;600&family=JetBrains+Mono:wght@400;500&display=swap" />
      </head>
      <body>
        <Suspense fallback={null}><NavProgress /></Suspense>
        <NextIntlClientProvider locale={locale} messages={messages}>{children}</NextIntlClientProvider>
      </body>
    </html>
  );
}
