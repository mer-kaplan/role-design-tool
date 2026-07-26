# Role Design Tool

**A guided interview that makes hiring managers define a role — properly — before they meet their recruiter.**

Most hiring managers walk into the first recruiter conversation with a real pain point and a vague
idea. They haven't defined what the role produces, or what *excellent, good, bad and awful* actually
look like in the seat. So the interview loop becomes the place where the role gets figured out —
which burns weeks of recruiter, interviewer and candidate time calibrating against a target that
didn't exist yet.

This tool forces the upfront pass. In ~25–30 minutes of guided, adaptive conversation, an AI
interviewer walks the hiring manager through a fixed 9-section spine and produces a **Role Brief**
the recruiter reads before the intake meeting.

<!--
  SCREENSHOT PLACEHOLDER
  Drop a PNG named `screenshot.png` in the repo root and it will appear here.
  Best shot: the interview screen mid-conversation, with the north-star goal
  pinned under the header and the progress bar part-way along.
-->
<p align="center">
  <img src="screenshot.png" alt="The interview screen: a single calm chat column with the current section, a progress bar, elapsed time, and the north-star goal pinned beneath the header." width="800">
</p>

---

## What makes it different from a form

**One north-star goal, everything derived backwards from it.** Early on the hiring manager commits
to a single sentence — *"Success in this role means someone who ___"* — and it's pinned to the top
of the screen and the brief. Success criteria, competencies, must-haves, the scoring rubric and
sourcing signals are then all worked **backwards** from it. Job descriptions run this in reverse,
starting from a wishlist of skills and hoping it produces output. Any requirement that can't be
traced back to the goal gets flagged.

**It pulls the whole performance spectrum, not just "good."** The interview pushes for concrete,
observable descriptions of *excellent, good, bad and awful* — plus real people who'd excel, a
work-sample benchmark, and an anti-pattern who fails. That gives interviewers a scoring rubric
instead of one fuzzy ideal.

**It argues back.** Vague answers get probed exactly once. Must-have lists get capped around five
and reject-tested one by one. Requirements that look like proxies — a pedigree, a specific tool,
inflated years of experience — get named out loud when they diverge from what the outcomes actually
demand. Surfacing that gap is one of the highest-value moments in the interview.

**It never asks about compensation.** Comp is set by HR, the exec team and the recruiter through
benchmarking. Asking the hiring manager produces an anchor that's usually wrong, so the interview
declines to collect one.

**Gaps stay visible.** Anything not covered is marked `[OPEN — for recruiter]` rather than silently
omitted, so the recruiter knows exactly where to push.

---

## Stack

| Layer | Choice |
|---|---|
| Framework | Next.js 16 (App Router) · React 19 · TypeScript |
| Styling | Tailwind CSS 4 · shadcn/ui |
| Database & auth | Supabase (Postgres, Auth, Row-Level Security) |
| LLM | Anthropic Claude, called server-side only |
| Streaming | Vercel AI SDK |
| Hosting | Vercel |

Models are per-task: **Sonnet** for the live conversation, **Haiku** for cheap background
section-tracking, **Opus** for the one-shot brief synthesis. All three are configurable by
environment variable.

---

## Architecture

The chat is a **server-authoritative state machine**. The browser posts only
`{ sessionId, message }` — it never holds the system prompt, the interview state, or the transcript.
The server reloads all three from Postgres on every turn.

```
Browser (chat UI)
   │  { sessionId, message }        ← nothing else
   ▼
/api/chat  (server)
   │  1. authenticate
   │  2. load transcript + state from Postgres
   │  3. build prompt = [system prompt] + [transcript] + [state note]
   │  4. stream Claude's reply
   │  5. persist the turn, advance the state machine
   ▼
Anthropic API   (key in a server-only env var, never sent to the browser)
```

Three things enforce that boundary:

- The AI SDK's default transport is overridden via `prepareSendMessagesRequest`, so only the session
  id and newest message are ever sent.
