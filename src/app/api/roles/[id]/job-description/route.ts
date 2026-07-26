import { generateText } from 'ai';
import { handleRoute, requireUser, requireOwnedRole, HttpError } from '@/lib/auth';
import { createSupabaseAdminClient } from '@/lib/supabase/server';
import { briefModel } from '@/lib/ai';
import { serverEnv } from '@/lib/env';
import type { RoleBrief } from '@/lib/brief-schema';
import { candidateSafeFields, generateJobDescription } from '@/lib/job-description';

// 60s is the ceiling on Vercel's Hobby plan. Brief and job-description
// synthesis are single long calls, so if either starts timing out the fix is a
// plan that allows a longer maxDuration, not a smaller model.
export const maxDuration = 60;

/**
 * POST /api/roles/:id/job-description
 *
 * Turns the internal Role Brief into candidate-facing copy.
 *
 * The redaction and the prompt live in `@/lib/job-description` so that this
 * route and any maintenance script share one definition of what a candidate is
 * allowed to see.
 */
export async function POST(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  return handleRoute(async () => {
    const user = await requireUser();
    const { id: roleReqId } = await params;
    await requireOwnedRole(user.id, roleReqId);

    const admin = createSupabaseAdminClient();

    const { data: brief } = await admin
      .from('briefs')
      .select('id, content_json, version')
      .eq('role_req_id', roleReqId)
      .order('version', { ascending: false })
      .limit(1)
      .maybeSingle();

    if (!brief) {
      throw new HttpError(400, 'Generate the Role Brief first.');
    }

    const safe = candidateSafeFields(brief.content_json as RoleBrief);

    const { markdown: text, leaks, attempts } = await generateJobDescription({
      generate: generateText as never,
      model: briefModel(),
      safe,
    });

    if (leaks.length > 0) {
      console.warn(
        `[job-description] role=${roleReqId} internal terms survived ${attempts} attempts: ${leaks.join(', ')}`,
      );
    }

    const { data: latest } = await admin
      .from('job_descriptions')
      .select('version')
      .eq('role_req_id', roleReqId)
      .order('version', { ascending: false })
      .limit(1)
      .maybeSingle();

    const version = (latest?.version ?? 0) + 1;

    const { data: jd, error } = await admin
      .from('job_descriptions')
      .insert({
        role_req_id: roleReqId,
        brief_id: brief.id,
        content_markdown: text,
        version,
        generated_by_model: serverEnv.briefModel,
      })
      .select('id, version')
      .single();

    if (error) throw new HttpError(500, error.message);

    return Response.json({ jobDescriptionId: jd.id, version }, { status: 201 });
  });
}
