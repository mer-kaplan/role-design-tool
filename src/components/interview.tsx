'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useChat } from '@ai-sdk/react';
import { DefaultChatTransport, type UIMessage } from 'ai';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { Progress } from '@/components/ui/progress';

type SessionState = {
  currentSection: string;
  sectionLabel: string;
  sectionNumber: number;
  totalSections: number;
  progressPct: number;
  elapsedMinutes: number;
  targetMinutes: number;
  northStarGoal: string | null;
  isComplete: boolean;
  completedAt: string | null;
};

function textOf(message: UIMessage): string {
  return message.parts
    .filter((p): p is { type: 'text'; text: string } => p.type === 'text')
    .map((p) => p.text)
    .join('');
}

export function Interview({
  roleId,
  sessionId,
  roleTitle,
  initialMessages,
  initialState,
}: {
  roleId: string;
  sessionId: string;
  roleTitle: string;
  initialMessages: UIMessage[];
  initialState: SessionState;
}) {
  const router = useRouter();
  const [state, setState] = useState<SessionState>(initialState);
  const [input, setInput] = useState('');
  const [generating, setGenerating] = useState(false);
  const [undoing, setUndoing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const bottomRef = useRef<HTMLDivElement>(null);

  const refreshState = useCallback(async () => {
    try {
      const res = await fetch(`/api/sessions/${sessionId}/state`);
      if (res.ok) setState(await res.json());
    } catch {
      // Progress display is non-critical; leave the last known state.
    }
  }, [sessionId]);

  /**
   * The transport is what makes this chat server-authoritative.
   *
   * `useChat` would normally POST the entire message history. We override that
   * to send only the session id and the newest message — the server reloads the
   * transcript from Postgres itself. The browser therefore never holds the
   * system prompt or the interview state, and cannot tamper with either.
   */
  const transport = useMemo(
    () =>
      new DefaultChatTransport<UIMessage>({
        api: '/api/chat',
        prepareSendMessagesRequest({ messages }) {
          const last = messages[messages.length - 1];
          return { body: { sessionId, message: last ? textOf(last) : '' } };
        },
      }),
    [sessionId],
  );

  const { messages, sendMessage, setMessages, status } = useChat<UIMessage>({
    transport,
    messages: initialMessages,
    onFinish: () => {
      void refreshState();
    },
    onError: (err) => setError(err.message),
  });

  const busy = status === 'submitted' || status === 'streaming';
  const canGoBack = messages.some((m) => m.role === 'user');

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, busy]);

  function submit(e: React.FormEvent) {
    e.preventDefault();
    const text = input.trim();
    if (!text || busy) return;
    setError(null);
    setInput('');
    void sendMessage({ text });
  }

  /**
   * Step back one turn to rewrite the previous answer.
   *
   * The server owns the rollback — it deletes the turn and restores the state
   * machine's pre-turn snapshot together. We only mirror the result locally and
   * put the old text back in the composer.
   */
  async function goBack() {
    if (busy || undoing) return;
    setUndoing(true);
    setError(null);
    try {
      const res = await fetch(`/api/sessions/${sessionId}/undo`, { method: 'POST' });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error ?? 'Could not go back.');

      const lastUserIndex = messages.map((m) => m.role).lastIndexOf('user');
      if (lastUserIndex !== -1) setMessages(messages.slice(0, lastUserIndex));

      setInput(body.restoredMessage ?? '');
      await refreshState();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong.');
    } finally {
      setUndoing(false);
    }
  }

  async function generateBrief() {
    setGenerating(true);
    setError(null);
    try {
      const res = await fetch(`/api/roles/${roleId}/generate-brief`, { method: 'POST' });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error ?? 'Could not generate the brief.');
      router.push(`/roles/${roleId}/brief`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong.');
      setGenerating(false);
    }
  }

  const overTime = state.elapsedMinutes > state.targetMinutes * 1.2;

  return (
    <div className="flex min-h-screen flex-col">
      {/* Top bar: section name, progress, elapsed time */}
      <header className="sticky top-0 z-10 border-b bg-background/80 backdrop-blur">
        <div className="mx-auto w-full max-w-2xl px-6 py-4">
          <div className="flex items-baseline justify-between gap-4 text-sm">
            <Link
              href="/dashboard"
              className="shrink-0 text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
              title="Your answers are saved — you can come back to this interview any time"
            >
              ← All roles
            </Link>
            <span className={overTime ? 'text-amber-600' : 'text-muted-foreground'}>
              {state.elapsedMinutes} / {state.targetMinutes} min
            </span>
          </div>
          <p className="mt-3 text-sm font-medium">
            {state.isComplete
              ? 'All sections covered'
              : `${state.sectionLabel} · section ${state.sectionNumber} of ${state.totalSections}`}
          </p>
          <Progress value={state.progressPct} className="mt-3 h-1" />
          <p className="mt-2 truncate text-xs text-muted-foreground">{roleTitle}</p>
        </div>
      </header>

      {/* Pinned north-star goal, once locked */}
      {state.northStarGoal && (
        <div className="border-b bg-accent/40">
          <div className="mx-auto w-full max-w-2xl px-6 py-3">
            <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
              ★ The goal
            </p>
            <p className="mt-1 text-sm">{state.northStarGoal}</p>
          </div>
        </div>
      )}

      {/* Conversation */}
      <div className="mx-auto w-full max-w-2xl flex-1 px-6 py-10">
        <div className="space-y-8">
          {messages.map((message) => (
            <div key={message.id}>
              <p className="mb-2 text-xs font-medium uppercase tracking-wide text-muted-foreground">
                {message.role === 'assistant' ? 'Intake' : 'You'}
              </p>
              <div className="whitespace-pre-wrap text-[15px] leading-relaxed">
                {textOf(message)}
              </div>
            </div>
          ))}

          {status === 'submitted' && (
            <p className="text-sm text-muted-foreground">Thinking…</p>
          )}
        </div>
        <div ref={bottomRef} />
      </div>

      {/* Composer */}
      <div className="sticky bottom-0 border-t bg-background">
        <div className="mx-auto w-full max-w-2xl px-6 py-4">
          {error && (
            <p className="mb-3 text-sm text-destructive" role="alert">
              {error}
            </p>
          )}

          <form onSubmit={submit} className="space-y-3">
            <Textarea
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder={'Type your answer… or say “I don’t know” and we’ll flag it for your recruiter'}
              rows={3}
              disabled={busy || generating}
              className="resize-none"
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  submit(e);
                }
              }}
            />
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-1">
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={goBack}
                  disabled={!canGoBack || busy || generating || undoing}
                  title="Delete your last answer and write it again"
                >
                  {undoing ? 'Going back…' : '← Back'}
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={generateBrief}
                  disabled={generating || busy || undoing || messages.length < 3}
                >
                  {generating ? 'Generating brief…' : 'Finish & generate brief'}
                </Button>
              </div>
              <Button type="submit" disabled={busy || generating || undoing || !input.trim()}>
                {busy ? 'Sending…' : 'Send'}
              </Button>
            </div>
          </form>
          <p className="mt-2 text-xs text-muted-foreground">
            Autosaved — close this any time and pick up where you left off. Answering out loud with
            dictation usually gives a better brief than typing.
          </p>
        </div>
      </div>
    </div>
  );
}
