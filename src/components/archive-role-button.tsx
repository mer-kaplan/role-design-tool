'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Button } from '@/components/ui/button';

/**
 * Archives or restores a role.
 *
 * Deliberately not a delete: nothing is destroyed, so no confirmation dialog is
 * needed and a misclick costs one click to undo. That trade — a reversible
 * action with no friction, rather than a destructive one behind a modal — is
 * why the dashboard has no delete button at all.
 */
export function ArchiveRoleButton({
  roleId,
  roleTitle,
  archived,
}: {
  roleId: string;
  roleTitle: string;
  archived: boolean;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function toggle() {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/roles/${roleId}/archive`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ archived: !archived }),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error ?? 'Could not update this role.');
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-col items-end gap-1">
      <Button
        variant="ghost"
        size="sm"
        onClick={toggle}
        disabled={busy}
        aria-label={
          archived ? `Restore ${roleTitle} to your roles` : `Archive ${roleTitle}`
        }
        title={
          archived
            ? 'Move this back to your active roles'
            : 'Hide this from your dashboard. Nothing is deleted — you can restore it any time.'
        }
        className="text-muted-foreground hover:text-foreground"
      >
        {busy ? '…' : archived ? 'Restore' : 'Archive'}
      </Button>
      {error && (
        <span className="text-xs text-destructive" role="alert">
          {error}
        </span>
      )}
    </div>
  );
}
