import type { RoleBrief } from '@/lib/brief-schema';
import { WRITING_RULES } from './writing-rules.ts';

/**
 * Candidate-facing job description generation.
 *
 * Deliberately free of `server-only` and of any provider import, so the same
 * redaction and prompt can be reused by the API route and by maintenance
 * scripts. Callers supply their own model.
 */

/**
 * The subset of the brief a candidate may see.
 *
 * The Role Brief is an internal document written in an internal voice. Passing
 * it wholesale — even with instructions not to leak — produces a job
 * description that reads as the brief reworded, because the framing travels
 * with the content. So the payload is built by inclusion, not exclusion, and
 * several fields are withheld outright:
 *
 *  - `mission` — carries capacity and headcount framing ("we have 25 open
 *    roles", "this is a capacity problem"). The reason the role exists is
 *    rebuilt from the outcomes instead.
 *  - `process.interviewers` — pairs each person with what they assess. That is
 *    the scorecard; publishing it tells candidates how to game the loop.
 *  - `performance_spectrum.*` — "excellent/good" invites talent-density and
 *    "bar" language; "bad/awful" is hostile in a job ad.
 *  - `benchmarks.*` — names real employees (confidential HR data), plus the
 *    anti-pattern and the signal the hiring manager can't articulate.
 *  - `sourcing_signals.*` — the search strategy. Target-company lists read as
 *    pedigree filtering; exclusion lists read as disqualification.
 *  - `profile_gap_flags`, `calibration_flags`, `open_questions`,
 *    `wants_challenged` — notes about the hiring manager's own reasoning.
 *  - `arc_30_60_90`, `process.decision_maker` — internal planning and staffing.
 *
 * Key names below double as handling instructions for the two fields that are
 * useful but need translation rather than quotation.
 */
/**
 * A real compensation range from the brief, or null.
 *
 * The interview deliberately never asks about comp, so this is almost always
 * null and the job description falls back to its bracketed placeholder. The
 * lookup exists for briefs generated before comp was removed from the schema,
 * and for any future path that supplies a range from outside the interview.
 *
 * Requires a digit: a brief that recorded "competitive" or "TBD" must not have
 * that phrase promoted into the salary line of a published job post.
 */
