import type { MetadataRoute } from 'next';

// The public pages are open to search engines; everything behind sign-in, the jobs and the signed result
// links are not for them.
const SITE = process.env.NEXT_PUBLIC_APP_URL || 'https://merch.getvia.xyz';

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [{ userAgent: '*', allow: '/', disallow: ['/app', '/admin', '/api', '/auth', '/invite', '/join', '/support', '/fix/r'] }],
    sitemap: `${SITE}/sitemap.xml`,
  };
}
