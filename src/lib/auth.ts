import 'server-only';
import type { User } from '@supabase/supabase-js';
import { createSupabaseServerClient, createSupabaseAdminClient } from '@/lib/supabase/server';

export class HttpError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }

  toResponse() {
    return Response.json({ error: this.message }, { status: this.status });
  }
}

/**
 * Establishes who is calling. Every API route starts here.
 * Throws HttpError(401) if there is no valid session.
 */
export async function requireUser(): Promise<User> {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) throw new HttpError(401, 'Not signed in.');
  return user;
}

/**
 * Confirms the caller owns this role_req, then returns it.
 *
 * This is the ownership check that must run before any service-role (RLS
 * bypassing) write. Row-Level Security already covers reads; this covers the
 * privileged path.
 */
export async function requireOwnedRole(userId: string, roleReqId: string) {
  const admin = createSupabaseAdminClient();
  const { data, error } = await admin
    .from('roles_reqs')
    .select('id, title, status, created_by, north_star_goal, org_id')
    .eq('id', roleReqId)
    .maybeSingle();

  if (error) throw new HttpError(500, error.message);
  if (!data) throw new HttpError(404, 'Role not found.');
  if (data.created_by !== userId) throw new HttpError(403, 'You do not have access to this role.');

  return data;
}

/** Confirms the caller owns the role that this interview session belongs to. */
export async function requireOwnedSession(userId: string, sessionId: string) {
  const admin = createSupabaseAdminClient();
  const { data, error } = await admin
    .from('interview_sessions')
    .select('id, role_req_id, state, completed_at, roles_reqs!inner(id, created_by, title, org_id)')
    .eq('id', sessionId)
    .maybeSingle();

  if (error) throw new HttpError(500, error.message);
  if (!data) throw new HttpError(404, 'Interview session not found.');

  const role = data.roles_reqs as unknown as {
    id: string;
    created_by: string;
    title: string;
    org_id: string | null;
  };
  if (role.created_by !== userId) {
    throw new HttpError(403, 'You do not have access to this interview.');
  }

  return { session: data, role };
}

/** Wraps a route handler so thrown HttpErrors become clean JSON responses. */
export async function handleRoute(fn: () => Promise<Response>): Promise<Response> {
  try {
    return await fn();
  } catch (err) {
    if (err instanceof HttpError) return err.toResponse();
    console.error('[api] unhandled error:', err);
    const message = err instanceof Error ? err.message : 'Unexpected server error.';
    return Response.json({ error: message }, { status: 500 });
  }
}
