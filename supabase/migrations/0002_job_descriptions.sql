-- ===========================================================================
-- Role Design Tool — job descriptions
--
-- A candidate-facing job description generated from a Role Brief.
--
-- Kept in its own table rather than a column on `briefs` because the two have
-- different audiences and different lifecycles: the brief is an internal,
-- candid document (it names real employees as benchmarks and describes what a
-- bad hire looks like), while this is public-facing copy. Separating them makes
-- it structurally harder to leak the former into the latter.
-- ===========================================================================

create table job_descriptions (
  id                 uuid primary key default gen_random_uuid(),
  role_req_id        uuid not null references roles_reqs (id) on delete cascade,
  brief_id           uuid references briefs (id) on delete set null,
  content_markdown   text not null,
  version            integer not null default 1,
  generated_by_model text,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  unique (role_req_id, version)
);

create index job_descriptions_role_req_idx
  on job_descriptions (role_req_id, version desc);

create trigger job_descriptions_updated_at
  before update on job_descriptions
  for each row execute function set_updated_at();

alter table job_descriptions enable row level security;

create policy "job descriptions on reachable roles are readable"
  on job_descriptions for select
  using (
    exists (
      select 1 from roles_reqs r
      where r.id = job_descriptions.role_req_id
        and (r.created_by = (select auth.uid()) or r.assigned_recruiter = (select auth.uid()))
    )
  );
