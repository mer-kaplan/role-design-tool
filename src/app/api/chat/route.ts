import { streamText, type ModelMessage } from 'ai';
import { z } from 'zod';
import { handleRoute, requireUser, requireOwnedSession, HttpError } from '@/lib/auth';
import { createSupabaseAdminClient } from '@/lib/supabase/server';
import { getActiveTemplate } from '@/lib/prompts';
import { chatModel } from '@/lib/ai';
import { classifyTurn } from '@/lib/classifier';
import { buildStateNote, pushHistory, type InterviewState } from '@/lib/interview';
import { WRITING_RULES } from '@/lib/writing-rules';

export const maxDuration = 60;

/**
 * Hard cap on turns per interview. A 25-30 minute guided interview is well
 * under this; the cap exists so a runaway client cannot generate unbounded
 * spend against one session.
 */
const MAX_TURNS_PER_SESSION = 120;

const chatRequestSchema = z.object({
  sessionId: z.string().uuid(),
  message: z.string().trim().min(1, 'Message cannot be empty.').max(8000),
});

/**
 * POST /api/chat — the core interview loop.
 *
 * The browser sends ONLY `{ sessionId, message }`. It never holds the system
 * prompt, the interview state, or the transcript, which is what keeps the
 * guardrails enforceable and the API key private (build spec section 3).
 *
 * On each call the server:
 *   1. authenticates and confirms the caller owns this interview
 *   2. loads the transcript and state machine from Postgres
 *   3. builds the prompt: [system prompt] + [transcript] + [state note]
 *   4. streams Claude's reply back to the browser
 *   5. persists the new turn and advances the state machine
 */
export async function POST(request: Request) {
  return handleRoute(async () => {
    const user = await requireUser();

    const parsed = chatRequestSchema.safeParse(await request.json());
    if (!parsed.success) {
      throw new HttpError(400, parsed.error.issues[0]?.message ?? 'Invalid request.');
    }
    const { sessionId, message } = parsed.data;

    const { session, role } = await requireOwnedSession(user.id, sessionId);
    const admin = createSupabaseAdminClient();

    if (session.completed_at) {
      throw new HttpError(409, 'This interview is already complete.');
    }

    // --- Load the transcript ------------------------------------------------
    const { data: history, error: historyError } = await admin
      .from('messages')
      .select('role, content')
      .eq('session_id', sessionId)
      .in('role', ['user', 'assistant'])
      .order('created_at', { ascending: true });

    if (historyError) throw new HttpError(500, historyError.message);

    if ((history?.length ?? 0) >= MAX_TURNS_PER_SESSION) {
      throw new HttpError(
        429,
        'This interview has reached its maximum length. Generate the brief from what you have.',
      );
    }

    const template = await getActiveTemplate(role.org_id);
    const state = session.state as InterviewState;

    // --- Persist the HM's message before calling the model ------------------
    // If the model call fails, their input is not lost.
    await admin.from('messages').insert({
      session_id: sessionId,
      role: 'user',
      content: message,
      section_tag: state.currentSection,
    });

    // --- Build the prompt ---------------------------------------------------
    // The state note is injected only for THIS turn and is never stored in the
    // transcript. Keeping it after the stable history preserves the cacheable
    // prefix and puts the volatile content last.
    const modelMessages: ModelMessage[] = [
      ...(history ?? []).map((m) => ({
        role: m.role as 'user' | 'assistant',
        content: m.content,
      })),
      {
        role: 'user' as const,
        content: `<system-reminder>\n${buildStateNote(state)}\n</system-reminder>\n\n${message}`,
      },
    ];

    const result = streamText({
      model: chatModel(),
      system: `${template.system_prompt}

${WRITING_RULES}`,
      messages: modelMessages,

      async onFinish({ text, usage }) {
        try {
          await admin.from('messages').insert({
            session_id: sessionId,
            role: 'assistant',
            content: text,
            section_tag: state.currentSection,
            token_usage: usage ?? null,
          });

          // Advance the state machine on the cheap model, after the response
          // has already reached the HM — so this costs them no latency.
          const classified = await classifyTurn({
            state,
            hmMessage: message,
            interviewerMessage: text,
          });

          // Record the pre-turn state so the Back button can roll the state
          // machine back in step with the transcript.
          const nextState = pushHistory(state, classified);

          await admin
            .from('interview_sessions')
            .update({
              state: nextState,
              elapsed_seconds: Math.round(
                (Date.now() - new Date(nextState.startedAt).getTime()) / 1000,
              ),
            })
            .eq('id', sessionId);

          // Pin the north-star goal onto the role itself once it is locked.
          if (nextState.northStarGoal && nextState.northStarGoal !== state.northStarGoal) {
            await admin
              .from('roles_reqs')
              .update({ north_star_goal: nextState.northStarGoal })
              .eq('id', role.id);
          }
        } catch (err) {
          console.error('[api/chat] failed to persist turn:', err);
        }
      },
    });

    // Keeps onFinish running even if the browser disconnects mid-stream, so a
    // closed tab cannot desynchronise the transcript from the state machine.
    result.consumeStream();

    return result.toUIMessageStreamResponse();
  });
}
