import { createServerClient } from '@supabase/ssr';
import { NextResponse, type NextRequest } from 'next/server';

export async function updateSession(request: NextRequest) {
  let supabaseResponse = NextResponse.next({
    request,
  });

  const { pathname } = request.nextUrl;

  // Pages anyone may open, signed in or not
  const publicRoutes = ['/reset-password', '/privacy', '/terms', '/offline', '/api/version'];
  // Sign-in pages: signed-in users are sent on to the dashboard
  const authRoutes = ['/login', '/forgot-password'];
  const matches = (route: string) => pathname === route || pathname.startsWith(`${route}/`);
  const isAuthRoute = authRoutes.some(matches);
  // "/" decides for itself (redirects to /login or /dashboard)
  const isPublicRoute = pathname === '/' || isAuthRoute || publicRoutes.some(matches);

  const allCookies = request.cookies.getAll();
  const hasAuthCookie = allCookies.some(
    (c) => c.name.startsWith('sb-') && c.name.endsWith('-auth-token')
  );

  // 1. Instant Fast-Path: Unauthenticated user accessing protected route -> redirect in 0ms without waiting for Supabase API
  if (!hasAuthCookie && !isPublicRoute) {
    const url = request.nextUrl.clone();
    url.pathname = '/login';
    url.searchParams.set('redirect', pathname);
    return NextResponse.redirect(url);
  }

  // 2. Instant Fast-Path: Next.js internal RSC client navigation (menu/tab clicks)
  // Server Components (getAuthUser) already perform authoritative authentication and deduplication.
  // Skipping duplicate getUser() in middleware saves 250-400ms off every single menu click!
  const isRscRequest = request.headers.get('rsc') === '1' || request.nextUrl.searchParams.has('_rsc');
  if (isRscRequest && hasAuthCookie) {
    return supabaseResponse;
  }

  // 3. For full page document requests: perform token refresh & session verification
  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) =>
            request.cookies.set(name, value)
          );
          supabaseResponse = NextResponse.next({
            request,
          });
          cookiesToSet.forEach(({ name, value, options }) =>
            supabaseResponse.cookies.set(name, value, options)
          );
        },
      },
    }
  );

  let user = null;
  try {
    const authPromise = supabase.auth.getUser();
    const timeoutPromise = new Promise<{ data: { user: null }; error: Error }>((_, reject) =>
      setTimeout(() => reject(new Error('Supabase auth check timed out')), 3500)
    );
    const result = await Promise.race([authPromise, timeoutPromise]);
    user = result?.data?.user ?? null;
  } catch (error) {
    console.warn('Middleware auth verification timed out or unreachable:', error);
    user = null;
  }

  // If user is not logged in and trying to access a protected route
  if (!user && !isPublicRoute) {
    const url = request.nextUrl.clone();
    url.pathname = '/login';
    url.searchParams.set('redirect', pathname);
    return NextResponse.redirect(url);
  }

  // If user is logged in and opens a sign-in page, redirect to dashboard.
  // (/reset-password is excluded: the recovery link signs the user in first.)
  if (user && isAuthRoute) {
    const url = request.nextUrl.clone();
    url.pathname = '/dashboard';
    return NextResponse.redirect(url);
  }

  return supabaseResponse;
}
