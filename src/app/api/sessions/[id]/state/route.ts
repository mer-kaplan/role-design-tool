import { handleRoute, requireUser, requireOwnedSession } from '@/lib/auth';
import {
  sectionLabel,
  sectionNumber,
  elapsedMinutes,
  SECTIONS,
  TOTAL_TARGET_MINUTES,
  type InterviewState,
} from '@/lib/interview';

/**
 * GET /api/sessions/:id/state
 *
 * Feeds the interview screen's progress bar. Returns only presentational
 * fields — never the collected answers or the prompt.
 */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  return handleRoute(async () => {
    const user = await requireUser();
    const { id } = await params;
    const { session } = await requireOwnedSession(user.id, id);

    const state = session.state as InterviewState;

    return Response.json({
      currentSection: state.currentSection,
      sectionLabel: sectionLabel(state.currentSection),
      sectionNumber: sectionNumber(state.currentSection),
      totalSections: SECTIONS.length,
      progressPct: state.progressPct ?? 0,
      elapsedMinutes: elapsedMinutes(state),
      targetMinutes: TOTAL_TARGET_MINUTES,
      northStarGoal: state.northStarGoal,
      isComplete: state.currentSection === 'complete',
      completedAt: session.completed_at,
    });
  });
}