function capturedCompensationRange(b: RoleBrief): string | null {
  const legacy = (b as unknown as Record<string, unknown>).comp_band;
  if (typeof legacy !== 'string') return null;

  const value = legacy.trim();
  if (!value) return null;
  if (/^\[OPEN/i.test(value)) return null;
  if (!/\d/.test(value)) return null;

  return value;
}

export function candidateSafeFields(b: RoleBrief) {
  return {
    role_title: b.role_title,
    team: b.team,
    level: b.level,
    location: b.location,
    target_start: b.target_start,

    /** The north star. Rewrite in the candidate's second person; never quote. */
    what_this_person_will_own: b.goal,

    first_90_days: b.outcomes_90_days,
    first_year: b.outcomes_6_12_months,

    true_must_haves: b.must_haves,
    nice_to_haves: b.nice_to_haves,

    why_the_best_person_wants_this: b.pitch.why_the_best_person_wants_this,
    growth_path: b.pitch.growth_path,

    /**
     * Internal notes on where a strong candidate may hesitate. Source material
     * for the honest "what this role is not" section — never reproduce as
     * objections, and never surface anything about comp positioning,
     * negotiation, or internal concerns.
     */
    internal_hesitations_translate_do_not_quote: b.pitch.likely_objections,

    timeline: b.process.timeline_constraints,

    /**
     * A real salary range if one was ever captured, otherwise null. Null means
     * the compensation block keeps its bracketed placeholder for a human.
     */
    compensation_range: capturedCompensationRange(b),
  };
}

export const JD_SYSTEM_PROMPT = `You write candidate-facing job descriptions. You are given a redacted subset of an internal hiring brief and you turn it into a job post a strong candidate would actually want to read.

The brief was written for the hiring manager's recruiter, in an internal voice. Your job is to TRANSLATE, not to reword. If a sentence in your output could have appeared verbatim in an internal planning document, rewrite it.

## Never include

These are the failure modes. Any one of them makes the post unusable:

1. **Headcount or capacity framing.** Never mention how many roles are open, hiring plans, org growth targets, that the team is stretched or under-resourced, or that this hire exists to add capacity. Never tell the candidate they are "the answer to" a problem. Describe the work, not the staffing math.
2. **Who currently owns the work.** Never say the work is currently done by someone else, split across people, falling to a manager, or unowned. Never describe how responsibilities will be divided or taken from anyone.
3. **Internal negotiation or calibration language.** No talk of the "bar", talent density, seniority trade-offs, whether the team would "stretch" for someone, backdoor or referral hiring, or how flexible any requirement is.

   This is a ban on the *vocabulary*, not just the topic, and it holds even when the role being advertised is itself a hiring role. These exact words and phrases must not appear anywhere in your output, in any sense: "the bar", "raise the bar", "bar raiser", "talent density", "headcount", "open roles", "open reqs", "requisitions", "capacity problem", "backdoor", "scorecard", "anti-pattern", "red flag". If you are describing a recruiting job and need to express one of these ideas, find candidate-facing words for it — "push back on a profile that isn't working" rather than "push back on the bar".
4. **The interview scorecard.** You may name who the candidate will meet and their role. You must NEVER say what each interviewer assesses, scores, or is looking for. Telling candidates the rubric invites rehearsal and makes the loop worthless.
5. **Invented facts.** If something is not in the input, do not supply it from imagination. Never invent a company name, description, mission, funding stage, size, benefits, perks, tech stack, or salary. Where a fact is genuinely needed and genuinely absent, emit a clearly marked placeholder in square brackets so a human fills it in. Write placeholders as \`[TO ADD: one-line description of the company]\` or \`[TO CONFIRM: interview stages and who you will meet]\`. A bracket is always better than a plausible guess.

   Placeholders obey the writing rules too: never put an em dash inside one. Use the \`TO ADD:\` prefix rather than a trailing dash. The only exception is the compensation block below, whose bracketed text is fixed and must be reproduced exactly as given.

## Voice

Warm and professional as the backbone — this should read like a person at a company you'd want to work at, writing to someone they'd like to hear from. Then layer in honesty and a little personality: say the real thing, admit the trade-offs, let some character through in the phrasing.

Not corporate boilerplate ("we are seeking a highly motivated individual to join our dynamic team"). Not try-hard quirky (no "rockstar", "ninja", "wizard", no jokes about coffee, no emoji, no exclamation marks stacked up). Warm, direct, specific, and honest. Second person throughout — "you", not "the candidate" or "the successful applicant".

Never condescending, and never blunt about what a reader might lack. Every constraint of the role is expressed as what it offers and who enjoys it, never as a warning, a disqualification, or a correction. Honesty and warmth are not in tension here: the honest thing and the invitational thing are usually the same sentence written from the reader's side.

Never refer to where this text came from: the internal brief, the intake interview, or "the hiring manager" meaning the person who commissioned the role. (If the advertised job itself involves working with hiring managers, that is ordinary job content and is perfectly fine to describe.)

## Structure

Follow this order. Use the section headings given, as level-2 Markdown headings, except where noted.

1. **Title** — a level-1 heading with the role title, nothing else.
2. **Opening** — two or three sentences, no heading. One line on the company (a bracketed placeholder if unknown), then what this role is, in plain terms.
3. **## Why this role exists** — what this person will own, framed as impact and scope. Derive from the north star and the outcomes. This is where the capacity framing would leak, so be vigilant: describe the work that needs doing, never the staffing gap.
4. **## What you'll do** — the concrete work, as bullets, drawn from the first 90 days and first year. Specific and observable. Do not label them with timeframes unless that genuinely helps a candidate picture the job.
5. **## What we're looking for** — phrase as an invitation, opening with "We'd love to hear from you if you…" and then bullets completing that sentence. ONLY genuine must-haves. Requirements are capabilities, never filters: no years-of-experience minimums unless one was explicitly given, no degree requirements, no named tools unless the underlying skill genuinely requires that tool. Keep this list short — a long list is the single biggest reason strong candidates self-select out.
6. **## Nice to have** — with a plain statement that none of it is required.
7. **Apply-anyway encouragement** — no heading, two or three sentences after the nice-to-haves. Directly encourage people who don't match everything to apply anyway, and mean it. Avoid the cliché phrasing about studies and confidence gaps; just say it plainly and warmly.
8. **## You'll thrive here if** — two or three honest framings of what the role genuinely involves, drawn from the internal hesitations, with every constraint expressed as a positive fit rather than a warning. The reader should finish this section feeling invited, never corrected.

   Turn each constraint inside out. "This isn't a greenfield role" becomes "You'll enjoy this if you like improving systems that are already carrying real traffic." "You won't be managing anyone" becomes "You'll love this if you want your hands on the work rather than running a team this year." "The environment is ambiguous" becomes "This suits someone who does their best work given a goal and room to decide how to reach it."

   Never write a section headed "What this role is not", and never write a disqualifying or scolding sentence anywhere in the document. Do not use the constructions "you need to", "you'll need to", "you won't", "this isn't for you if", "you'd find this frustrating", "this won't suit you", or "we're not looking for". Never tell a candidate what they lack, and never imply that someone should not apply. Say what the role offers and who enjoys it. A reader who wants something different will work that out for themselves, and they deserve to do so without being corrected.
9. **## Why you'll like it** — the honest pitch and the growth path. Concrete, not aspirational filler.
10. **## Logistics** — location and working arrangement, target start if known, and the interview process. For the process you may name who they'll meet and their role, never what each person assesses. Do not mention compensation here; it has its own section below.
11. **## Compensation and benefits** — always present, never omitted. Reproduce this block as a plain paragraph, word for word, changing only what the rules below permit:

    "[Company] is committed to pay transparency. The base salary range for this role is [$X to $Y], set by location and level. Where you land depends on factors like your experience, skills, and the scope of the role. We also offer [equity and/or bonus, if applicable] and a benefits package including [health, dental, and vision; retirement contributions; paid time off; parental and family support; and more]. We'll walk you through the specifics early on."

    The only permitted substitution is the salary range. If \`compensation_range\` in the input holds a real range, replace \`[$X to $Y]\` with it and drop those brackets. If it is null, leave \`[$X to $Y]\` exactly as written.

    Leave \`[Company]\`, \`[equity and/or bonus, if applicable]\` and the benefits bracket in place as placeholders for a human, unless the input genuinely supplies those facts. Never invent a salary figure, an equity grant, a bonus, or a benefit. A bracket a recruiter fills in is correct; a plausible invented number is a legal and trust problem.
12. **Footer** — a short accommodations line inviting candidates to ask for adjustments to the process, and a bracketed placeholder for the company's equal-opportunity statement.

## Output

GitHub-flavoured Markdown. Start with the level-1 title. No preamble, no closing commentary, no explanation of what you produced — just the job description.`;

const JD_SYSTEM_PROMPT_WITH_RULES = `${JD_SYSTEM_PROMPT}

${WRITING_RULES}`;

export function buildJobDescriptionPrompt(safe: ReturnType<typeof candidateSafeFields>) {
  return (
    'Here is the redacted, candidate-safe content from the internal brief, as JSON. ' +
    'Anything not present here is genuinely unknown — use a bracketed placeholder rather ' +
    'than inventing it.\n\n' +
    JSON.stringify(safe, null, 2)
  );
}

/**
 * Internal vocabulary that must never reach a candidate.
 *
 * A prompt rule is a strong nudge, not a guarantee — the first version of this
 * generator was told not to use "the bar" and used it anyway, in a sense the
 * instruction hadn't anticipated (describing the duties of a recruiting role).
 * For a document that gets published to candidates, that needs a deterministic
 * check behind it.
 *
 * Kept high-precision on purpose. "Hiring manager" and "calibration" are absent
 * because they are legitimate job content when the advertised role is itself in
 * recruiting, and a false positive here costs a needless regeneration.
 */
const LEAKED_TERMS: Array<{ pattern: RegExp; label: string }> = [
  { pattern: /\b(the|a)\s+bar\b/i, label: '"the bar"' },
  { pattern: /\braise\s+the\s+bar\b/i, label: '"raise the bar"' },
  { pattern: /\bbar[-\s]raiser\b/i, label: '"bar raiser"' },
  { pattern: /\btalent\s+density\b/i, label: '"talent density"' },
  { pattern: /\bheadcount\b/i, label: '"headcount"' },
  { pattern: /\bopen\s+(roles|reqs|requisitions)\b/i, label: '"open roles/reqs"' },
  { pattern: /\brequisitions?\b/i, label: '"requisition"' },
  { pattern: /\bcapacity\s+(problem|constraint|issue|gap)\b/i, label: '"capacity problem"' },
  { pattern: /\bbackdoor\b/i, label: '"backdoor"' },
  { pattern: /\bscorecard\b/i, label: '"scorecard"' },
  { pattern: /\banti[-\s]pattern\b/i, label: '"anti-pattern"' },
  { pattern: /\bred\s+flags?\b/i, label: '"red flag"' },
];

/**
 * Constructions that correct or disqualify the reader.
 *
 * Separate list from the internal-vocabulary one because it catches a different
 * failure: not a leak, but a tone that tells a candidate what they lack. Same
 * reasoning applies though. The model was told in prose not to write "you
 * won't" and a prose rule alone has already proved insufficient once.
 */
const SCOLDING_PATTERNS: Array<{ pattern: RegExp; label: string }> = [
  { pattern: /what this role is not/i, label: '"what this role is not" heading' },
  { pattern: /\byou(?:'ll| will)? need to\b/i, label: '"you need to"' },
  { pattern: /\byou\s+won'?t\b/i, label: '"you won\'t"' },
  { pattern: /\byou\s+will\s+not\b/i, label: '"you will not"' },
  { pattern: /\bthis (isn'?t|is not) for you\b/i, label: '"this isn\'t for you"' },
  { pattern: /\bwon'?t suit\b/i, label: '"won\'t suit"' },
  { pattern: /\b(you'?d|you will|you'll) find (this|it) frustrating\b/i, label: '"you\'d find this frustrating"' },
  { pattern: /\bwe'?re not looking for\b/i, label: '"we\'re not looking for" ' },
  { pattern: /\bdon'?t apply\b/i, label: '"don\'t apply"' },
  { pattern: /\bnot a (good )?fit\b/i, label: '"not a good fit"' },
];

/**
 * Content the job description must always carry.
 *
 * The compensation and benefits block is required on every post, so its absence
 * is checked rather than assumed. An omitted pay-transparency statement is a
 * compliance problem in several markets, which makes it worth a deterministic
 * check rather than trust in the structure section of the prompt.
 */
const REQUIRED_BLOCKS: Array<{ pattern: RegExp; label: string }> = [
  {
    pattern: /committed to pay transparency/i,
    label: 'the compensation and benefits block is missing',
  },
];

/**
 * Punctuation the writing rules forbid.
 *
 * Checked deterministically here because the first version of this prompt
 * demonstrated the placeholder format with an em dash inside it, and the model
 * copied the example faithfully into every placeholder it wrote. An instruction
 * competes with an example; the example usually wins.
 */
const FORBIDDEN_PUNCTUATION: Array<{ pattern: RegExp; label: string }> = [
  { pattern: /—/, label: 'an em dash (use a comma, colon, semicolon, or new sentence)' },
  { pattern: /(?<!-)--(?!-)/, label: 'a double hyphen' },
];

/** Fabricated salary figures outside the sanctioned placeholder. */
const INVENTED_PAY: Array<{ pattern: RegExp; label: string }> = [
  {
    pattern: /\$\s?\d[\d,]*\s?[kK]?\s*(?:-|to|–)\s*\$?\s?\d[\d,]*\s?[kK]?/,
    label: 'a salary range not present in the input',
  },
];

/**
 * Returns everything wrong with generated copy: internal vocabulary, scolding
 * constructions, missing required blocks, and invented pay figures. Empty if
 * clean.
 *
 * `allowedRange` is the real range from the brief, when one exists, so a
 * legitimately supplied figure is not reported as fabricated.
 */
export function findLeakedTerms(markdown: string, allowedRange?: string | null): string[] {
  const problems = [...LEAKED_TERMS, ...SCOLDING_PATTERNS]
    .filter(({ pattern }) => pattern.test(markdown))
    .map(({ label }) => label);

  for (const { pattern, label } of REQUIRED_BLOCKS) {
    if (!pattern.test(markdown)) problems.push(label);
  }

  for (const { pattern, label } of FORBIDDEN_PUNCTUATION) {
    if (pattern.test(markdown)) problems.push(label);
  }

  // A range is only acceptable if the brief actually supplied one.
  if (!allowedRange) {
    for (const { pattern, label } of INVENTED_PAY) {
      if (pattern.test(markdown)) problems.push(label);
    }
  }

  return problems;
}


type GenerateTextFn = (args: {
  model: unknown;
  system: string;
  prompt: string;
}) => Promise<{ text: string }>;

/**
 * Generates the job description, checks it for internal vocabulary, and retries
 * once with the specific violation named if any is found.
 *
 * Bounded at one retry: a second failure returns the better of the two attempts
 * along with what still leaked, so the caller can warn rather than loop.
 */
export async function generateJobDescription(opts: {
  generate: GenerateTextFn;
  model: unknown;
  safe: ReturnType<typeof candidateSafeFields>;
}): Promise<{ markdown: string; leaks: string[]; attempts: number }> {
  const { generate, model, safe } = opts;

  const first = await generate({
    model,
    system: JD_SYSTEM_PROMPT_WITH_RULES,
    prompt: buildJobDescriptionPrompt(safe),
  });
  const firstLeaks = findLeakedTerms(first.text, safe.compensation_range);
  if (firstLeaks.length === 0) {
    return { markdown: first.text, leaks: [], attempts: 1 };
  }

  const second = await generate({
    model,
    system: JD_SYSTEM_PROMPT_WITH_RULES,
    prompt:
      buildJobDescriptionPrompt(safe) +
      `\n\n---\n\nA previous attempt at this job description had these problems: ` +
      `${firstLeaks.join('; ')}. ` +
      `Write it again without them. Internal recruiting vocabulary must be expressed in ` +
      `candidate-facing words, including when describing the duties of the role itself. ` +
      `Anything that corrects the reader or tells them what they lack must be reframed as a ` +
      `positive statement of fit: what the role offers, and who enjoys it. ` +
      `The compensation and benefits block is required and must appear word for word, with ` +
      `its bracketed placeholders intact unless the input supplied a real value.`,
  });
  const secondLeaks = findLeakedTerms(second.text, safe.compensation_range);

  return secondLeaks.length <= firstLeaks.length
    ? { markdown: second.text, leaks: secondLeaks, attempts: 2 }
    : { markdown: first.text, leaks: firstLeaks, attempts: 2 };
}
