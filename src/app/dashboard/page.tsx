import Link from 'next/link';
import { redirect } from 'next/navigation';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { NewRoleForm } from '@/components/new-role-form';
import { SignOutButton } from '@/components/sign-out-button';
import { Badge } from '@/components/ui/badge';

const STATUS_LABEL: Record<string, { label: string; variant: 'secondary' | 'default' | 'outline' }> =
  {
    draft: { label: 'Draft', variant: 'outline' },
    in_interview: { label: 'In interview', variant: 'secondary' },
    brief_generated: { label: 'Brief ready', variant: 'default' },
    calibrated: { label: 'Calibrated', variant: 'default' },
    archived: { label: 'Archived', variant: 'outline' },
  };

export default async function DashboardPage() {
  const supabase = await createSupabaseServerClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect('/login');

  // Row-Level Security scopes this to roles the caller is entitled to see.
  const { data: roles } = await supabase
    .from('roles_reqs')
    .select('id, title, status, north_star_goal, created_at')
    .order('created_at', { ascending: false });

  return (
    <main className="mx-auto min-h-screen w-full max-w-3xl px-6 py-16">
      <header className="flex items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-medium tracking-tight">Your roles</h1>
          <p className="mt-1 text-sm text-muted-foreground">{user.email}</p>
        </div>
        <SignOutButton />
      </header>

      <div className="mt-10">
        <NewRoleForm />
      </div>

      <section className="mt-12 space-y-3">
        {(roles ?? []).length === 0 && (
          <p className="text-sm text-muted-foreground">
            No roles yet. Starting one takes about 25–30 minutes and produces a brief your
            recruiter reads before you meet.
          </p>
        )}

        {(roles ?? []).map((role) => {
          const status = STATUS_LABEL[role.status] ?? { label: role.status, variant: 'outline' };
          const href =
            role.status === 'brief_generated' || role.status === 'calibrated'
              ? `/roles/${role.id}/brief`
              : `/roles/${role.id}/interview`;

          return (
            <Link
              key={role.id}
              href={href}
              className="block rounded-lg border p-5 transition-colors hover:bg-accent/50"
            >
              <div className="flex items-start justify-between gap-4">
                <h2 className="font-medium">{role.title}</h2>
                <Badge variant={status.variant}>{status.label}</Badge>
              </div>
              {role.north_star_goal && (
                <p className="mt-2 text-sm text-muted-foreground">
                  ★ {role.north_star_goal}
                </p>
              )}
            </Link>
          );
        })}
      </section>
    </main>
  );
}
