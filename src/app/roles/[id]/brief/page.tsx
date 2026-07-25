import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { DocumentActions } from '@/components/document-actions';
import { BriefNextSteps } from '@/components/brief-next-steps';
import { Separator } from '@/components/ui/separator';
import type { RoleBrief } from '@/lib/brief-schema';
import { OPEN_MARKER } from '@/lib/brief-schema';

/** Turns a role title into a safe download filename stem. */
function slugify(value: string) {
  return (
    value
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 60) || 'role'
  );
}

function isOpen(value: string) {
  return value.trim() === OPEN_MARKER || value.trim().toUpperCase().startsWith('[OPEN');
}

/** Renders a value, styling unanswered fields so gaps are obvious at a glance. */
function Value({ children }: { children: string }) {
  if (isOpen(children)) {
    return <span className="text-amber-600">{children}</span>;
  }
  return <span>{children}</span>;
}

function Field({ label, value }: { label: string; value: string }) {
  return (
    <div className="grid gap-1 sm:grid-cols-[10rem_1fr] sm:gap-4">
      <dt className="text-sm text-muted-foreground">{label}</dt>
      <dd className="text-sm">
        <Value>{value}</Value>
      </dd>
    </div>
  );
}

function List({ items, empty = 'None captured.' }: { items: string[]; empty?: string }) {
  if (items.length === 0) return <p className="text-sm text-muted-foreground">{empty}</p>;
  return (
    <ul className="space-y-1.5">
      {items.map((item, i) => (
        <li key={i} className="text-sm leading-relaxed">
          <span className="mr-2 text-muted-foreground">·</span>
          <Value>{item}</Value>
        </li>
      ))}
    </ul>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="space-y-3">
      <h2 className="text-sm font-medium uppercase tracking-wide text-muted-foreground">{title}</h2>
      {children}
    </section>
  );
}

