import { createServerClient } from '@supabase/ssr';
import { NextResponse, type NextRequest } from 'next/server';
import { publicEnv } from '@/lib/env';

/**
 * Runs before every matched request.
 *
 * Two jobs:
 *  1. Refresh the Supabase auth session cookie so a signed-in user doesn't get
 *     logged out mid-interview.
 *  2. Gate the app: signed-out users get bounced to /login, signed-in users
 *     get bounced off /login.
 *
 * (In Next.js 16 this file convention is called `proxy`; it was previously
 * called `middleware`.)
 */
export default async function proxy(request: NextRequest) {
  let response = NextResponse.next({ request });

  const supabase = createServerClient(publicEnv.supabaseUrl, publicEnv.supabaseAnonKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet) {
        for (const { name, value } of cookiesToSet) {
          request.cookies.set(name, value);
        }
        response = NextResponse.next({ request });
        for (const { name, value, options } of cookiesToSet) {
          response.cookies.set(name, value, options);
        }
      },
    },
  });

  // Do not remove: this call is what refreshes the session token.
  const {
    data: { user },
  } = await supabase.auth.getUser();

  const { pathname } = request.nextUrl;
  const isLoginPage = pathname.startsWith('/login');
  // The magic-link callback must stay reachable while signed out — it is what
  // creates the session in the first place.
  const isAuthCallback = pathname.startsWith('/auth');
  const isPublicApi = pathname.startsWith('/api/auth');
  const isPublic = isLoginPage || isAuthCallback || isPublicApi;

  if (!user && !isPublic) {
    // API callers get JSON. Redirecting them to an HTML login page would make
    // `fetch` follow the redirect and then fail inside `res.json()` with a
    // parse error, hiding the real cause — an expired session — behind
    // "Unexpected token <".
    if (pathname.startsWith('/api/')) {
      return NextResponse.json(
        { error: 'Your session has expired. Please sign in again.' },
        { status: 401 },
      );
    }

    const url = request.nextUrl.clone();
    url.pathname = '/login';
    url.searchParams.set('next', pathname);
    return NextResponse.redirect(url);
  }

  if (user && isLoginPage) {
    const url = request.nextUrl.clone();
    url.pathname = '/dashboard';
    url.search = '';
    return NextResponse.redirect(url);
  }

  return response;
}

export const config = {
  matcher: [
    /*
     * Everything except Next.js internals and static assets.
     */
    '/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)',
  ],
};
