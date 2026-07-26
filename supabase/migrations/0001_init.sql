-- ===========================================================================
-- Role Design Tool — initial schema
-- Mirrors the data model in the internal build spec (not in this repo).
--
-- Milestone 1 only exercises a single user, but the full multi-user shape is
-- created up front so Milestone 2 (orgs, sharing, recruiter access) is a
-- policy change rather than a migration of live data.
-- ===========================================================================

-- --- Extensions ------------------------------------------------------------
create extension if not exists "pgcrypto";

-- --- Enums -----------------------------------------------------------------
create type member_role as enum ('hiring_manager', 'recruiter', 'admin');

create type req_status as enum (
  'draft',
  'in_interview',
  'brief_generated',
  'calibrated',
  'archived'
);

create type message_role as enum ('system', 'assistant', 'user');

-- --- Shared updated_at trigger --------------------------------------------
create or replace function set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- ===========================================================================
-- organizations
-- ===========================================================================
create table organizations (
  id          uuid primary key default gen_random_uuid(),
  name        text not null,
  domain      text,
  settings    jsonb not null default '{}'::jsonb,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create trigger organizations_updated_at
  before update on organizations
  for each row execute function set_updated_at();

-- ===========================================================================
-- profiles  (1:1 with auth.users)
-- ===========================================================================
create table profiles (
  id           uuid primary key references auth.users (id) on delete cascade,
  email        text not null,
  full_name    text,
  org_id       uuid references organizations (id) on delete set null,
  default_role member_role not null default 'hiring_manager',
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);

create trigger profiles_updated_at
  before update on profiles
  for each row execute function set_updated_at();

-- Auto-create a profile row whenever a new auth user is created.
create or replace function handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, email)
  values (new.id, new.email)
  on conflict (id) do nothing;
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function handle_new_user();

-- ===========================================================================
-- memberships  (a user may hold different roles in different orgs)
-- ===========================================================================
create table memberships (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references profiles (id) on delete cascade,
  org_id     uuid not null references organizations (id) on delete cascade,
  role       member_role not null default 'hiring_manager',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, org_id)
);

create trigger memberships_updated_at
  before update on memberships
  for each row execute function set_updated_at();

