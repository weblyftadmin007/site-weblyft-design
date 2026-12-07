-- ===========================================================================
-- Weblyft Design — isolation tests for the client portal
--
-- Run this on a SCRATCH Supabase project, never on the live one: it creates two
-- fake clients, fake logins and fake rows. Everything sits inside one
-- transaction that is rolled back at the end, so a finished run leaves the
-- database exactly as it was.
--
-- What it proves: client A cannot read client B's rows, and cannot read rows
-- for services A did not buy. Each check prints PASS or FAIL. A FAIL means a
-- policy in schema.sql is wrong.
--
-- Reading the output: the Supabase SQL editor shows RAISE NOTICE lines under
-- the result grid. Every line should end in PASS.
-- ===========================================================================

begin;

-- 1. Two fake logins. These are the minimum columns Supabase's auth.users
--    needs. If your project's auth schema has an extra NOT NULL column, add it
--    below with an empty value and the inserts will go through.
insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password,
  email_confirmed_at, created_at, updated_at,
  confirmation_token, recovery_token, email_change_token_new, email_change
) values
  ('00000000-0000-0000-0000-000000000000',
   '11111111-1111-1111-1111-111111111111',
   'authenticated', 'authenticated', 'client-a@example.test', '',
   now(), now(), now(), '', '', '', ''),
  ('00000000-0000-0000-0000-000000000000',
   '22222222-2222-2222-2222-222222222222',
   'authenticated', 'authenticated', 'client-b@example.test', '',
   now(), now(), now(), '', '', '', '')
on conflict (id) do nothing;

-- 2. Two fake clients, linked to A and B.
insert into public.clients (id, name, trade, area) values
  ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'Client A', 'Roofer', 'Leeds'),
  ('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', 'Client B', 'Dentist', 'Bristol')
on conflict (id) do nothing;

insert into public.profiles (id, client_id) values
  ('11111111-1111-1111-1111-111111111111', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'),
  ('22222222-2222-2222-2222-222222222222', 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb')
on conflict (id) do update set client_id = excluded.client_id;

-- A bought the audit and the off-site plan. B bought monthly tracking only.
insert into public.purchases (client_id, service_key, status) values
  ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'audit', 'active'),
  ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'offsite', 'active'),
  ('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', 'monthly', 'active')
on conflict (client_id, service_key) do update set status = excluded.status;

-- 3. Runs. A: one baseline row and one monthly row (the monthly row must be
--    hidden from A). B: one monthly row and one baseline row (the baseline
--    row must be hidden from B).
insert into public.runs (client_id, run_date, question, platform, mentioned, position, cited_url, competitors, is_monthly) values
  ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', '2026-11-18', 'who fits a new roof in leeds', 'ChatGPT', true, 2, 'https://a.example/roof', 'Leeds Roof Co', false),
  ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', '2026-12-03', 'who fits a new roof in leeds', 'ChatGPT', true, 2, 'https://a.example/roof', 'Leeds Roof Co', true),
  ('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', '2026-12-03', 'best dentist in bristol', 'Perplexity', true, 4, null, 'Bristol Smile', true),
  ('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', '2026-11-18', 'best dentist in bristol', 'Perplexity', false, null, null, 'Bristol Smile', false);

-- Tasks, checks, targets and documents on both sides.
insert into public.tasks (client_id, service_key, title, status) values
  ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'offsite', 'Send directory notes', 'open'),
  ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'schema', 'Add LocalBusiness markup', 'done'),
  ('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', 'monthly', 'Rerun the December panel', 'open');

insert into public.checks (client_id, service_key, label, passed) values
  ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'schema', 'Organization markup present', true),
  ('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', 'crawler', 'robots.txt allows retrieval bots', false);

insert into public.targets (client_id, name, kind, status) values
  ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'Leeds local directory', 'directory', 'contacted'),
  ('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', 'Bristol dental association', 'association', 'not started');

insert into public.documents (client_id, title, storage_path) values
  ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'November audit', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa/audit-november.pdf'),
  ('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', 'December tracking', 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb/tracking-december.pdf');

-- One question panel row and one competitor per client. A reads the panel
-- through the audit, B through monthly tracking, so both should see their own.
insert into public.prompts (client_id, prompt, intent) values
  ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'who fits a new roof in leeds', 'commercial'),
  ('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', 'best dentist in bristol', 'commercial');

insert into public.competitors (client_id, name, aliases) values
  ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'Leeds Roof Co', 'Leeds Roofing Company'),
  ('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', 'Bristol Smile', null);

-- 4. Act as client A --------------------------------------------------------
set local role authenticated;
set local request.jwt.claims =
  '{"sub":"11111111-1111-1111-1111-111111111111","role":"authenticated"}';

select 'A sees its own client row' as test,
       case when count(*) = 1 then 'PASS' else 'FAIL (' || count(*) || ' rows)' end as result
from public.clients;

select 'A cannot read client B' as test,
       case when count(*) = 0 then 'PASS' else 'FAIL (' || count(*) || ' rows)' end as result
from public.clients where id = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb';

