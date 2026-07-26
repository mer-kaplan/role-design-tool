import { generateText } from 'ai';
import { handleRoute, requireUser, requireOwnedRole, HttpError } from '@/lib/auth';
import { createSupabaseAdminClient } from '@/lib/supabase/server';
import { getActiveTemplate } from '@/lib/prompts';
import { chatModel } from '@/lib/ai';
import { initialState, buildStateNote } from '@/lib/interview';
import { WRITING_RULES } from '@/lib/writing-rules';

/**
 * POST /api/roles/:id/start-interview
 *
 * Creates the interview session, records the system prompt against it for the
 * audit trail, and generates the interviewer's opening message.
 *
 * If a session already exists for this role, it is returned as-is so the HM can
 * leave and resume — the state lives on the server, not in the browser.
 */
export async function POST(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  return handleRoute(async () => {
    const user = await requireUser();
    const { id: roleReqId } = await params;
    const role = await requireOwnedRole(user.id, roleReqId);

    const admin = createSupabaseAdminClient();

    // Resume an existing session rather than starting over.
    const { data: existing } = await admin
      .from('interview_sessions')
      .select('id')
      .eq('role_req_id', roleReqId)
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle();

    if (existing) {
      return Response.json({ sessionId: existing.id, resumed: true });
    }

    const template = await getActiveTemplate(role.org_id);
    const state = initialState();

    const { data: session, error: sessionError } = await admin
      .from('interview_sessions')
      .insert({
        role_req_id: roleReqId,
        template_id: template.id,
        state,
      })
      .select('id')
      .single();

    if (sessionError) throw new HttpError(500, sessionError.message);

    // Record the exact system prompt used, so a brief can always be traced
    // back to the interview rules that produced it.
    await admin.from('messages').insert({
      session_id: session.id,
      role: 'system',
      content: template.system_prompt,
      section_tag: 'system',
    });

    // Generate the opening turn. The prompt instructs the interviewer to state
    // the deal (~25-30 min, north-star goal first, everything worked backwards
    // from it) and then begin with Section 1.
    const { text, usage } = await generateText({
      model: chatModel(),
      system: `${template.system_prompt}

${WRITING_RULES}`,
      messages: [
        {
          role: 'user',
          content:
            `<system-reminder>\n` +
            `The hiring manager has just opened the tool to design a role titled "${role.title}".\n` +
            `${buildStateNote(state)}\n` +
            `Produce your opening turn now: state the deal as instructed, then ask your first ` +
            `Section 1 question. Do not greet them twice or repeat the title back verbatim.\n` +
            `</system-reminder>`,
        },
      ],
    });

    await admin.from('messages').insert({
      session_id: session.id,
      role: 'assistant',
      content: text,
      section_tag: state.currentSection,
      token_usage: usage ?? null,
    });

    await admin.from('roles_reqs').update({ status: 'in_interview' }).eq('id', roleReqId);

    return Response.json({ sessionId: session.id, resumed: false }, { status: 201 });
  });
}
