import { handleRoute, requireUser, requireOwnedSession, HttpError } from '@/lib/auth';
import { createSupabaseAdminClient } from '@/lib/supabase/server';
import { popHistory, type InterviewState } from '@/lib/interview';

/**
 * POST /api/sessions/:id/undo
 *
 * Steps the interview back one turn so the hiring manager can rewrite their
 * previous answer.
 *
 * Deletes the last hiring-manager message and everything the interviewer said
 * after it, then restores the state machine to its pre-turn snapshot. Both must
 * move together — rolling back the transcript while leaving the state machine
 * ahead would make the interviewer skip a section it never actually covered.
 *
 * Returns the deleted message text so the composer can be pre-filled with it.
 */
export async function POST(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  return handleRoute(async () => {
    const user = await requireUser();
    const { id: sessionId } = await params;
    const { session } = await requireOwnedSession(user.id, sessionId);

    if (session.completed_at) {
      throw new HttpError(409, 'This interview is already complete.');
    }

    const admin = createSupabaseAdminClient();

    // The most recent thing the hiring manager said.
    const { data: lastUser, error: lastUserError } = await admin
      .from('messages')
      .select('id, content, created_at')
      .eq('session_id', sessionId)
      .eq('role', 'user')
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle();

    if (lastUserError) throw new HttpError(500, lastUserError.message);
    if (!lastUser) {
      throw new HttpError(400, 'There is no previous answer to go back to.');
    }

    const state = session.state as InterviewState;

    if (state.history === undefined) {
      // Started before undo history existed, so there is no snapshot to restore.
      throw new HttpError(
        409,
        'Going back isn\'t available for interviews started before this feature was added. ' +
          'It works on any interview started from now on.',
      );
    }

    const restored = popHistory(state);
    if (!restored) {
      // The transcript has a turn the state machine never recorded — most
      // likely the turn is still streaming. Refuse rather than desynchronise.
      throw new HttpError(
        409,
        'That turn is still being processed. Give it a moment and try again.',
      );
    }

    // Delete the hiring manager's message and everything after it (the
    // interviewer's reply to it).
    const { error: deleteError } = await admin
      .from('messages')
      .delete()
      .eq('session_id', sessionId)
      .gte('created_at', lastUser.created_at);

    if (deleteError) throw new HttpError(500, deleteError.message);

    const { error: stateError } = await admin
      .from('interview_sessions')
      .update({ state: restored })
      .eq('id', sessionId);

    if (stateError) throw new HttpError(500, stateError.message);

    // The north-star goal is pinned onto the role; unpin it if this undo
    // rolled back past the point where it was locked.
    if (state.northStarGoal && !restored.northStarGoal) {
      await admin
        .from('roles_reqs')
        .update({ north_star_goal: null })
        .eq('id', session.role_req_id);
    }

    return Response.json({ restoredMessage: lastUser.content });
  });
}
