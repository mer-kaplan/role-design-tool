# Role Design Tool

A hiring manager logs in, starts a role, and has a guided ~25–30 minute conversation with an AI
interviewer constrained by a fixed question spine. At the end it produces a structured **Role
Brief** their recruiter reads before the intake meeting.

This repository implements **Milestone 1** of `docs/Role-Design-Tool-Build-Spec.md`: single-user
email-OTP auth, create a role, run the interview with streaming, generate and view the brief.

## The two files that matter

The product logic lives in plain text, not buried in code:

| File | What it is |
|---|---|
| `prompts/system-prompt.md` | The interviewer's guardrails and the 9-section question spine. Extracted **verbatim** from the "SYSTEM PROMPT / INSTRUCTIONS TO THE MODEL" section of `docs/HM-Role-Design-Intake-Prototype.md`. |
| `prompts/brief-template.md` | The "ROLE BRIEF — OUTPUT TEMPLATE", verbatim from the same document. |

Edit either file and run `npm run seed` to push the change live. No redeploy needed. The seed
script refuses to run if any of the 11 sections has gone missing, so a bad edit can't silently
ship a truncated interview.

`src/lib/brief-schema.ts` is the machine-readable version of the brief template — it is what
guarantees the generated brief comes back in the right shape.

## Setup

You need accounts at [Supabase](https://supabase.com), [Anthropic](https://console.anthropic.com)
and (optionally, for email) [Resend](https://resend.com).

### 1. Install dependencies

```bash
npm install
```

### 2. Create the database

In your Supabase project, open **SQL Editor** and run each file in `supabase/migrations/` in
order, oldest first:

1. `0001_init.sql` — every table, plus Row-Level Security
2. `0002_job_descriptions.sql` — the candidate-facing job description table

Each one is safe to run once. Re-running produces "already exists" errors, which are harmless but
mean nothing new was applied.

### 3. Configure the email login

Supabase generates **both** a magic link and a 6-digit code for every sign-in attempt. The app
accepts either — `/auth/callback` handles the link, and the form on `/login` handles the code. So
login works on a stock project with no SMTP setup.

**Required (works immediately, no SMTP):** under **Authentication → URL Configuration**, set

- **Site URL** → `http://localhost:3000`
- **Redirect URLs** → add `http://localhost:3000/**`

That's it. The stock email contains a link; clicking it signs you in. Note the built-in email
service is rate limited to a couple of messages per hour — fine in practice, since the session
persists once you're in.

**Optional (unlocks the 6-digit code UX and higher limits):** custom SMTP. Supabase gates email
*template editing* behind this, which is why the code can't be shown by default. Under
**Authentication → Emails → SMTP Settings**, enable custom SMTP with host `smtp.resend.com`,
port `465`, username `resend`, and a Resend API key as the password. Then edit the **Magic Link**
template to include the code:

```html
<p>Your Role Design sign-in code is:</p>
<p style="font-size:24px;letter-spacing:4px"><strong>{{ .Token }}</strong></p>
<p>Or <a href="{{ .ConfirmationURL }}">click here to sign in</a>. Expires in 60 minutes.</p>
```

Without a domain verified in Resend, you can only send from `onboarding@resend.dev` and only to
the address your Resend account is registered under — enough for a single test user, not enough
for real hiring managers.

### 4. Fill in your environment variables

```bash
cp .env.local.example .env.local
```

Then fill in the values — see the comments in that file for where each one comes from.
`.env.local` is git-ignored and must never be committed.

### 5. Load the interview prompt into the database

```bash
npm run seed
```

### 6. Run it

```bash
npm run dev
```

Open http://localhost:3000.

## Commands

| Command | What it does |
|---|---|
| `npm run dev` | Start the local development server |
| `npm run build` | Production build (also typechecks) |
| `npm run typecheck` | Typecheck only |
| `npm run lint` | Lint |
| `npm run seed` | Push `prompts/*.md` into the database as the active template |

## How the chat stays server-authoritative

The browser posts only `{ sessionId, message }` to `/api/chat`. It never holds the system prompt,
the interview state, or the transcript — the server reloads all three from Postgres on every turn.
This is what keeps the guardrails enforceable and the API key private.

Three things enforce it:

- `src/components/interview.tsx` overrides the AI SDK's default transport via
  `prepareSendMessagesRequest` so only the session id and newest message are sent.
- `src/lib/env.ts` and `src/lib/ai.ts` import `server-only`, which makes the build **fail** if
  either is ever pulled into client code.
- Row-Level Security means even a compromised client can only read its own rows.

## Architecture notes

- **State machine** (`src/lib/interview.ts`) tracks the current section, what's been captured, and
  the locked north-star goal. A short "state note" is injected into each turn so the model never
  re-asks a question and can check later requirements trace back to the goal.
- **Section advancement** (`src/lib/classifier.ts`) runs on Claude Haiku *after* the response has
  streamed to the user, so it costs no latency. It decides whether a section's requirements are
  genuinely satisfied rather than trusting the main model to self-track — spec §6.2.
- **Brief generation** (`/api/roles/[id]/generate-brief`) is a single call using structured output,
  so the brief's shape is guaranteed rather than parsed out of prose. Both the JSON and a rendered
  Markdown copy are stored.

## Not yet built (Milestones 2–4)

Organizations and sharing, recruiter view and comments, "mark calibrated", the admin template
editor, PDF export, and ATS integration. The database schema and RLS policies already have the
shape for these, so Milestone 2 is a policy change rather than a data migration.
