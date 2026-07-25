'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { Button } from '@/components/ui/button';
import { DocumentActions } from '@/components/document-actions';

/**
 * What to do once the brief exists.
 *
 * The brief is the input to the next piece of work, not the end of the flow —
 * so this sits at the bottom of the brief and offers the concrete next actions
 * rather than leaving a dead end.
 */
export function BriefNextSteps({
  roleId,
  markdown,
  filename,
  hasJobDescription,
}: {
  roleId: string;
  markdown: string;
  filename: string;
  hasJobDescription: boolean;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function generate() {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/roles/${roleId}/job-description`, { method: 'POST' });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error ?? 'Could not generate the job description.');
      router.push(`/roles/${roleId}/job-description`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong.');
      setBusy(false);
    }
  }

  return (
    <section className="mt-16 rounded-lg border p-6">
      <h2 className="text-sm font-medium uppercase tracking-wide text-muted-foreground">
        Next steps
      </h2>

      <div className="mt-5 space-y-5">
        <div>
          <p className="text-sm font-medium">Write the job post</p>
          <p className="mt-1 text-sm text-muted-foreground">
            Turns this brief into candidate-facing copy. Internal-only content — the people you
            named as benchmarks, what a bad hire looks like, and your calibration notes — is
            stripped out before anything is sent.
          </p>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <Button onClick={generate} disabled={busy}>
              {busy
                ? 'Writing…'
                : hasJobDescription
                  ? 'Regenerate job description'
                  : 'Generate a candidate-facing job description'}
            </Button>
            {hasJobDescription && (
              <Link
                href={`/roles/${roleId}/job-description`}
                className="text-sm underline underline-offset-4"
              >
                View the current one
              </Link>
            )}
          </div>
        </div>

        <div>
          <p className="text-sm font-medium">Send it to your recruiter</p>
          <p className="mt-1 text-sm text-muted-foreground">
            Copy the brief or download it as a file to paste into email or Slack. Sharing directly
            from here is coming later.
          </p>
          <div className="mt-3">
            <DocumentActions markdown={markdown} filename={filename} />
          </div>
        </div>
      </div>

      {error && (
        <p className="mt-4 text-sm text-destructive" role="alert">
          {error}
        </p>
      )}
    </section>
  );
}
