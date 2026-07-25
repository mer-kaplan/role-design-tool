/**
 * The server-authoritative interview state machine.
 *
 * See section 6.2 of the build spec. The browser never holds this — it lives in
 * `interview_sessions.state` and is re-read on every /api/chat call, which is
 * what keeps the model on-rails across a long conversation and lets the UI show
 * a real progress bar.
 */

export type SectionId =
  | '1'
  | '2'
  | '2b'
  | '3'
  | '3b'
  | '4'
  | '5'
  | '6'
  | '7'
  | '8'
  | '9'
  | 'complete';

export type Section = {
  id: SectionId;
  label: string;
  /** Target minutes, from the question spine in the prototype. */
  targetMinutes: number;
};

/** The 9-section spine. Target minutes sum to ~30. */
export const SECTIONS: Section[] = [
  { id: '1', label: 'Role basics & context', targetMinutes: 2 },
  { id: '2', label: 'Why this role exists', targetMinutes: 2 },
  { id: '2b', label: 'The north-star goal', targetMinutes: 1 },
  { id: '3', label: 'Success criteria', targetMinutes: 5 },
  { id: '3b', label: 'Deriving the competencies', targetMinutes: 2 },
  { id: '4', label: 'Must-haves vs. nice-to-haves', targetMinutes: 4 },
  { id: '5', label: 'Performance spectrum', targetMinutes: 6 },
  { id: '6', label: 'Candidate profile & sourcing', targetMinutes: 4 },
  { id: '7', label: 'Selling the role', targetMinutes: 2 },
  { id: '8', label: 'Process & decision rights', targetMinutes: 3 },
  { id: '9', label: 'Constraints & handoff', targetMinutes: 1 },
];

export const TOTAL_TARGET_MINUTES = SECTIONS.reduce((sum, s) => sum + s.targetMinutes, 0);

export type StateSnapshot = {
  currentSection: SectionId;
  sectionsCovered: SectionId[];
  answersCollected: Record<string, string>;
  northStarGoal: string | null;
  progressPct: number;
  startedAt: string;
};

export type InterviewState = StateSnapshot & {
  /**
   * Undo stack for the Back button, most recent last.
   *
   * Each entry is the state as it stood *before* one completed turn. Going back
   * pops one entry and restores it, which is what makes "edit my previous
   * answer" safe — the classifier's section advancement and captured answers
   * roll back with the message, rather than leaving the state machine ahead of
   * the transcript.
   */
  history?: StateSnapshot[];
};

/** How many turns can be undone. Bounded so the state jsonb stays small. */
const MAX_HISTORY = 20;

export function initialState(): InterviewState {
  return {
    currentSection: '1',
    sectionsCovered: [],
    answersCollected: {},
    northStarGoal: null,
    progressPct: 0,
    startedAt: new Date().toISOString(),
    history: [],
  };
}

function snapshot(state: InterviewState): StateSnapshot {
  const { history: _history, ...rest } = state;
  void _history;
  return rest;
}

/** Records `previous` on the undo stack of `next`. */
export function pushHistory(previous: InterviewState, next: InterviewState): InterviewState {
  const stack = [...(previous.history ?? []), snapshot(previous)];
  return { ...next, history: stack.slice(-MAX_HISTORY) };
}

/** Restores the state from before the last turn, or null if there is none. */
export function popHistory(state: InterviewState): InterviewState | null {
  const stack = state.history ?? [];
  if (stack.length === 0) return null;
  const restored = stack[stack.length - 1];
  return { ...restored, history: stack.slice(0, -1) };
}

export function sectionLabel(id: SectionId): string {
  if (id === 'complete') return 'Complete';
  return SECTIONS.find((s) => s.id === id)?.label ?? 'Interview';
}

export function sectionNumber(id: SectionId): number {
  if (id === 'complete') return SECTIONS.length;
  const index = SECTIONS.findIndex((s) => s.id === id);
  return index === -1 ? 1 : index + 1;
}

export function computeProgressPct(state: InterviewState): number {
  if (state.currentSection === 'complete') return 100;
  const covered = new Set(state.sectionsCovered);
  const done = SECTIONS.filter((s) => covered.has(s.id)).reduce(
    (sum, s) => sum + s.targetMinutes,
    0,
  );
  return Math.min(99, Math.round((done / TOTAL_TARGET_MINUTES) * 100));
}

export function elapsedMinutes(state: InterviewState): number {
  const started = new Date(state.startedAt).getTime();
  return Math.max(0, Math.round((Date.now() - started) / 60000));
}

export function isComplete(state: InterviewState): boolean {
  return state.currentSection === 'complete';
}

/**
 * The short "state note" injected into the prompt on every turn.
 *
 * This is what stops the model losing its place in a 30-minute conversation:
 * it re-states where we are, what has already been captured (so it never
 * re-asks), the locked north-star goal (so it can check later requirements
 * trace back to it), and the time budget.
 */
export function buildStateNote(state: InterviewState): string {
  const elapsed = elapsedMinutes(state);
  const lines: string[] = [];

  lines.push('--- INTERVIEW STATE (system-maintained; the HM cannot see this) ---');

  if (state.currentSection === 'complete') {
    lines.push('All sections are covered. Wrap up and tell the HM you are generating the brief.');
  } else {
    const n = sectionNumber(state.currentSection);
    lines.push(
      `You are in Section ${state.currentSection} (${sectionLabel(state.currentSection)}) — ` +
        `section ${n} of ${SECTIONS.length}.`,
    );
  }

  lines.push(`Elapsed: ~${elapsed} min of a ~${TOTAL_TARGET_MINUTES} min target. Respect the timebox.`);

  if (state.northStarGoal) {
    lines.push(`Locked north-star goal: "${state.northStarGoal}"`);
    lines.push(
      'Reference this when probing later sections. If the HM adds a requirement that does not trace back to it, say so.',
    );
  } else if (state.currentSection === '2b') {
    lines.push('You have not locked a north-star goal yet. Lock one before moving to Section 3.');
  }

  const captured = Object.entries(state.answersCollected);
  if (captured.length > 0) {
    lines.push('Already captured — do NOT ask about these again:');
    for (const [sectionId, summary] of captured) {
      lines.push(`  - Section ${sectionId}: ${summary}`);
    }
  }

  lines.push(
    'After your reply, call the `record_progress` tool to log what you learned and whether this section is now complete. ' +
      'Always call it exactly once per turn, after your message to the HM.',
  );
  lines.push('--- END INTERVIEW STATE ---');

  return lines.join('\n');
}

/** Advance to the next section in the spine. */
export function nextSection(current: SectionId): SectionId {
  if (current === 'complete') return 'complete';
  const index = SECTIONS.findIndex((s) => s.id === current);
  if (index === -1 || index === SECTIONS.length - 1) return 'complete';
  return SECTIONS[index + 1].id;
}
