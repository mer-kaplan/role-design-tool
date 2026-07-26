import { generateText } from 'ai';
import { handleRoute, requireUser, requireOwnedRole, HttpError } from '@/lib/auth';
import { createSupabaseAdminClient } from '@/lib/supabase/server';
import { briefModel } from '@/lib/ai';
import { serverEnv } from '@/lib/env';
import type { RoleBrief } from '@/lib/brief-schema';

// 60s is the ceiling on Vercel's Hobby plan. Brief and job-description
// synthesis are single long calls, so if either starts timing out the fix is a
// plan that allows a longer maxDuration, not a smaller model.
export const maxDuration = 60;

/**
 * The brief is an internal document. These fields must never reach a
 * candidate-facing job description:
 *
 *  - `benchmarks.people` names real employees and named individuals at other
 *    companies (confidential HR data — build spec section 8).
 *  - `performance_spectrum.bad` / `.awful` and `benchmarks.anti_pattern`
 *    describe failure, which reads as hostile in a job ad.
 *  - `profile_gap_flags` and `calibration_flags` are notes about the hiring
 *    manager's own reasoning, written for their recruiter.
 *  - `benchmarks.top_signal` is explicitly the thing they can't articulate.
 *  - `sourcing_signals.titles_to_exclude` reads as disqualifying to candidates.
 *  - `process.decision_maker` names internal staff.
 *
 * Rather than sending the whole brief and trusting the instruction to hold, we
 * build a redacted payload containing only the candidate-safe fields. The
 * excluded content never enters the request at all.
 */
function candidateSafeFields(b: RoleBrief) {
  return {
    role_title: b.role_title,
    team: b.team,
    level: b.level,
    location: b.location,
    target_start: b.target_start,
    goal: b.goal,
    mission: b.mission,
    outcomes_90_days: b.outcomes_90_days,
    outcomes_6_12_months: b.outcomes_6_12_months,
    arc_30_60_90: b.arc_30_60_90,
    must_haves: b.must_haves,
    nice_to_haves: b.nice_to_haves,
    what_excellent_looks_like: b.performance_spectrum.excellent,
    target_backgrounds: b.sourcing_signals.target_backgrounds,
    adjacent_backgrounds: b.sourcing_signals.adjacent_backgrounds,
    why_the_best_person_wants_this: b.pitch.why_the_best_person_wants_this,
    growth_path: b.pitch.growth_path,
    likely_objections: b.pitch.likely_objections,
    interview_process: b.process.interviewers,
    timeline: b.process.timeline_constraints,
  };
}

/**
 * POST /api/roles/:id/job-description
 *
 * Turns the internal Role Brief into candidate-facing copy.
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

    const { text } = await generateText({
      model: briefModel(),
      system: [
        'You write candidate-facing job descriptions. You are given the candidate-safe subset of',
        'an internal hiring brief and you turn it into copy a strong candidate would actually want',
        'to read.',
        '',
        'Rules:',
        '- Write for the candidate, in second person ("you"). Never mention "the hiring manager",',
        '  "the brief", or the interview that produced this.',
        '- Lead with the work and the impact, not the company boilerplate. The north-star goal is',
        '  the single most important thing to communicate — open with what this person will produce.',
        '- Turn outcomes into "What you\'ll do" and must-haves into "What we\'re looking for".',
        '  Phrase requirements as capabilities, not as filters. Keep the must-have list short.',
        '- Include a short, honest "Why this role" section from the pitch and growth path. If the',
        '  brief recorded likely objections, address them as reassurance rather than repeating them',
        '  as objections.',
        '- Never invent facts. If a field is marked "[OPEN — for recruiter]" or is empty, leave that',
        '  topic out entirely rather than guessing. Do not invent a company name, a mission',
        '  statement, benefits, or perks that were not given to you.',
        '- Never state a salary, a salary range, or any compensation detail. If a range is legally',
        '  required in the posting market, write "[Comp range — to be added by recruiter]" so a',
        '  human fills it in.',
        '- No hype, no "rockstar"/"ninja", no long adjective lists, no emoji.',
        '',
        'Output GitHub-flavoured Markdown starting with a level-1 heading of the role title. No',
        'preamble, no explanation of what you produced — just the job description itself.',
      ].join('\n'),
      prompt:
        'Here is the candidate-safe content from the internal brief, as JSON:\n\n' +
        JSON.stringify(safe, null, 2),
    });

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
