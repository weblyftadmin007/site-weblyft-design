-- ===========================================================================
-- Weblyft Design — client portal database
-- Run once, in the Supabase SQL editor, on a new project. Safe to run twice:
-- every object is created if missing and every policy is dropped first.
--
-- Access model, in one paragraph: row level security is on for every table, and
-- the only way to read a row is a policy that names either the signed-in
-- client's own id (my_client()) or an admin (is_admin()). A client can write
-- nothing. The three helper functions are SECURITY DEFINER with a fixed
-- search_path, so a policy can ask "has this client bought this service?"
-- without recursing back into purchases' own policy.
--
-- No privileged key is used anywhere: admins are ordinary signed-in users
-- listed in public.admins, and the action that needs the auth schema (linking
-- a login to a client) goes through a SECURITY DEFINER function that checks
-- is_admin() itself.
-- ===========================================================================

create extension if not exists pgcrypto;

-- 1. Tables -----------------------------------------------------------------

create table if not exists public.clients (
  id         uuid primary key default gen_random_uuid(),
  name       text not null,
  trade      text,
  area       text,
  site_url   text,
  created_at timestamptz not null default now()
);

-- The fixed question panel. One row per buyer question, reused by every run so
-- month-to-month comparison is against the same words. A prompt is archived,
-- not reworded, because past runs keep the text they were actually run with.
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

-- Competitors named in answers. aliases is a comma-separated list of spelling
-- variants, so "Leeds Roof Co" and "Leeds Roofing Company" count as one company
-- in the "who is named instead" list instead of splitting the count.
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

-- profiles links a Supabase Auth user to a client. Admins have a row here too,
-- with client_id null, so a login can exist before it is tied to a client.
create table if not exists public.profiles (
  id         uuid primary key references auth.users (id) on delete cascade,
  client_id  uuid references public.clients (id) on delete set null,
  created_at timestamptz not null default now()
);

create table if not exists public.admins (
  user_id    uuid primary key references auth.users (id) on delete cascade
);

-- service_key must match the six services sold on the site. One row per client
-- and service, so ticking a box twice is an upsert, not a duplicate.
create table if not exists public.purchases (
  id          uuid primary key default gen_random_uuid(),
  client_id   uuid not null references public.clients (id) on delete cascade,
  service_key text not null check (service_key in
                ('audit', 'schema', 'page', 'crawler', 'offsite', 'monthly')),
  status      text not null default 'active'
                check (status in ('active', 'paused', 'complete')),
  created_at  timestamptz not null default now(),
  unique (client_id, service_key)
);

-- One row per question, per AI tool, per run date. is_monthly false is a
-- baseline run from the audit; true is a monthly tracking run. Reads are gated
-- separately for the two, which is why the flag is a column and not a table.
create table if not exists public.runs (
  id          bigserial primary key,
  client_id   uuid not null references public.clients (id) on delete cascade,
  run_date    date not null,
  question    text not null,
  -- Nullable on purpose: rows recorded before the question panel existed keep
  -- only their text. question stays the evidence of what was asked; prompt_id
  -- is what groups the same question across months.
  prompt_id   bigint references public.prompts (id) on delete set null,
  platform    text not null,
  mentioned   boolean not null default false,
  position    integer,
  cited_url   text,
  competitors text,
  is_monthly  boolean not null default false,
  created_at  timestamptz not null default now()
);
create index if not exists runs_client_date on public.runs (client_id, run_date desc);
create index if not exists runs_client_prompt on public.runs (client_id, prompt_id);

create table if not exists public.tasks (
  id          bigserial primary key,
  client_id   uuid not null references public.clients (id) on delete cascade,
  service_key text not null check (service_key in
                ('audit', 'schema', 'page', 'crawler', 'offsite', 'monthly')),
  title       text not null,
  status      text not null default 'open' check (status in ('open', 'done')),
  done_on     date,
  created_at  timestamptz not null default now()
);

-- Pass or fail checks belong to schema, crawler and page rewrite only, which
-- is what the public page promises: "pass/fail checks with a donut plus tasks".
create table if not exists public.checks (
  id          bigserial primary key,
  client_id   uuid not null references public.clients (id) on delete cascade,
  service_key text not null check (service_key in ('schema', 'crawler', 'page')),
  label       text not null,
  passed      boolean not null default false,
  checked_on  date not null default current_date,
  created_at  timestamptz not null default now()
);

create table if not exists public.targets (
  id          bigserial primary key,
  client_id   uuid not null references public.clients (id) on delete cascade,
  name        text not null,
  kind        text not null default 'directory'
                check (kind in ('directory', 'press', 'association', 'partner')),
  url         text,
  status      text not null default 'not started'
                check (status in ('not started', 'contacted', 'listed', 'declined')),
  note        text,
  created_at  timestamptz not null default now()
);

