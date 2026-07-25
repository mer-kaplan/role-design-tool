/**
 * Centralised environment access.
 *
 * Anything read through `serverEnv` is server-only. Next.js will refuse to
 * bundle a variable without the NEXT_PUBLIC_ prefix into client code, so the
 * Anthropic key and the Supabase service-role key physically cannot reach the
 * browser — this module is the single place that reads them.
 */

function required(name: string): string {
  const value = process.env[name];
  if (!value) {
    throw new Error(
      `Missing required environment variable: ${name}. ` +
        `Copy .env.local.example to .env.local and fill it in.`,
    );
  }
  return value;
}

/** Safe in the browser. Row-Level Security is what protects this data. */
export const publicEnv = {
  supabaseUrl: process.env.NEXT_PUBLIC_SUPABASE_URL!,
  supabaseAnonKey: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
  appUrl: process.env.NEXT_PUBLIC_APP_URL ?? 'http://localhost:3000',
};

/** SERVER ONLY. Never import this into a file that runs in the browser. */
export const serverEnv = {
  get anthropicApiKey() {
    return required('ANTHROPIC_API_KEY');
  },
  get chatModel() {
    return process.env.ANTHROPIC_CHAT_MODEL ?? 'claude-sonnet-5';
  },
  get briefModel() {
    return process.env.ANTHROPIC_BRIEF_MODEL ?? 'claude-opus-5';
  },
  get classifierModel() {
    return process.env.ANTHROPIC_CLASSIFIER_MODEL ?? 'claude-haiku-4-5';
  },
  get supabaseServiceRoleKey() {
    return required('SUPABASE_SERVICE_ROLE_KEY');
  },
  get resendApiKey() {
    return process.env.RESEND_API_KEY;
  },
  get emailFrom() {
    return process.env.EMAIL_FROM ?? 'onboarding@resend.dev';
  },
};
