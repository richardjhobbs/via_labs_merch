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
  experimental: { serverActions: { bodySizeLimit: '4.4mb' } },
  headers: async () => [{ source: '/(.*)', headers: [
    { key: 'X-Frame-Options', value: 'DENY' },
    { key: 'X-Content-Type-Options', value: 'nosniff' },
    { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  ] }],
};

// BotID (Basic, free on every plan) guards the WIP fixer's run route; see src/instrumentation-client.ts.
export default withBotId(withNextIntl(nextConfig));