select 'A sees its own purchases only' as test,
       case when count(*) = 2 then 'PASS' else 'FAIL (' || count(*) || ' rows)' end as result
from public.purchases;

select 'A sees the baseline run but not the monthly one' as test,
       case when count(*) = 1 then 'PASS' else 'FAIL (' || count(*) || ' rows)' end as result
from public.runs;

select 'A cannot read B runs' as test,
       case when count(*) = 0 then 'PASS' else 'FAIL (' || count(*) || ' rows)' end as result
from public.runs where client_id = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb';

select 'A sees offsite tasks only, not schema tasks' as test,
       case when count(*) = 1 and bool_and(service_key = 'offsite')
            then 'PASS' else 'FAIL (' || count(*) || ' rows)' end as result
from public.tasks;

select 'A cannot read checks for services it did not buy' as test,
       case when count(*) = 0 then 'PASS' else 'FAIL (' || count(*) || ' rows)' end as result
from public.checks;

select 'A sees the offsite target table' as test,
       case when count(*) = 1 then 'PASS' else 'FAIL (' || count(*) || ' rows)' end as result
from public.targets;

select 'A sees its own document only' as test,
       case when count(*) = 1 then 'PASS' else 'FAIL (' || count(*) || ' rows)' end as result
from public.documents;

select 'A sees its own question panel only' as test,
       case when count(*) = 1
            then 'PASS' else 'FAIL (' || count(*) || ' rows)' end as result
from public.prompts;

select 'A cannot read B competitors' as test,
       case when count(*) = 0
            then 'PASS' else 'FAIL (' || count(*) || ' rows)' end as result
from public.competitors where client_id = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb';

-- 5. Act as client B --------------------------------------------------------
set local request.jwt.claims =
  '{"sub":"22222222-2222-2222-2222-222222222222","role":"authenticated"}';

select 'B sees the monthly run but not the baseline one' as test,
       case when count(*) = 1 then 'PASS' else 'FAIL (' || count(*) || ' rows)' end as result
from public.runs;

select 'B cannot read targets without offsite' as test,
       case when count(*) = 0 then 'PASS' else 'FAIL (' || count(*) || ' rows)' end as result
from public.targets;

select 'B cannot read A documents' as test,
       case when count(*) = 1 then 'PASS' else 'FAIL (' || count(*) || ' rows)' end as result
from public.documents;

select 'B sees its own question panel through monthly tracking' as test,
       case when count(*) = 1
            then 'PASS' else 'FAIL (' || count(*) || ' rows)' end as result
from public.prompts;

select 'B cannot read A competitors' as test,
       case when count(*) = 0
            then 'PASS' else 'FAIL (' || count(*) || ' rows)' end as result
from public.competitors where client_id = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';

-- 6. Writes must be refused for a client -----------------------------------
do $$
begin
  begin
    insert into public.runs (client_id, run_date, question, platform)
    values ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', '2026-12-05', 'a test question', 'Gemini');
    raise notice 'FAIL: client B was able to insert a run.';
  exception when insufficient_privilege then
    raise notice 'PASS: client B cannot insert a run (RLS refused it).';
  end;
  begin
    insert into public.prompts (client_id, prompt)
    values ('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', 'a test question');
    raise notice 'FAIL: client B was able to insert a prompt.';
  exception when insufficient_privilege then
    raise notice 'PASS: client B cannot edit the question panel (RLS refused it).';
  end;
end $$;

-- 7. Act as an admin -------------------------------------------------------
-- Reuse client A's login as the admin for this check, then undo it.
insert into public.admins (user_id)
values ('11111111-1111-1111-1111-111111111111')
on conflict do nothing;

set local request.jwt.claims =
  '{"sub":"11111111-1111-1111-1111-111111111111","role":"authenticated"}';

select 'Admin reads every run' as test,
       case when count(*) = 4 then 'PASS' else 'FAIL (' || count(*) || ' rows)' end as result
from public.runs;

select 'Admin reads every document' as test,
       case when count(*) = 2 then 'PASS' else 'FAIL (' || count(*) || ' rows)' end as result
from public.documents;

select 'Admin reads both question panels' as test,
       case when count(*) = 2 then 'PASS' else 'FAIL (' || count(*) || ' rows)' end as result
from public.prompts;

select 'Admin reads both competitor lists' as test,
       case when count(*) = 2 then 'PASS' else 'FAIL (' || count(*) || ' rows)' end as result
from public.competitors;

-- 8. Anon must get nothing ------------------------------------------------
-- The portal always signs in first, so an anonymous request is a bug, not a
-- normal state. This resets the claims to an unknown user and expects zero rows.
set local request.jwt.claims =
  '{"sub":"33333333-3333-3333-3333-333333333333","role":"authenticated"}';

select 'A stranger with a valid login reads no clients' as test,
       case when count(*) = 0 then 'PASS' else 'FAIL (' || count(*) || ' rows)' end as result
from public.clients;

raise notice 'Finished. Every line above should end in PASS, then this transaction rolls back.';

rollback;
