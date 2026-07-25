'use client';

import { createBrowserClient } from '@supabase/ssr';
import { publicEnv } from '@/lib/env';

/**
 * Supabase client for the browser.
 *
 * Only ever used for authentication (requesting and verifying the login code)
 * and for reading the current session. All role/interview/brief data is
 * fetched through server components and API routes, so the browser never holds
 * the interview state or the prompt.
 */
export function createSupabaseBrowserClient() {
  return createBrowserClient(publicEnv.supabaseUrl, publicEnv.supabaseAnonKey);
}
