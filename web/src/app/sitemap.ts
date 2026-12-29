import type { MetadataRoute } from 'next';

const SITE = process.env.NEXT_PUBLIC_APP_URL || 'https://merch.getvia.xyz';

export default function sitemap(): MetadataRoute.Sitemap {
  return ['', '/fix', '/trust', '/privacy', '/terms'].map((p) => ({ url: `${SITE}${p}`, changeFrequency: p === '' || p === '/fix' ? 'weekly' : 'monthly', priority: p === '' ? 1 : p === '/fix' ? 0.8 : 0.4 }));
}
