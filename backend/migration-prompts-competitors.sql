-- ===========================================================================
-- Weblyft Design — migration: question panel and competitor aliases
--
-- Run this once in the Supabase SQL editor of an EXISTING project, before
-- deploying the portal build that reads these tables. It is safe to run twice:
-- every object is created if missing and every policy is dropped first.
--
-- backend/schema.sql now contains the same objects for a brand new project.
-- This file exists because schema.sql uses create table if not exists: on a
-- database that already has runs, running schema.sql would not add prompt_id,
-- and would not backfill the panel from the questions already recorded.
--
-- Backfill rules:
--   - one prompt per distinct question, matched on lower(btrim(question)),
--     which is the same expression the unique index uses;
--   - one competitor per distinct name in runs.competitors, with variants
--     left as separate rows for you to merge into aliases later;
--   - every existing run is linked to its prompt where the text matches.
-- Nothing is deleted or rewritten. runs.question is untouched.
-- ===========================================================================

-- 1. Tables -----------------------------------------------------------------

create table if not exists public.prompts (
  id          bigserial primary key,
  client_id   uuid not null references public.clients (id) on delete cascade,
  prompt      text not null,
  intent      text not null default 'commercial' check (intent in
                ('informational', 'problem', 'commercial', 'comparison', 'transactional')),
  active      boolean not null default true,
  sort_order  integer not null default 0,
  created_at  timestamptz not null default now()
);
create unique index if not exists prompts_client_text
  on public.prompts (client_id, lower(btrim(prompt)));
create index if not exists prompts_client_order
  on public.prompts (client_id, sort_order);

create table if not exists public.competitors (
  id          bigserial primary key,
  client_id   uuid not null references public.clients (id) on delete cascade,
  name        text not null,
  aliases     text,
  active      boolean not null default true,
  created_at  timestamptz not null default now()
);
create unique index if not exists competitors_client_name
  on public.competitors (client_id, lower(btrim(name)));

alter table public.runs
  add column if not exists prompt_id bigint references public.prompts (id) on delete set null;
create index if not exists runs_client_prompt on public.runs (client_id, prompt_id);

-- 2. Backfill from what is already recorded ---------------------------------

insert into public.prompts (client_id, prompt)
select distinct client_id, btrim(question)
from public.runs
where btrim(question) <> ''
on conflict do nothing;

insert into public.competitors (client_id, name)
select distinct r.client_id, btrim(x)
from public.runs r
cross join lateral unnest(string_to_array(r.competitors, ',')) as x
where btrim(x) <> ''
on conflict do nothing;

update public.runs r
set prompt_id = p.id
from public.prompts p
where p.client_id = r.client_id
  and lower(btrim(p.prompt)) = lower(btrim(r.question))
  and r.prompt_id is null;

-- 3. Row level security -----------------------------------------------------

alter table public.prompts     enable row level security;
alter table public.competitors enable row level security;

drop policy if exists prompts_read on public.prompts;
create policy prompts_read on public.prompts
  for select to authenticated
  using (
    public.is_admin()
    or (
      client_id = public.my_client()
      and (public.has_service('audit') or public.has_service('monthly'))
    )
  );

drop policy if exists prompts_admin_write on public.prompts;
create policy prompts_admin_write on public.prompts
  for all to authenticated
  using (public.is_admin())
  with check (public.is_admin());

drop policy if exists competitors_read on public.competitors;
create policy competitors_read on public.competitors
  for select to authenticated
  using (
    public.is_admin()
    or (
      client_id = public.my_client()
      and (public.has_service('audit') or public.has_service('monthly'))
    )
  );

drop policy if exists competitors_admin_write on public.competitors;
create policy competitors_admin_write on public.competitors
  for all to authenticated
  using (public.is_admin())
  with check (public.is_admin());

-- 4. Privileges -------------------------------------------------------------
-- Same shape as schema.sql: authenticated may attempt writes and RLS decides,
-- anon gets nothing at all.

grant select, insert, update, delete on
  public.prompts, public.competitors
  to authenticated;
grant usage, select on all sequences in schema public to authenticated;

revoke all on public.prompts, public.competitors from anon;

-- 5. Result -----------------------------------------------------------------
-- Expect a prompt row for every distinct question you had recorded, and one
-- competitor row per name. Merge spelling variants by putting the variant in
-- the aliases column of the main company, then delete the duplicate row.
--
--   select client_id, count(*) from public.prompts group by 1 order by 2 desc;
--   select client_id, count(*) from public.runs where prompt_id is null group by 1;
--
-- A client with unlinked runs is normal only for rows whose question text was
-- blank; those were skipped by the backfill.
