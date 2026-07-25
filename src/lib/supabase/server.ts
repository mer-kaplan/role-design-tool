import { createServerClient } from '@supabase/ssr';
import { cookies } from 'next/headers';
import { createClient } from '@supabase/supabase-js';
import { publicEnv, serverEnv } from '@/lib/env';

/**
 * Supabase client bound to the signed-in user's session cookie.
 *
 * Every query made through this client is subject to Row-Level Security, so it
 * physically cannot read rows the user is not entitled to. This is the default
 * client for server components and API routes.
 */
export async function createSupabaseServerClient() {
  const cookieStore = await cookies();

  return createServerClient(publicEnv.supabaseUrl, publicEnv.supabaseAnonKey, {
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet) {
        try {
          for (const { name, value, options } of cookiesToSet) {
            cookieStore.set(name, value, options);
          }
        } catch {
          // Called from a Server Component, where cookies are read-only.
          // The middleware refreshes the session, so this is safe to ignore.
        }
      },
    },
  });
}

/**
 * Supabase client using the service-role key, which BYPASSES Row-Level
 * Security.
 *
 * Only ever call this from an API route that has already established who the
 * caller is via `requireUser()`, and only for writes that legitimately need to
 * act on the user's behalf (persisting interview messages, storing briefs).
 * Never pass user-supplied ids to it without an ownership check first.
 */
export function createSupabaseAdminClient() {
  return createClient(publicEnv.supabaseUrl, serverEnv.supabaseServiceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

/** Returns the signed-in user, or null. */
export async function getUser() {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  return user;
}
