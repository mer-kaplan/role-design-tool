'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';

/**
 * Creates the role, immediately starts its interview session, and sends the
 * hiring manager straight into the conversation. Two API calls rather than one
 * so that "resume an existing interview" uses the same start-interview route.
 */
export function NewRoleForm() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);

    try {
      const createRes = await fetch('/api/roles', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title: title.trim() }),
      });
      const created = await createRes.json();
      if (!createRes.ok) throw new Error(created.error ?? 'Could not create the role.');

      const roleId = created.role.id as string;

      const startRes = await fetch(`/api/roles/${roleId}/start-interview`, { method: 'POST' });
      const started = await startRes.json();
      if (!startRes.ok) throw new Error(started.error ?? 'Could not start the interview.');

      router.push(`/roles/${roleId}/interview`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong.');
      setBusy(false);
    }
  }

  if (!open) {
    return <Button onClick={() => setOpen(true)}>Start a new role</Button>;
  }

  return (
    <form onSubmit={submit} className="flex w-full max-w-xl flex-col gap-3 sm:flex-row sm:items-end">
      <div className="flex-1 space-y-2">
        <Label htmlFor="title">What role are you hiring for?</Label>
        <Input
          id="title"
          autoFocus
          required
          placeholder="e.g. Senior Backend Engineer, Payments"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
        />
      </div>
      <div className="flex gap-2">
        <Button type="submit" disabled={busy || !title.trim()}>
          {busy ? 'Starting…' : 'Begin interview'}
        </Button>
        <Button
          type="button"
          variant="ghost"
          onClick={() => {
            setOpen(false);
            setError(null);
          }}
          disabled={busy}
        >
          Cancel
        </Button>
      </div>
      {error && (
        <p className="text-sm text-destructive sm:basis-full" role="alert">
          {error}
        </p>
      )}
    </form>
  );
}
