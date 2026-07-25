import 'server-only';
import { createSupabaseAdminClient } from '@/lib/supabase/server';

export type Template = {
  id: string;
  name: string;
  system_prompt: string;
  brief_schema: Record<string, unknown>;
};

/**
 * Loads the active interview template (the guardrail system prompt + the brief
 * schema) from the database.
 *
 * The database is the runtime source of truth so the interview can be edited
 * without a redeploy. `prompts/system-prompt.md` is the editable source file;
 * `npm run seed` pushes it into the `templates` table.
 */
export async function getActiveTemplate(orgId?: string | null): Promise<Template> {
  const admin = createSupabaseAdminClient();

  if (orgId) {
    const { data: orgTemplate } = await admin
      .from('templates')
      .select('id, name, system_prompt, brief_schema')
      .eq('org_id', orgId)
      .eq('is_default', true)
      .maybeSingle();

    if (orgTemplate) return orgTemplate as Template;
  }

  const { data, error } = await admin
    .from('templates')
    .select('id, name, system_prompt, brief_schema')
    .is('org_id', null)
    .eq('is_default', true)
    .maybeSingle();

  if (error) {
    throw new Error(`Could not load interview template: ${error.message}`);
  }
  if (!data) {
    throw new Error(
      'No default interview template found. Run `npm run seed` to load ' +
        'prompts/system-prompt.md into the database.',
    );
  }

  return data as Template;
}