create table if not exists public.documents (
  id           bigserial primary key,
  client_id    uuid not null references public.clients (id) on delete cascade,
  title        text not null,
  storage_path text not null,
  size_bytes   bigint,
  uploaded_at  timestamptz not null default now()
);
create index if not exists documents_client on public.documents (client_id, uploaded_at desc);

-- 2. Helper functions -------------------------------------------------------
-- SECURITY DEFINER + fixed search_path so the function owner's rights are used
-- and the caller cannot swap a schema in mid-call. Execute is revoked from
-- public and granted to authenticated only: an anonymous request gets an error,
-- not an empty result, which makes a misconfigured key obvious.

create or replace function public.my_client()
returns uuid
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select client_id from public.profiles where id = auth.uid()
$$;

create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (select 1 from public.admins where user_id = auth.uid())
$$;

-- A service is visible while it is active or complete. Pausing hides it, which
-- is the switch to reach for when a client stops paying; complete keeps the
-- history readable after the work ends.
create or replace function public.has_service(k text)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1
    from public.purchases
    where client_id = public.my_client()
      and service_key = k
      and status in ('active', 'complete')
  )
$$;

revoke execute on function public.my_client() from public;
revoke execute on function public.is_admin() from public;
revoke execute on function public.has_service(text) from public;
grant execute on function public.my_client() to authenticated;
grant execute on function public.is_admin() to authenticated;
grant execute on function public.has_service(text) to authenticated;

-- 3. Admin-only actions -----------------------------------------------------
-- This needs the auth schema, which an anon-key request cannot read. It is
-- SECURITY DEFINER and refuses unless the caller is an admin, which is why no
-- privileged key is needed in the portal or the repository.

create or replace function public.admin_link_profile(p_email text, p_client uuid)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_user uuid;
begin
  if not public.is_admin() then
    raise exception 'Not allowed.' using errcode = '42501';
  end if;

  select id into v_user
  from auth.users
  where lower(email) = lower(p_email)
  limit 1;

  if v_user is null then
    raise exception 'No login exists for that email yet. Create it under Authentication, then try again.';
  end if;

  insert into public.profiles (id, client_id)
  values (v_user, p_client)
  on conflict (id) do update set client_id = excluded.client_id;

  return v_user;
end;
$$;

revoke execute on function public.admin_link_profile(text, uuid) from public;
grant execute on function public.admin_link_profile(text, uuid) to authenticated;

-- 4. Row level security -----------------------------------------------------

alter table public.clients   enable row level security;
alter table public.profiles  enable row level security;
alter table public.prompts   enable row level security;
alter table public.competitors enable row level security;
alter table public.admins    enable row level security;
alter table public.purchases enable row level security;
alter table public.runs      enable row level security;
alter table public.tasks     enable row level security;
alter table public.checks    enable row level security;
alter table public.targets   enable row level security;
alter table public.documents enable row level security;

-- clients: a client reads its own row; an admin reads and writes every row.
drop policy if exists clients_read on public.clients;
create policy clients_read on public.clients
  for select to authenticated
  using (id = public.my_client() or public.is_admin());

drop policy if exists clients_admin_write on public.clients;
create policy clients_admin_write on public.clients
  for all to authenticated
  using (public.is_admin())
  with check (public.is_admin());

-- profiles: a client reads its own link row only.
drop policy if exists profiles_read on public.profiles;
create policy profiles_read on public.profiles
  for select to authenticated
  using (id = auth.uid() or public.is_admin());

drop policy if exists profiles_admin_write on public.profiles;
create policy profiles_admin_write on public.profiles
  for all to authenticated
  using (public.is_admin())
  with check (public.is_admin());

-- admins: someone can confirm their own admin row, nothing more.
drop policy if exists admins_read on public.admins;
create policy admins_read on public.admins
  for select to authenticated
  using (user_id = auth.uid() or public.is_admin());

drop policy if exists admins_admin_write on public.admins;
create policy admins_admin_write on public.admins
  for all to authenticated
  using (public.is_admin())
  with check (public.is_admin());

-- purchases: a client sees what it bought, which is how the portal knows which
-- tabs to unlock. The tabs are a reflection; this policy is the gate.
drop policy if exists purchases_read on public.purchases;
create policy purchases_read on public.purchases
  for select to authenticated
  using (client_id = public.my_client() or public.is_admin());