- `src/lib/env.ts` and `src/lib/ai.ts` import `server-only`, which makes the build **fail** if either
  is pulled into client code.
- Row-Level Security means even a fully compromised client can only reach its own rows.

**Section advancement** runs on Haiku *after* the response has streamed, so it costs the user no
latency, and it decides whether a section's requirements are genuinely satisfied rather than
trusting the conversational model to self-track.

**Brief generation** is a single call using structured output, so the brief's shape is guaranteed
rather than parsed out of prose. Both the JSON and a rendered Markdown copy are stored.

**The job description** is generated from a deliberately **redacted subset** of the brief. Benchmark
names (real people), the bad/awful descriptions, anti-patterns and calibration notes are never
included in the request — structurally, not by instruction.

---

## The file that is the product

`prompts/system-prompt.md` holds the interviewer's guardrails and the full 9-section question spine.
`prompts/brief-template.md` holds the output template. Both are plain text, not buried in code.

Edit either and run `npm run seed` to push the change live — no redeploy. The app reads the active
template from the database on every turn, so an in-progress interview picks up changes on its next
message. The seed script refuses to run if any of the 11 sections has gone missing, so a bad edit
can't silently ship a truncated interview.

---

## Setup

Requires accounts at [Supabase](https://supabase.com) and
[Anthropic](https://console.anthropic.com). Node 20+.

**1. Install**

```bash
npm install
```

**2. Create the database.** In Supabase, open **SQL Editor** and run each file in
`supabase/migrations/` in order: `0001_init.sql`, then `0002_job_descriptions.sql`. This creates
every table and switches on Row-Level Security.

**3. Configure sign-in.** Under **Authentication → URL Configuration**, set **Site URL** to
`http://localhost:3000` and add `http://localhost:3000/**` to **Redirect URLs**.

Supabase issues both a magic link and a 6-digit code for each sign-in attempt, and the app accepts
either — so login works with no SMTP setup. To show the code in the email you need custom SMTP
(Supabase gates template editing behind it); point it at any provider and add `{{ .Token }}` to the
Magic Link template.

**4. Environment variables**

```bash
cp .env.local.example .env.local
```

| Variable | Where it comes from |
|---|---|
| `ANTHROPIC_API_KEY` | console.anthropic.com → API Keys. **Server-only.** |
| `NEXT_PUBLIC_SUPABASE_URL` | Supabase → Project Settings → Data API |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Same page. Safe in the browser; RLS protects the data. |
| `SUPABASE_SERVICE_ROLE_KEY` | Supabase → Project Settings → API Keys. **Bypasses RLS — treat like a root password.** |
| `ANTHROPIC_CHAT_MODEL` etc. | Optional model overrides; sensible defaults are built in. |

`.env.local` is git-ignored and must never be committed.

**5. Load the interview prompt**

```bash
npm run seed
```

**6. Run**

```bash
npm run dev
```

Open <http://localhost:3000>.

---

## Commands

| Command | What it does |
|---|---|
| `npm run dev` | Local development server |
| `npm run build` | Production build (also typechecks) |
| `npm run typecheck` | Typecheck only |
| `npm run lint` | Lint |
| `npm run seed` | Push `prompts/*.md` into the database as the active template |

---

## Status

This is **Milestone 1** — a single-user vertical slice: email sign-in, create a role, run the
interview with streaming, generate and read the brief, then generate a candidate-facing job
description from it.

Not yet built: organizations and sharing, the recruiter view with comments and "mark calibrated",
an admin editor for the prompt, PDF export, and ATS integration. The schema and RLS policies
already have the shape for these, so multi-user is a policy change rather than a data migration.

---

## Credits

The interview design draws on the scorecard model from Smart & Street's *Who: The A Method for
Hiring*, Greenhouse's structured-hiring guidance, and standard recruiter intake practice.

## License

MIT
