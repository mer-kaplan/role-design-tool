import Link from 'next/link';
import { redirect } from 'next/navigation';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { NewRoleForm } from '@/components/new-role-form';
import { SignOutButton } from '@/components/sign-out-button';
import { ArchiveRoleButton } from '@/components/archive-role-button';
import { Badge } from '@/components/ui/badge';

const STATUS_LABEL: Record<string, { label: string; variant: 'secondary' | 'default' | 'outline' }> =
  {
    draft: { label: 'Draft', variant: 'outline' },
    in_interview: { label: 'In interview', variant: 'secondary' },
    brief_generated: { label: 'Brief ready', variant: 'default' },
    calibrated: { label: 'Calibrated', variant: 'default' },
    archived: { label: 'Archived', variant: 'outline' },
  };

type Role = {
  id: string;
  title: string;
  status: string;
  north_star_goal: string | null;
};

function destinationFor(role: Role) {
  return role.status === 'brief_generated' || role.status === 'calibrated'
    ? `/roles/${role.id}/brief`
    : `/roles/${role.id}/interview`;
}

function RoleCard({ role, archived }: { role: Role; archived: boolean }) {
  const status = STATUS_LABEL[role.status] ?? { label: role.status, variant: 'outline' as const };

  return (
    <div className="rounded-lg border transition-colors hover:bg-accent/50">
      <div className="flex items-start justify-between gap-2 p-5">
        {/* The link covers the card's content but not the button, so the two
            interactive elements stay siblings rather than nesting. */}
        <Link href={destinationFor(role)} className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="font-medium">{role.title}</h2>
            {!archived && <Badge variant={status.variant}>{status.label}</Badge>}
          </div>
          {role.north_star_goal && (
            <p className="mt-2 text-sm text-muted-foreground">★ {role.north_star_goal}</p>
          )}
        </Link>
        <ArchiveRoleButton roleId={role.id} roleTitle={role.title} archived={archived} />
      </div>
    </div>
  );
}

export default async function DashboardPage({
  searchParams,
}: {
  searchParams: Promise<{ archived?: string }>;
}) {
  const { archived: archivedParam } = await searchParams;
  const showingArchive = archivedParam === '1';

  const supabase = await createSupabaseServerClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect('/login');

  // Row-Level Security scopes both queries to roles the caller is entitled to.
  const { data: activeRoles } = await supabase
    .from('roles_reqs')
    .select('id, title, status, north_star_goal')
    .neq('status', 'archived')
    .order('created_at', { ascending: false });

  const { data: archivedRoles } = await supabase
    .from('roles_reqs')
    .select('id, title, status, north_star_goal')
    .eq('status', 'archived')
    .order('updated_at', { ascending: false });

  const active = (activeRoles ?? []) as Role[];
  const archive = (archivedRoles ?? []) as Role[];

  return (
    <main className="mx-auto min-h-screen w-full max-w-3xl px-6 py-16">
      <header className="flex items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-medium tracking-tight">
            {showingArchive ? 'Archived roles' : 'Your roles'}
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">{user.email}</p>
        </div>
        <SignOutButton />
      </header>

      {showingArchive ? (
        <>
          <div className="mt-10">
            <Link href="/dashboard" className="text-sm underline underline-offset-4">
              ← Back to your roles
            </Link>
          </div>

          <section className="mt-8 space-y-3">
            {archive.length === 0 && (
              <p className="text-sm text-muted-foreground">Nothing archived.</p>
            )}
            {archive.map((role) => (
              <RoleCard key={role.id} role={role} archived />
            ))}
          </section>

          <p className="mt-10 text-xs text-muted-foreground">
            Archiving only hides a role. Its interview, briefs and job descriptions are all still
            here — restoring brings everything back.
          </p>
        </>
      ) : (
        <>
          <div className="mt-10">
            <NewRoleForm />
          </div>

          <section className="mt-12 space-y-3">
            {active.length === 0 && (
              <p className="text-sm text-muted-foreground">
                No roles yet. Starting one takes about 25–30 minutes and produces a brief your
                recruiter reads before you meet.
              </p>
            )}
            {active.map((role) => (
              <RoleCard key={role.id} role={role} archived={false} />
            ))}
          </section>

          {archive.length > 0 && (
            <div className="mt-12 border-t pt-6">
              <Link
                href="/dashboard?archived=1"
                className="text-sm text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
              >
                Archived ({archive.length}) →
              </Link>
            </div>
          )}
        </>
      )}
    </main>
  );
}
