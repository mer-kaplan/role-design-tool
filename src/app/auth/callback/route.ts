import { NextResponse, type NextRequest } from 'next/server';
import { createSupabaseServerClient } from '@/lib/supabase/server';

/**
 * GET /auth/callback
 *
 * Where the link in the login email lands.
 *
 * Supabase Auth always generates a 6-digit code AND a magic link for the same
 * sign-in attempt. Editing the email template to show the code requires custom
 * SMTP, so on a stock project the email contains only the link — which arrives
 * here carrying a one-time `code` that we exchange for a session.
 *
 * This route and the 6-digit form on /login are two doors into the same house.
 * Once custom SMTP is configured and the template prints `{{ .Token }}`, the
 * code entry starts working too; nothing here needs to change.
 */
export async function GET(request: NextRequest) {
  const { searchParams, origin } = request.nextUrl;
  const code = searchParams.get('code');
  const next = searchParams.get('next') ?? '/dashboard';

  // Supabase reports link failures (expired, already used) as query params.
  const errorDescription = searchParams.get('error_description');
  if (errorDescription) {
    return NextResponse.redirect(
      `${origin}/login?error=${encodeURIComponent(errorDescription)}`,
    );
  }

  if (!code) {
    return NextResponse.redirect(
      `${origin}/login?error=${encodeURIComponent('That sign-in link was missing its code. Please request a new one.')}`,
    );
  }

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.auth.exchangeCodeForSession(code);

  if (error) {
    return NextResponse.redirect(`${origin}/login?error=${encodeURIComponent(error.message)}`);
  }

  // `next` is attacker-controllable, so only allow same-origin relative paths.
  const safeNext = next.startsWith('/') && !next.startsWith('//') ? next : '/dashboard';
  return NextResponse.redirect(`${origin}${safeNext}`);
}
