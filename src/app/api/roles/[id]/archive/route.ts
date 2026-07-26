import { z } from 'zod';
import { handleRoute, requireUser, requireOwnedRole, HttpError } from '@/lib/auth';
import { createSupabaseAdminClient } from '@/lib/supabase/server';
import type { SupabaseClient } from '@supabase/supabase-js';

const bodySchema = z.object({ archived: z.boolean() });

/**
 * Works out what a role's status should be when it comes back from the archive.
 *
 * Archiving overwrites `status`, so restoring can't simply put the old value
 * back. Deriving it from what actually exists is more reliable than remembering
 * it would be: a role with a brief returns as `brief_generated`, one with an
 * interview underway as `in_interview`, and an untouched one as `draft`.
 *
 * (Milestone 2 adds `calibrated`. When it does, this needs a check for it —
 * otherwise a calibrated role would return as merely `brief_generated`.)
 */
async function deriveStatus(admin: SupabaseClient, roleReqId: string) {
  const { data: brief } = await admin
    .from('briefs')
    .select('id')
    .eq('role_req_id', roleReqId)
    .limit(1)
    .maybeSingle();
  if (brief) return 'brief_generated';

  const { data: session } = await admin
    .from('interview_sessions')
    .select('id')
    .eq('role_req_id', roleReqId)
    .limit(1)
    .maybeSingle();
  if (session) return 'in_interview';

  return 'draft';
}

/**
 * POST /api/roles/:id/archive — body `{ archived: boolean }`
 *
 * Archiving hides a role from the dashboard. Nothing is destroyed: the
 * interview transcript, every brief version and any job description stay
 * exactly where they are, and restoring brings the role back intact.
 *
 * Only the hiring manager who created the role can do this. This route runs on
 * the service-role client, which bypasses row-level security, so
 * `requireOwnedRole` is the enforcement that matters here and must not be
 * removed. The database's `own roles are updatable` policy is the independent
 * second layer, covering anything that reaches the table directly rather than
 * through this route.
 */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  return handleRoute(async () => {
    const user = await requireUser();
    const { id: roleReqId } = await params;
    await requireOwnedRole(user.id, roleReqId);

    const parsed = bodySchema.safeParse(await request.json());
    if (!parsed.success) throw new HttpError(400, 'Invalid request.');

    const admin = createSupabaseAdminClient();

    const status = parsed.data.archived
      ? 'archived'
      : await deriveStatus(admin, roleReqId);

    const { error } = await admin
      .from('roles_reqs')
      .update({ status })
      .eq('id', roleReqId);

    if (error) throw new HttpError(500, error.message);

    return Response.json({ status });
  });
}
