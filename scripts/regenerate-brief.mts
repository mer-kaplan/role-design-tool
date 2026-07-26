/**
 * Regenerates the Role Brief for the most recent interview, using the current
 * prompt and writing rules.
 *
 * Run with:  npm run regenerate-brief
 *
 * Imports the same prompt builders and schema as the API route, so the two
 * cannot drift. Writes a new version rather than overwriting.
 */

import { createClient } from '@supabase/supabase-js';
import { generateObject } from 'ai';
import { createAnthropic } from '@ai-sdk/anthropic';
import { briefSchema } from '../src/lib/brief-schema.ts';
import { renderBriefMarkdown } from '../src/lib/brief-markdown.ts';
import {
  buildBriefSystemPrompt,
  buildBriefUserPrompt,
} from '../src/lib/brief-generation.ts';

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

/**
 * Picks the newest interview that has real content.
 *
 * Simply taking the newest session is wrong: a role that was opened and
 * abandoned before the first answer is newer than the interview you actually
 * completed, so this walks back until it finds one with an exchange in it.
 */
const { data: sessions, error: sessionError } = await supabase
  .from('interview_sessions')
  .select('id, role_req_id, state, roles_reqs(title, org_id)')
  .order('created_at', { ascending: false })
  .limit(20);

if (sessionError) {
  console.error('\nCould not read interview sessions:', sessionError.message, '\n');
  process.exit(1);
}

const MIN_MESSAGES = 4;
let session: (typeof sessions)[number] | null = null;
let transcript: { role: string; content: string }[] = [];

for (const candidate of sessions ?? []) {
  const { data: messages } = await supabase
    .from('messages')
    .select('role, content')
    .eq('session_id', candidate.id)
    .in('role', ['user', 'assistant'])
    .order('created_at', { ascending: true });

  if ((messages?.length ?? 0) >= MIN_MESSAGES) {
    session = candidate;
    transcript = messages ?? [];
    break;
  }

  const skipped = candidate.roles_reqs as unknown as { title: string } | null;
  console.log(
    `  skipping "${skipped?.title ?? 'untitled'}" (${messages?.length ?? 0} messages, too short)`,
  );
}

if (!session) {
  console.error('\nNo interview with enough content to produce a brief.\n');
  process.exit(1);
}

const role = session.roles_reqs as unknown as { title: string; org_id: string | null } | null;
console.log(`\nRegenerating brief for: ${role?.title ?? 'Untitled role'}`);
console.log(`Transcript: ${transcript.length} messages`);
console.log(`Model: ${model}\n`);

const { data: template } = await supabase
  .from('templates')
  .select('system_prompt, brief_schema')
  .is('org_id', null)
  .eq('is_default', true)
  .single();

if (!template) {
  console.error('\nNo default template. Run `npm run seed` first.\n');
  process.exit(1);
}

const briefTemplateMarkdown =
  (template.brief_schema as { template_markdown?: string })?.template_markdown ?? '';

const conversation = transcript
  .map((m) => `${m.role === 'user' ? 'HIRING MANAGER' : 'INTAKE'}: ${m.content}`)
  .join('\n\n');

const state = session.state as { northStarGoal: string | null };

const { object } = await generateObject({
  model: anthropic(model),
  schema: briefSchema,
  system: buildBriefSystemPrompt(template.system_prompt, briefTemplateMarkdown),
  prompt: buildBriefUserPrompt(state.northStarGoal ?? null, conversation),
});

const markdown = renderBriefMarkdown(object);

const { data: latest } = await supabase
  .from('briefs')
  .select('version')
  .eq('role_req_id', session.role_req_id)
  .order('version', { ascending: false })
  .limit(1)
  .maybeSingle();

const version = (latest?.version ?? 0) + 1;

const { error: insertError } = await supabase.from('briefs').insert({
  role_req_id: session.role_req_id,
  content_json: object,
  content_markdown: markdown,
  version,
  generated_by_model: model,
});

if (insertError) {
  console.error('\nCould not save the brief:', insertError.message, '\n');
  process.exit(1);
}

console.log('─'.repeat(76));
console.log(markdown);
console.log('─'.repeat(76));
console.log(`\n✓ Saved as brief version ${version}.\n`);
