import type { NextConfig } from 'next';
import createNextIntlPlugin from 'next-intl/plugin';
import { withBotId } from 'botid/next/config';

const withNextIntl = createNextIntlPlugin('./src/i18n/request.ts');

const nextConfig: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  // When this build started: lib/helpdesk/shipped.ts treats a merge recorded before it as included in the build.
  env: { MERCH_BUILD_AT: new Date().toISOString(), MERCH_BUILD_SHA: process.env.VERCEL_GIT_COMMIT_SHA || '' },
  // No staleTimes for dynamic pages: a cached workspace page could outlive a sign-out or account switch in another tab.
  // pdfkit reads its own data files and the Noto fonts from disk (lib/pack-pdf.ts): keep it out of the bundle
  // and ship the fonts with the route that writes the pack's draft.
  serverExternalPackages: ['pdfkit'],
  // pdfkit loads its Helvetica data from js/standard-fonts whenever a document is created; the tracer does not follow
  // that read, so the folder is named here too (found 10 Dec 2026: the pack PDF failed in production without it).
  outputFileTracingIncludes: { '/app/*/styles/*/pack': ['./assets/fonts/*', './node_modules/pdfkit/js/standard-fonts/Helvetica*'], '/app/*/styles/*/samples/*': ['./assets/fonts/*', './node_modules/pdfkit/js/standard-fonts/Helvetica*'] },
  experimental: { serverActions: { bodySizeLimit: '4.4mb' } },
  headers: async () => [{ source: '/(.*)', headers: [
    { key: 'X-Frame-Options', value: 'DENY' },
    { key: 'X-Content-Type-Options', value: 'nosniff' },
    { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  ] }],
};

// BotID (Basic, free on every plan) guards the WIP fixer's run route; see src/instrumentation-client.ts.
export default withBotId(withNextIntl(nextConfig));