export default async function BriefPage({ params }: { params: Promise<{ id: string }> }) {
  const { id: roleId } = await params;
  const supabase = await createSupabaseServerClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect('/login');

  const { data: role } = await supabase
    .from('roles_reqs')
    .select('id, title')
    .eq('id', roleId)
    .maybeSingle();
  if (!role) notFound();

  const { data: briefRow } = await supabase
    .from('briefs')
    .select('id, content_json, content_markdown, version, generated_by_model, created_at')
    .eq('role_req_id', roleId)
    .order('version', { ascending: false })
    .limit(1)
    .maybeSingle();

  if (!briefRow) {
    return (
      <main className="mx-auto min-h-screen w-full max-w-2xl px-6 py-16">
        <h1 className="text-2xl font-medium tracking-tight">{role.title}</h1>
        <p className="mt-4 text-sm text-muted-foreground">
          No brief has been generated for this role yet.
        </p>
        <Link
          href={`/roles/${roleId}/interview`}
          className="mt-6 inline-block text-sm underline underline-offset-4"
        >
          Go to the interview
        </Link>
      </main>
    );
  }

  const b = briefRow.content_json as RoleBrief;

  const { data: existingJd } = await supabase
    .from('job_descriptions')
    .select('id')
    .eq('role_req_id', roleId)
    .order('version', { ascending: false })
    .limit(1)
    .maybeSingle();

  const filename = `${slugify(b.role_title)}-brief.md`;

  return (
    <main className="mx-auto min-h-screen w-full max-w-2xl px-6 py-16">
      <div className="flex items-start justify-between gap-4">
        <div>
          <Link
            href="/dashboard"
            className="text-sm text-muted-foreground underline-offset-4 hover:underline"
          >
            ← All roles
          </Link>
          <h1 className="mt-3 text-2xl font-medium tracking-tight">{b.role_title}</h1>
        </div>
        <DocumentActions markdown={briefRow.content_markdown} filename={filename} />
      </div>

      {/* Header block */}
      <dl className="mt-8 space-y-2">
        <Field label="Team" value={b.team} />
        <Field label="Reports to" value={b.reports_to} />
        <Field label="Level" value={b.level} />
        <Field label="Type" value={b.role_type} />
        <Field label="Location" value={b.location} />
        <Field label="Target start" value={b.target_start} />
      </dl>

      {/* ★ The goal — pinned at the top in a highlighted card */}
      <div className="mt-10 rounded-lg border bg-accent/40 p-6">
        <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
          ★ The goal (north star)
        </p>
        <p className="mt-3 text-base font-medium leading-relaxed">{b.goal}</p>
        <p className="mt-3 text-xs text-muted-foreground">
          Everything below is worked backwards from this one sentence. Any requirement that
          can&apos;t be traced to it is flagged.
        </p>
      </div>

      <div className="mt-12 space-y-12">
        <Section title="1. Mission">
          <p className="text-sm leading-relaxed">
            <Value>{b.mission}</Value>
          </p>
        </Section>

        <Separator />

        <Section title="2. Outcomes — what success delivers">
          <div className="space-y-4">
            <div>
              <p className="mb-2 text-sm font-medium">By 90 days</p>
              <List items={b.outcomes_90_days} />
            </div>
            <div>
              <p className="mb-2 text-sm font-medium">By 6–12 months</p>
              <List items={b.outcomes_6_12_months} />
            </div>
            <div>
              <p className="mb-2 text-sm font-medium">30 / 60 / 90 arc</p>
              <p className="text-sm leading-relaxed">
                <Value>{b.arc_30_60_90}</Value>
              </p>
            </div>
          </div>
        </Section>

        <Separator />

        <Section title="2b. Competencies derived from those outcomes">
          <List items={b.derived_competencies} />
          <div className="rounded-md border border-amber-300/60 bg-amber-50/50 p-4 dark:bg-amber-950/20">
            <p className="mb-2 text-sm font-medium">Profile-gap flag</p>
            <List
              items={b.profile_gap_flags}
              empty="No material divergence between the derived profile and the hiring manager's initial assumption."
            />
          </div>
        </Section>

        <Separator />

        <Section title="3. Must-haves">
          <List items={b.must_haves} />
        </Section>

        <Section title="4. Nice-to-haves / trainable">
          <List items={b.nice_to_haves} />
        </Section>

        <Separator />

        <Section title="5. Performance spectrum & benchmarks">
          <dl className="space-y-3">
            <Field label="Excellent" value={b.performance_spectrum.excellent} />
            <Field label="Good" value={b.performance_spectrum.good} />
            <Field label="Bad" value={b.performance_spectrum.bad} />
            <Field label="Awful (early tells)" value={b.performance_spectrum.awful} />
          </dl>
          <div className="mt-6 space-y-4">
            <div>
              <p className="mb-2 text-sm font-medium">People who&apos;d crush it</p>
              <List items={b.benchmarks.people} />
            </div>
            <dl className="space-y-3">
              <Field label="Work-sample calibre" value={b.benchmarks.work_sample} />
              <Field label="Anti-pattern" value={b.benchmarks.anti_pattern} />
              <Field label="Most-weighted signal" value={b.benchmarks.top_signal} />
            </dl>
          </div>
        </Section>

        <Separator />

        <Section title="6. Sourcing signals">
          <div className="space-y-4">
            <div>
              <p className="mb-2 text-sm font-medium">Target companies / backgrounds</p>
              <List items={b.sourcing_signals.target_backgrounds} />
            </div>
            <div>
              <p className="mb-2 text-sm font-medium">Adjacent backgrounds that work</p>
              <List items={b.sourcing_signals.adjacent_backgrounds} />
            </div>
            <div>
              <p className="mb-2 text-sm font-medium">Titles to search</p>
              <List items={b.sourcing_signals.titles_to_search} />
            </div>
            <div>
              <p className="mb-2 text-sm font-medium">Titles to exclude</p>
              <List items={b.sourcing_signals.titles_to_exclude} />
            </div>
          </div>
        </Section>

        <Separator />

        <Section title="7. The pitch">
          <dl className="space-y-3">
            <Field label="Why the best person wants this" value={b.pitch.why_the_best_person_wants_this} />
            <Field label="Growth path" value={b.pitch.growth_path} />
          </dl>
          <div className="mt-4">
            <p className="mb-2 text-sm font-medium">Likely objections + answers</p>
            <List items={b.pitch.likely_objections} />
          </div>
        </Section>

        <Separator />

        <Section title="8. Process & decision rights">
          <div>
            <p className="mb-2 text-sm font-medium">Interviewers + what each assesses</p>
            <List items={b.process.interviewers} />
          </div>
          <dl className="mt-4 space-y-3">
            <Field label="Final decision-maker" value={b.process.decision_maker} />
            <Field label="Timeline / constraints" value={b.process.timeline_constraints} />
          </dl>
        </Section>

        <Separator />

        <Section title="9. Calibration flags for the recruiter">
          <div className="space-y-4">
            <div>
              <p className="mb-2 text-sm font-medium">Where to pressure-test</p>
              <List items={b.calibration_flags} empty="Nothing flagged." />
            </div>
            <div>
              <p className="mb-2 text-sm font-medium">Open questions</p>
              <List items={b.open_questions} empty="None." />
            </div>
            <dl>
              <Field label="Wants challenged" value={b.wants_challenged} />
            </dl>
          </div>
        </Section>
      </div>

      <BriefNextSteps
        roleId={roleId}
        markdown={briefRow.content_markdown}
        filename={filename}
        hasJobDescription={Boolean(existingJd)}
      />

      <p className="mt-8 text-xs text-muted-foreground">
        Version {briefRow.version} · generated by {briefRow.generated_by_model} ·{' '}
        {new Date(briefRow.created_at).toLocaleString()}
      </p>
    </main>
  );
}
