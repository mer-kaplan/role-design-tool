import 'server-only';
import { generateObject } from 'ai';
import { z } from 'zod';
import { classifierModel } from '@/lib/ai';
import {
  SECTIONS,
  nextSection,
  computeProgressPct,
  type InterviewState,
  type SectionId,
} from '@/lib/interview';

const verdictSchema = z.object({
  section_complete: z
    .boolean()
    .describe('True only if this section\'s required inputs have genuinely been captured.'),
  summary: z
    .string()
    .describe(
      'A one or two sentence factual summary of what the hiring manager just told us for this section. Written so a later turn can read it and avoid re-asking. If nothing substantive was captured, return an empty string.',
    ),
  north_star_goal: z
    .string()
    .describe(
      'If the hiring manager just committed to a single-sentence north-star goal ("Success in this role means someone who ___"), return it verbatim. Otherwise return an empty string.',
    ),
});

/** What each section must produce before we let the interview move on. */
const SECTION_REQUIREMENTS: Record<string, string> = {
  '1': 'Role title, team, who it reports to, backfill vs net-new, target level, location, target start date.',
  '2': 'Why the role exists now (the mission), what breaks if the seat stays empty, and the 2-3 things this person owns that nobody owns today.',
  '2b': 'A single explicit north-star goal sentence the HM has committed to, phrased as an outcome the person produces.',
  '3': '3-5 concrete, ideally measurable accomplishments by 90 days, plus what is true at 6-12 months and a rough 30/60/90 arc.',
  '3b': 'The competencies worked BACKWARDS from those accomplishments, plus an explicit note wherever the derived profile diverges from what the HM initially assumed.',
  '4': 'A force-ranked must-have list capped at about 5, each reject-tested, plus nice-to-haves and any hard dealbreakers.',
  '5': 'Concrete observable descriptions of excellent / good / bad / awful, 2-3 real people who would crush it, a work-sample benchmark, an anti-pattern, and the signal the HM weights most.',
  '6': 'Target backgrounds and companies, adjacent backgrounds that also work, and titles to search and to exclude. Never compensation — that is out of scope for this interview.',
  '7': 'The honest pitch, the growth path, and likely candidate objections with answers.',
  '8': 'Who interviews and what each assesses, who decides, fast-yes criteria, and timeline constraints.',
  '9': 'Fairness/diversity or internal-candidate considerations, and the one thing the HM wants the recruiter to push back on or bring market data to.',
};

/**
 * After each turn, decide whether the current section is satisfied and advance
 * the state machine deterministically.
 *
 * Build spec section 6.2 recommends this over letting the main conversational
 * model self-track. It runs on the cheap model, after the response has already
 * streamed to the user, so it costs the HM no latency.
 *
 * If the classifier fails for any reason, the interview continues on the
 * current section — a stuck section is far less damaging than a section that
 * advances before its inputs were captured.
 */
export async function classifyTurn(params: {
  state: InterviewState;
  hmMessage: string;
  interviewerMessage: string;
}): Promise<InterviewState> {
  const { state, hmMessage, interviewerMessage } = params;

  if (state.currentSection === 'complete') return state;

  const requirements =
    SECTION_REQUIREMENTS[state.currentSection] ?? 'The stated goals of this section.';

  try {
    const { object } = await generateObject({
      model: classifierModel(),
      schema: verdictSchema,
      system:
        'You are a silent progress tracker for a structured hiring-manager interview. ' +
        'You never speak to the hiring manager. You only judge whether the current ' +
        'section of the interview has captured what it needs, and summarise what was learned. ' +
        'Be strict: a vague or deflected answer does not complete a section. ' +
        'But do not block on perfection — if the HM said "I don\'t know", that is a valid ' +
        'captured answer and the section can complete.',
      prompt:
        `CURRENT SECTION: ${state.currentSection}\n` +
        `THIS SECTION MUST CAPTURE: ${requirements}\n\n` +
        `INTERVIEWER JUST ASKED:\n${interviewerMessage}\n\n` +
        `HIRING MANAGER JUST ANSWERED:\n${hmMessage}\n\n` +
        `Previously captured for this section: ${state.answersCollected[state.currentSection] ?? '(nothing yet)'}\n\n` +
        `Judge only the current section.`,
    });

    const covered = new Set<SectionId>(state.sectionsCovered);
    // Annotated explicitly: `state.currentSection` is narrowed to exclude
    // 'complete' by the early return above, but this can advance to it.
    let currentSection: SectionId = state.currentSection;

    // Merge the new summary into what we already had for this section.
    const answersCollected = { ...state.answersCollected };
    if (object.summary.trim()) {
      const prior = answersCollected[state.currentSection];
      answersCollected[state.currentSection] = prior
        ? `${prior} ${object.summary.trim()}`
        : object.summary.trim();
    }

    if (object.section_complete) {
      covered.add(state.currentSection);
      currentSection = nextSection(state.currentSection);
    }

    const northStarGoal =
      object.north_star_goal.trim() || state.northStarGoal || null;

    const next: InterviewState = {
      ...state,
      currentSection,
      sectionsCovered: SECTIONS.map((s) => s.id).filter((id) => covered.has(id)),
      answersCollected,
      northStarGoal,
      progressPct: 0,
    };
    next.progressPct = computeProgressPct(next);

    return next;
  } catch (err) {
    console.error('[classifier] failed, holding on current section:', err);
    return state;
  }
}
