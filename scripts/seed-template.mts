/**
 * Loads the interview system prompt and the brief schema into the `templates`
 * table as the global default.
 *
 * Run with:  npm run seed
 *
 * `prompts/system-prompt.md` is the editable source of truth — it is extracted
 * verbatim from the "SYSTEM PROMPT / INSTRUCTIONS TO THE MODEL" section of
 * the source interview prototype (internal, not in this repo). Edit it and re-run this
 * script to change the interview. Re-running is safe; it updates in place.
 */

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createClient } from '@supabase/supabase-js';
import { z } from 'zod';
import { briefSchema } from '../src/lib/brief-schema.ts';

const root = process.cwd();

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!supabaseUrl || !serviceRoleKey) {
  console.error(
    '\nMissing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY.\n' +
      'Copy .env.local.example to .env.local and fill it in first.\n',
  );
  process.exit(1);
}

const systemPrompt = readFileSync(join(root, 'prompts', 'system-prompt.md'), 'utf8');
const briefTemplate = readFileSync(join(root, 'prompts', 'brief-template.md'), 'utf8');

// Sanity-check that the prompt still contains the full question spine, so a
// bad edit can't silently ship a truncated interview.
const expectedSections = ['1', '2', '2b', '3', '3b', '4', '5', '6', '7', '8', '9'];
const missing = expectedSections.filter(
  (id) => !systemPrompt.includes(`**Section ${id} —`),
);
if (missing.length > 0) {
  console.error(
    `\nprompts/system-prompt.md is missing Section(s): ${missing.join(', ')}.\n` +
      'Refusing to seed a truncated interview spine.\n',
  );
  process.exit(1);
}

const jsonSchema = z.toJSONSchema(briefSchema);

const supabase = createClient(supabaseUrl, serviceRoleKey, {
  auth: { persistSession: false },
});

const { data: existing, error: selectError } = await supabase
  .from('templates')
  .select('id')
  .is('org_id', null)
  .eq('is_default', true)
  .maybeSingle();

if (selectError) {
  console.error('\nCould not read templates table:', selectError.message);
  console.error('Have you run the migration in supabase/migrations/0001_init.sql yet?\n');
  process.exit(1);
}

const payload = {
  org_id: null,
  name: 'HM Role Design Intake v1',
  system_prompt: systemPrompt,
  brief_schema: { json_schema: jsonSchema, template_markdown: briefTemplate },
  is_default: true,
};

if (existing) {
  const { error } = await supabase.from('templates').update(payload).eq('id', existing.id);
  if (error) {
    console.error('\nFailed to update template:', error.message, '\n');
    process.exit(1);
  }
  console.log(`\n✓ Updated default template (${existing.id})`);
} else {
  const { data, error } = await supabase.from('templates').insert(payload).select('id').single();
  if (error) {
    console.error('\nFailed to insert template:', error.message, '\n');
    process.exit(1);
  }
  console.log(`\n✓ Created default template (${data.id})`);
}

console.log(`  System prompt: ${systemPrompt.length} chars, ${expectedSections.length} sections`);
console.log(`  Brief schema:  ${Object.keys(jsonSchema.properties ?? {}).length} top-level fields\n`);
