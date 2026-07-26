import { WRITING_RULES } from './writing-rules.ts';

/**
 * Prompt construction for the one-shot Role Brief synthesis.
 *
 * Kept free of `server-only` and of any provider import so the API route and
 * maintenance scripts share one definition, exactly as the job-description
 * generator does. Callers supply their own model.
 */

export function buildBriefSystemPrompt(
  templateSystemPrompt: string,
  briefTemplateMarkdown: string,
): string {
  return (
    templateSystemPrompt +
    '\n\n---\n\nThe interview is now over. Your only remaining job is to produce the Role Brief ' +
    'from the transcript, in the structured form requested. Fill only what you actually learned ' +
    'in the interview, and never invent details the hiring manager did not give you. Mark anything ' +
    'you did not learn as exactly "[OPEN — for recruiter]". Keep it tight and skimmable: a ' +
    'recruiter should read it in three minutes.' +
    (briefTemplateMarkdown
      ? `\n\nFor reference, the brief you are filling in follows this template:\n\n${briefTemplateMarkdown}`
      : '') +
    '\n\n' +
    WRITING_RULES
  );
}

export function buildBriefUserPrompt(
  northStarGoal: string | null,
  conversation: string,
): string {
  return (
    (northStarGoal
      ? `The north-star goal locked during the interview was: "${northStarGoal}"\n` +
        `Use this verbatim as the goal, and make sure every must-have traces back to it or is flagged.\n\n`
      : '') + `Here is the full interview transcript:\n\n${conversation}`
  );
}
