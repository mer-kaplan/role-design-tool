import { generateObject } from 'ai';
import { handleRoute, requireUser, requireOwnedRole, HttpError } from '@/lib/auth';
import { createSupabaseAdminClient } from '@/lib/supabase/server';
import { getActiveTemplate } from '@/lib/prompts';
import { briefModel } from '@/lib/ai';
import { briefSchema } from '@/lib/brief-schema';
import { renderBriefMarkdown } from '@/lib/brief-markdown';
import { serverEnv } from '@/lib/env';
import type { InterviewState } from '@/lib/interview';

// 60s is the ceiling on Vercel's Hobby plan. Brief and job-description
// synthesis are single long calls, so if either starts timing out the fix is a
// plan that allows a longer maxDuration, not a smaller model.
export const maxDuration = 60;

/**
 * POST /api/roles/:id/generate-brief
 *
 * One-shot synthesis. Returns the brief as structured JSON matching
 * `src/lib/brief-schema.ts`, so the shape is guaranteed rather than parsed out
 * of prose (build spec section 6.3). Both the JSON and a rendered Markdown copy
 * are stored.
 */
export async function POST(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  return handleRoute(async () => {
    const user = await requireUser();
    const { id: roleReqId } = await params;
    const role = await requireOwnedRole(user.id, roleReqId);

    const admin = createSupabaseAdminClient();

    const { data: session } = await admin
      .from('interview_sessions')
      .select('id, state')
      .eq('role_req_id', roleReqId)
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle();

    if (!session) throw new HttpError(400, 'No interview has been run for this role yet.');

    const { data: transcript, error: transcriptError } = await admin
      .from('messages')
      .select('role, content')
      .eq('session_id', session.id)
      .in('role', ['user', 'assistant'])
      .order('created_at', { ascending: true });

    if (transcriptError) throw new HttpError(500, transcriptError.message);
    if (!transcript || transcript.length < 2) {
      throw new HttpError(400, 'The interview is too short to produce a brief.');
    }

    const template = await getActiveTemplate(role.org_id);
    const state = session.state as InterviewState;

    const briefTemplateMarkdown =
      (template.brief_schema as { template_markdown?: string })?.template_markdown ?? '';

    const conversation = transcript
      .map((m) => `${m.role === 'user' ? 'HIRING MANAGER' : 'INTAKE'}: ${m.content}`)
      .join('\n\n');

    const { object, usage } = await generateObject({
      model: briefModel(),
      schema: briefSchema,
      system:
        template.system_prompt +
        '\n\n---\n\nThe interview is now over. Your only remaining job is to produce the Role Brief ' +
        'from the transcript, in the structured form requested. Fill only what you actually learned ' +
        'in the interview — never invent details the hiring manager did not give you. Mark anything ' +
        'you did not learn as exactly "[OPEN — for recruiter]". Keep it tight and skimmable: a ' +
        'recruiter should read it in three minutes.' +
        (briefTemplateMarkdown
          ? `\n\nFor reference, the brief you are filling in follows this template:\n\n${briefTemplateMarkdown}`
          : ''),
      prompt:
        (state.northStarGoal
          ? `The north-star goal locked during the interview was: "${state.northStarGoal}"\n` +
            `Use this verbatim as the goal, and make sure every must-have traces back to it or is flagged.\n\n`
          : '') +
        `Here is the full interview transcript:\n\n${conversation}`,
    });

    const markdown = renderBriefMarkdown(object);

    const { data: latest } = await admin
      .from('briefs')
      .select('version')
      .eq('role_req_id', roleReqId)
      .order('version', { ascending: false })
      .limit(1)
      .maybeSingle();

    const version = (latest?.version ?? 0) + 1;

    const { data: brief, error: briefError } = await admin
      .from('briefs')
      .insert({
        role_req_id: roleReqId,
        content_json: object,
        content_markdown: markdown,
        version,
        generated_by_model: serverEnv.briefModel,
      })
      .select('id, version')
      .single();

    if (briefError) throw new HttpError(500, briefError.message);

    await admin
      .from('roles_reqs')
      .update({
        status: 'brief_generated',
        north_star_goal: state.northStarGoal ?? object.goal,
      })
      .eq('id', roleReqId);

    await admin
      .from('interview_sessions')
      .update({ completed_at: new Date().toISOString() })
      .eq('id', session.id);

    console.log(
      `[generate-brief] role=${roleReqId} version=${version} tokens=${JSON.stringify(usage)}`,
    );

    return Response.json({ briefId: brief.id, version }, { status: 201 });
  });
}
