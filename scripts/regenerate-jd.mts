/**
 * Regenerates the candidate-facing job description for the most recently
 * created Role Brief, using the current prompt.
 *
 * Run with:  npm run regenerate-jd
 *
 * Imports the same redaction and prompt as the API route, so the two cannot
 * drift. Writes a new version rather than overwriting, so the previous one
 * stays available for comparison.
 */

import { createClient } from '@supabase/supabase-js';
import { generateText } from 'ai';
import { createAnthropic } from '@ai-sdk/anthropic';
import { candidateSafeFields, generateJobDescription } from '../src/lib/job-description.ts';

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const anthropicKey = process.env.ANTHROPIC_API_KEY;

if (!supabaseUrl || !serviceRoleKey || !anthropicKey) {
  console.error('\nMissing NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY or ANTHROPIC_API_KEY.\n');
  process.exit(1);
}

const model = process.env.ANTHROPIC_BRIEF_MODEL ?? 'claude-opus-5';
const supabase = createClient(supabaseUrl, serviceRoleKey, { auth: { persistSession: false } });
const anthropic = createAnthropic({ apiKey: anthropicKey });

const { data: brief, error: briefError } = await supabase
  .from('briefs')
  .select('id, role_req_id, content_json, created_at, roles_reqs(title)')
  .order('created_at', { ascending: false })
  .limit(1)
  .maybeSingle();

if (briefError) {
  console.error('\nCould not read briefs:', briefError.message, '\n');
  process.exit(1);
}
if (!brief) {
  console.error('\nNo Role Brief found. Run an interview and generate a brief first.\n');
  process.exit(1);
}

const roleTitle = (brief.roles_reqs as unknown as { title: string } | null)?.title ?? 'Untitled role';
console.log(`\nRegenerating job description for: ${roleTitle}`);
console.log(`Model: ${model}\n`);

const safe = candidateSafeFields(brief.content_json);

const { markdown: text, leaks, attempts } = await generateJobDescription({
  generate: generateText as never,
  model: anthropic(model),
  safe,
});

if (leaks.length > 0) {
  console.warn(`\n! internal terms survived ${attempts} attempt(s): ${leaks.join(', ')}\n`);
} else {
  console.log(`Clean after ${attempts} attempt(s) — no internal vocabulary found.\n`);
}

const { data: latest } = await supabase
  .from('job_descriptions')
  .select('version')
  .eq('role_req_id', brief.role_req_id)
  .order('version', { ascending: false })
  .limit(1)
  .maybeSingle();

const version = (latest?.version ?? 0) + 1;

const { error: insertError } = await supabase.from('job_descriptions').insert({
  role_req_id: brief.role_req_id,
  brief_id: brief.id,
  content_markdown: text,
  version,
  generated_by_model: model,
});

if (insertError) {
  console.error('\nCould not save the job description:', insertError.message, '\n');
  process.exit(1);
}

console.log('─'.repeat(76));
console.log(text);
console.log('─'.repeat(76));
console.log(`\n✓ Saved as version ${version}. Refresh the job description page to see it.\n`);
