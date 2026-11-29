import { updateSession } from '@/lib/supabase/middleware';
import { type NextRequest } from 'next/server';

// Next.js 16 "proxy" (formerly middleware): refreshes the Supabase session and
// guards protected routes.
export async function proxy(request: NextRequest) {
  return await updateSession(request);
}

export const config = {
  matcher: [
    /*
     * Match all request paths except:
     * - _next/static, _next/image (build assets)
     * - PWA and crawler files: sw.js, manifest.json, robots.txt, sitemap.xml
     * - /icons/* and any static image/icon file
     */
    '/((?!_next/static|_next/image|sw\\.js|manifest\\.json|robots\\.txt|sitemap\\.xml|icons/|.*\\.(?:ico|svg|png|jpg|jpeg|gif|webp)$).*)',
  ],
};
