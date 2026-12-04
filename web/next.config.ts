import type { NextConfig } from 'next';
import createNextIntlPlugin from 'next-intl/plugin';
import { withBotId } from 'botid/next/config';

const withNextIntl = createNextIntlPlugin('./src/i18n/request.ts');

const nextConfig: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  // When this build started: lib/helpdesk/shipped.ts treats a merge recorded before it as included in the build.
  env: { MERCH_BUILD_AT: new Date().toISOString(), MERCH_BUILD_SHA: process.env.VERCEL_GIT_COMMIT_SHA || '' },
  // staleTimes.dynamic: a page visited in the last 30 seconds opens from the browser's router cache when you flick back
  // to it; any server action, sign-in change or router.refresh() clears that cache, so edits still show at once.
  experimental: { serverActions: { bodySizeLimit: '4.4mb' }, staleTimes: { dynamic: 30 } },
  headers: async () => [{ source: '/(.*)', headers: [
    { key: 'X-Frame-Options', value: 'DENY' },
    { key: 'X-Content-Type-Options', value: 'nosniff' },
    { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  ] }],
};

// BotID (Basic, free on every plan) guards the WIP fixer's run route; see src/instrumentation-client.ts.
export default withBotId(withNextIntl(nextConfig));