drop policy if exists purchases_admin_write on public.purchases;
create policy purchases_admin_write on public.purchases
  for all to authenticated
  using (public.is_admin())
  with check (public.is_admin());

-- runs: baseline rows need the audit, monthly rows need monthly tracking.
-- A client without monthly tracking cannot read a single monthly row, and an
-- admin with the anon key alone cannot either.
drop policy if exists runs_read on public.runs;
create policy runs_read on public.runs
  for select to authenticated
  using (
    public.is_admin()
    or (
      client_id = public.my_client()
      and (
        (is_monthly = false and public.has_service('audit'))
        or (is_monthly = true and public.has_service('monthly'))
      )
    )
  );

drop policy if exists runs_admin_write on public.runs;
create policy runs_admin_write on public.runs
  for all to authenticated
  using (public.is_admin())
  with check (public.is_admin());

-- prompts and competitors: the panel is part of the paid measurement, so
-- either the audit or monthly tracking unlocks it for the client. Only an
-- admin writes it. The portal shows the same panel to the client in the audit
-- heatmap, which is why both services qualify.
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

-- tasks: each task belongs to the service it was written for.
drop policy if exists tasks_read on public.tasks;
create policy tasks_read on public.tasks
  for select to authenticated
  using (
    public.is_admin()
    or (client_id = public.my_client() and public.has_service(service_key))
  );

drop policy if exists tasks_admin_write on public.tasks;
create policy tasks_admin_write on public.tasks
  for all to authenticated
  using (public.is_admin())
  with check (public.is_admin());

-- checks: same rule, against the check's own service.
drop policy if exists checks_read on public.checks;
create policy checks_read on public.checks
  for select to authenticated
  using (
    public.is_admin()
    or (client_id = public.my_client() and public.has_service(service_key))
  );

drop policy if exists checks_admin_write on public.checks;
create policy checks_admin_write on public.checks
  for all to authenticated
  using (public.is_admin())
  with check (public.is_admin());

-- targets: the off-site table, so offsite must be bought.
drop policy if exists targets_read on public.targets;
create policy targets_read on public.targets
  for select to authenticated
  using (
    public.is_admin()
    or (client_id = public.my_client() and public.has_service('offsite'))
  );

drop policy if exists targets_admin_write on public.targets;
create policy targets_admin_write on public.targets
  for all to authenticated
  using (public.is_admin())
  with check (public.is_admin());

-- documents: any client with a portal account sees its own documents. The
-- download itself is a signed URL created by the portal, so this policy alone
-- never exposes a file path that can be read without a session.
drop policy if exists documents_read on public.documents;
create policy documents_read on public.documents
  for select to authenticated
  using (client_id = public.my_client() or public.is_admin());

drop policy if exists documents_admin_write on public.documents;
create policy documents_admin_write on public.documents
  for all to authenticated
  using (public.is_admin())
  with check (public.is_admin());

-- Table privileges: authenticated may attempt writes, and RLS refuses them for
-- anyone who is not an admin. anon gets nothing at all.
grant usage on schema public to authenticated;
grant select, insert, update, delete on
  public.clients, public.profiles, public.admins, public.purchases,
  public.prompts, public.competitors,
  public.runs, public.tasks, public.checks, public.targets, public.documents
  to authenticated;
grant usage, select on all sequences in schema public to authenticated;

revoke all on
  public.clients, public.profiles, public.admins, public.purchases,
  public.prompts, public.competitors,
  public.runs, public.tasks, public.checks, public.targets, public.documents
  from anon;

-- 5. Private storage --------------------------------------------------------
-- One private bucket. Objects are stored as <client_id>/<file>, so the read
-- policy can check the first folder against the signed-in client's id.

insert into storage.buckets (id, name, public, file_size_limit)
values ('client-files', 'client-files', false, 26214400)
on conflict (id) do nothing;

drop policy if exists client_files_read on storage.objects;
create policy client_files_read on storage.objects
  for select to authenticated
  using (
    bucket_id = 'client-files'
    and (
      public.is_admin()
      or (storage.foldername(name))[1] = public.my_client()::text
    )
  );

drop policy if exists client_files_admin_write on storage.objects;
create policy client_files_admin_write on storage.objects
  for all to authenticated
  using (bucket_id = 'client-files' and public.is_admin())
  with check (bucket_id = 'client-files' and public.is_admin());

-- 6. First admin ------------------------------------------------------------
-- After creating your own login under Authentication > Users, run this once with
-- that user's id (Authentication > Users > the row > copy UUID):
--
--   insert into public.admins (user_id) values ('your-user-uuid') on conflict do nothing;
--   insert into public.profiles (id) values ('your-user-uuid') on conflict do nothing;
