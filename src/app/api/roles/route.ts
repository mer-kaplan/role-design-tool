import { z } from 'zod';
import { handleRoute, requireUser, HttpError } from '@/lib/auth';
import { createSupabaseAdminClient } from '@/lib/supabase/server';

const createRoleSchema = z.object({
  title: z.string().trim().min(1, 'Give the role a title.').max(200),
  function: z.string().trim().max(100).optional(),
  level: z.string().trim().max(100).optional(),
});

/** POST /api/roles — create a new role_req in `draft`. */
export async function POST(request: Request) {
  return handleRoute(async () => {
    const user = await requireUser();

    const parsed = createRoleSchema.safeParse(await request.json());
    if (!parsed.success) {
      throw new HttpError(400, parsed.error.issues[0]?.message ?? 'Invalid request.');
    }

    const admin = createSupabaseAdminClient();
    const { data, error } = await admin
      .from('roles_reqs')
      .insert({
        created_by: user.id,
        title: parsed.data.title,
        function: parsed.data.function || null,
        level: parsed.data.level || null,
        status: 'draft',
      })
      .select('id, title, status')
      .single();

    if (error) throw new HttpError(500, error.message);

    return Response.json({ role: data }, { status: 201 });
  });
}