-- ===========================================================================
-- templates  (the two "brain" files: system prompt + brief schema)
-- ===========================================================================
create table templates (
  id            uuid primary key default gen_random_uuid(),
  org_id        uuid references organizations (id) on delete cascade,
  name          text not null,
  system_prompt text not null,
  brief_schema  jsonb not null default '{}'::jsonb,
  is_default    boolean not null default false,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

create trigger templates_updated_at
  before update on templates
  for each row execute function set_updated_at();

-- Exactly one global default template (org_id is null).
create unique index templates_one_global_default
  on templates (is_default)
  where is_default and org_id is null;

-- ===========================================================================
-- roles_reqs  (the job being designed)
-- ===========================================================================
create table roles_reqs (
  id                 uuid primary key default gen_random_uuid(),
  org_id             uuid references organizations (id) on delete cascade,
  created_by         uuid not null references profiles (id) on delete cascade,
  assigned_recruiter uuid references profiles (id) on delete set null,
  title              text not null,
  status             req_status not null default 'draft',
  function           text,
  level              text,
  north_star_goal    text,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now()
);

create index roles_reqs_created_by_idx on roles_reqs (created_by, created_at desc);

create trigger roles_reqs_updated_at
  before update on roles_reqs
  for each row execute function set_updated_at();

-- ===========================================================================
-- interview_sessions
-- ===========================================================================
create table interview_sessions (
  id              uuid primary key default gen_random_uuid(),
  role_req_id     uuid not null references roles_reqs (id) on delete cascade,
  template_id     uuid references templates (id) on delete set null,
  state           jsonb not null default '{}'::jsonb,
  started_at      timestamptz not null default now(),
  completed_at    timestamptz,
  elapsed_seconds integer not null default 0,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);

create index interview_sessions_role_req_idx on interview_sessions (role_req_id);

create trigger interview_sessions_updated_at
  before update on interview_sessions
  for each row execute function set_updated_at();

-- ===========================================================================
-- messages
-- ===========================================================================
create table messages (
  id          uuid primary key default gen_random_uuid(),
  session_id  uuid not null references interview_sessions (id) on delete cascade,
  role        message_role not null,
  content     text not null,
  token_usage jsonb,
  section_tag text,
  created_at  timestamptz not null default now()
);

create index messages_session_idx on messages (session_id, created_at);

-- ===========================================================================
-- briefs
-- ===========================================================================
create table briefs (
  id                 uuid primary key default gen_random_uuid(),
  role_req_id        uuid not null references roles_reqs (id) on delete cascade,
  content_json       jsonb not null,
  content_markdown   text not null,
  version            integer not null default 1,
  generated_by_model text,
  edited_by          uuid references profiles (id) on delete set null,
  shared_at          timestamptz,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  unique (role_req_id, version)
);

create index briefs_role_req_idx on briefs (role_req_id, version desc);

create trigger briefs_updated_at
  before update on briefs
  for each row execute function set_updated_at();

-- ===========================================================================
-- brief_comments  (recruiter <-> HM calibration notes; used in Milestone 2)
-- ===========================================================================
create table brief_comments (
  id         uuid primary key default gen_random_uuid(),
  brief_id   uuid not null references briefs (id) on delete cascade,
  author_id  uuid not null references profiles (id) on delete cascade,
  body       text not null,
  resolved   boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger brief_comments_updated_at
  before update on brief_comments
  for each row execute function set_updated_at();

-- ===========================================================================
-- ROW-LEVEL SECURITY
--
-- Enabled on every table. With RLS on and no permissive policy, the default is
-- DENY — so the anon/authenticated roles can only ever reach rows that a
-- policy below explicitly allows.
--
-- Milestone 1 is owner-scoped: you can reach a role_req you created, and the
-- sessions / messages / briefs that hang off it. Milestone 2 widens these to
-- include the assigned recruiter and org admins.
--
-- The server-side service_role key bypasses RLS entirely; it is only ever used
-- in API routes that have already checked the caller's session.
-- ===========================================================================

alter table organizations     enable row level security;
alter table profiles          enable row level security;
alter table memberships       enable row level security;
alter table templates         enable row level security;
alter table roles_reqs        enable row level security;
alter table interview_sessions enable row level security;
alter table messages          enable row level security;
alter table briefs            enable row level security;
alter table brief_comments    enable row level security;

-- --- profiles --------------------------------------------------------------
create policy "own profile is readable"
  on profiles for select
  using (id = (select auth.uid()));

create policy "own profile is updatable"
  on profiles for update
  using (id = (select auth.uid()))
  with check (id = (select auth.uid()));

-- --- organizations ---------------------------------------------------------
create policy "orgs you belong to are readable"
  on organizations for select
  using (
    exists (
      select 1 from memberships m
      where m.org_id = organizations.id
        and m.user_id = (select auth.uid())
    )
  );

-- --- memberships -----------------------------------------------------------
create policy "own memberships are readable"
  on memberships for select
  using (user_id = (select auth.uid()));

-- --- templates -------------------------------------------------------------
-- Global templates (org_id null) are readable by any signed-in user; org
-- templates only by members of that org.
create policy "templates are readable"
  on templates for select
  using (
    org_id is null
    or exists (
      select 1 from memberships m
      where m.org_id = templates.org_id
        and m.user_id = (select auth.uid())
    )
  );

-- --- roles_reqs ------------------------------------------------------------
create policy "own roles are readable"
  on roles_reqs for select
  using (
    created_by = (select auth.uid())
    or assigned_recruiter = (select auth.uid())
  );

create policy "own roles are insertable"
  on roles_reqs for insert
  with check (created_by = (select auth.uid()));

create policy "own roles are updatable"
  on roles_reqs for update
  using (created_by = (select auth.uid()))
  with check (created_by = (select auth.uid()));

create policy "own roles are deletable"
  on roles_reqs for delete
  using (created_by = (select auth.uid()));

-- --- interview_sessions ----------------------------------------------------
create policy "sessions on reachable roles are readable"
  on interview_sessions for select
  using (
    exists (
      select 1 from roles_reqs r
      where r.id = interview_sessions.role_req_id
        and (r.created_by = (select auth.uid()) or r.assigned_recruiter = (select auth.uid()))
    )
  );

-- --- messages --------------------------------------------------------------
create policy "messages on reachable sessions are readable"
  on messages for select
  using (
    exists (
      select 1
      from interview_sessions s
      join roles_reqs r on r.id = s.role_req_id
      where s.id = messages.session_id
        and (r.created_by = (select auth.uid()) or r.assigned_recruiter = (select auth.uid()))
    )
  );

-- --- briefs ----------------------------------------------------------------
create policy "briefs on reachable roles are readable"
  on briefs for select
  using (
    exists (
      select 1 from roles_reqs r
      where r.id = briefs.role_req_id
        and (r.created_by = (select auth.uid()) or r.assigned_recruiter = (select auth.uid()))
    )
  );

create policy "briefs on own roles are updatable"
  on briefs for update
  using (
    exists (
      select 1 from roles_reqs r
      where r.id = briefs.role_req_id and r.created_by = (select auth.uid())
    )
  );

-- --- brief_comments --------------------------------------------------------
create policy "comments on reachable briefs are readable"
  on brief_comments for select
  using (
    exists (
      select 1
      from briefs b
      join roles_reqs r on r.id = b.role_req_id
      where b.id = brief_comments.brief_id
        and (r.created_by = (select auth.uid()) or r.assigned_recruiter = (select auth.uid()))
    )
  );
