import { MetadataRoute } from 'next';
import { appBaseUrl } from '@/lib/app-url';

export default function robots(): MetadataRoute.Robots {
  const baseUrl = appBaseUrl();
  return {
    rules: {
      userAgent: '*',
      allow: '/',
      disallow: ['/admin', '/api/', '/dashboard', '/sales', '/products', '/customers', '/suppliers', '/purchases', '/expenses', '/reports', '/settings', '/day-end', '/shop-suspended', '/unauthorized', '/reset-password', '/offline'],
    },
    sitemap: `${baseUrl}/sitemap.xml`,
  };
}
