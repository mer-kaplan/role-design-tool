import { z } from 'zod';

/**
 * The Role Brief schema.
 *
 * This is a direct, field-for-field translation of the "ROLE BRIEF — OUTPUT
 * TEMPLATE" section of `docs/HM-Role-Design-Intake-Prototype.md` (kept
 * verbatim as `prompts/brief-template.md`).
 *
 * Every field is REQUIRED rather than optional. That is deliberate: the
 * prototype instructs the model to mark anything it did not learn as
 * "[OPEN — for recruiter]", and the build spec lists as a behaviour guarantee
 * that "every brief field is either filled or explicitly marked [OPEN — for
 * recruiter]". Making fields required forces the model to make that choice
 * explicitly instead of silently omitting a section.
 */

const OPEN = 'Use the exact string "[OPEN — for recruiter]" if this was not covered in the interview.';

export const briefSchema = z.object({
  // Header block
  role_title: z.string().describe('The role title. ' + OPEN),
  team: z.string().describe('The team this role sits on. ' + OPEN),
  reports_to: z.string().describe('Who this role reports to. ' + OPEN),
  level: z.string().describe('Target level / seniority. ' + OPEN),
  role_type: z.string().describe('"backfill" or "net-new", plus what changed if a backfill. ' + OPEN),
  location: z.string().describe('Location / remote / hybrid and any hard constraints. ' + OPEN),
  target_start: z.string().describe('Target start date and what is driving the timeline. ' + OPEN),
  // Deliberately no comp/salary/budget field. Compensation is set by HR, the
  // exec team and the recruiter through benchmarking — it is not the hiring
  // manager's input, so the interview never asks for it and the brief never
  // carries a number that would act as a false anchor.

  // ★ THE GOAL (north star)
  goal: z
    .string()
    .describe(
      'The single north-star goal, phrased as "Success in this role means someone who ___." One sentence, about the OUTCOME the person produces, not their traits. Everything else in this brief is worked backwards from this sentence.',
    ),

  // 1. Mission
  mission: z.string().describe('Why this role exists right now, in one or two sentences.'),

  // 2. Outcomes
  outcomes_90_days: z
    .array(z.string())
    .describe('3-5 concrete, ideally measurable accomplishments a successful hire has delivered by 90 days. Accomplishments, not responsibilities.'),
  outcomes_6_12_months: z.array(z.string()).describe('What is true at 6-12 months.'),
  arc_30_60_90: z.string().describe('The rough 30 / 60 / 90-day arc: what is true at each mark.'),

  // 2b. Competencies derived from those outcomes (worked backwards)
  derived_competencies: z
    .array(z.string())
    .describe('Working backwards from the outcomes above: the skills, competencies, and experience this person must genuinely have in order to deliver them.'),
  profile_gap_flags: z
    .array(z.string())
    .describe(
      'Where the derived profile diverged from what the hiring manager initially assumed they wanted — the proxies (pedigree, specific tool, years of experience) that do not trace back to the goal. This is one of the most valuable parts of the brief. Empty array only if there genuinely was no divergence.',
    ),

  // 3. Must-haves
  must_haves: z
    .array(z.string())
    .describe('Max ~5. Derived from the competencies above and reject-tested: the hiring manager would pass on an otherwise excellent candidate who lacked each one.'),

  // 4. Nice-to-haves
  nice_to_haves: z.array(z.string()).describe('Nice-to-haves and things trainable on the job.'),

  // 5. Performance spectrum & benchmarks
  performance_spectrum: z.object({
    excellent: z.string().describe('What the person who exceeds the bar does that a merely-good hire would not. Observable behaviours, not adjectives.'),
    good: z.string().describe('Solid, meets the bar, you are glad you hired them.'),
    bad: z.string().describe('Underdelivers — specifically what that looks like.'),
    awful: z.string().describe('The hire you would regret, and the early tells.'),
  }),
  benchmarks: z.object({
    people: z.array(z.string()).describe('2-3 real people who would crush this role, and specifically what makes each of them great at THIS.'),
    work_sample: z.string().describe('A work sample, portfolio, repo, deck, or deal that represents the calibre wanted. ' + OPEN),
    anti_pattern: z.string().describe('Someone who looked good on paper but failed in a seat like this: what went wrong and the early warning sign. ' + OPEN),
    top_signal: z.string().describe('The one trait or signal the hiring manager weights most heavily and often cannot articulate to recruiters. ' + OPEN),
  }),

  // 6. Sourcing signals
  sourcing_signals: z.object({
    target_backgrounds: z.array(z.string()).describe('Backgrounds and target companies that produce people who succeed here.'),
    adjacent_backgrounds: z.array(z.string()).describe('Adjacent backgrounds that also work — these open the pool.'),
    titles_to_search: z.array(z.string()).describe('Likely current titles and title variations to search for.'),
    titles_to_exclude: z.array(z.string()).describe('Titles to exclude, and any background that looks relevant but does not translate.'),
  }),

  // 7. The pitch
  pitch: z.object({
    why_the_best_person_wants_this: z.string().describe('The honest pitch.'),
    growth_path: z.string().describe('What this role sets someone up for next.'),
    likely_objections: z.array(z.string()).describe('Likely hesitations from a strong candidate, each paired with how the hiring manager would answer it.'),
  }),

  // 8. Process & decision rights
  process: z.object({
    interviewers: z.array(z.string()).describe('Who needs to be involved, and what each person assesses.'),
    decision_maker: z.string().describe('Who has final say, and what would make them a fast "yes".'),
    timeline_constraints: z.string().describe('Timeline expectations and any scheduling constraints.'),
  }),

  // 9. Calibration flags for the recruiter
  calibration_flags: z
    .array(z.string())
    .describe('Where the hiring manager was vague, or where market reality needs a pressure-test from the recruiter.'),
  open_questions: z.array(z.string()).describe('Everything the interview left marked OPEN.'),
  wants_challenged: z
    .string()
    .describe('The one thing the hiring manager explicitly said they want their recruiter to push back on or bring market data to. ' + OPEN),
});

export type RoleBrief = z.infer<typeof briefSchema>;

export const OPEN_MARKER = '[OPEN — for recruiter]';
