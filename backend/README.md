# Client portal — setup

The portal is three static files (`portal.html`, `portal.js`, `portal.css`) plus
`vendor/supabase.2.45.4.js`. It has no server of its own: the browser talks to
Supabase directly, and **all** access control is in `backend/schema.sql`.

Read this once before touching the SQL. Every step below is something only you can
do in your Supabase and Cloudflare accounts.

## 1. Create the Supabase project

1. supabase.com → New project. The free plan needs no card.
2. Pick the region closest to your clients (Mumbai or Singapore for India).
3. Save the database password somewhere safe. The portal never needs it.

## 2. Run the schema

1. Project → SQL Editor → New query.
2. Paste the whole of `backend/schema.sql` and run it.
3. Confirm the tables: Table Editor should list `clients`, `profiles`, `admins`,
   `purchases`, `prompts`, `competitors`, `runs`, `tasks`, `checks`, `targets`,
   `documents`.
4. Confirm the bucket: Storage should list `client-files`, marked **Private**.
   If you create it by hand instead, the name must be exactly `client-files` and
   it must be private, or every download link in the portal breaks.
5. Confirm RLS: Authentication → Policies, or the Table Editor's "RLS enabled"
   badge on each table. Every table must show RLS on.

The script can be run twice without harm.

**On an existing project, run `backend/migration-prompts-competitors.sql`**
instead of the whole schema. It adds the question panel (`prompts`), the
competitor list (`competitors`) and `runs.prompt_id`, then backfills them from
the questions and competitor names already recorded. It is safe to run twice.

## 3. Create your admin login

1. Authentication → Users → Add user. Use your own email, set a password, and
   tick "Auto confirm user". There is no sign-up form in the portal on purpose.
2. Copy that user's UUID from the Users list.
3. SQL Editor, run these two lines with your UUID:

   ```sql
   insert into public.admins (user_id) values ('your-user-uuid') on conflict do nothing;
   insert into public.profiles (id) values ('your-user-uuid') on conflict do nothing;
   ```

4. Sign in at `/portal`. The Admin tab appears only when `is_admin()` returns
   true for your session.

## 4. Paste the anon key

1. Project Settings → API. Copy **Project URL** and the **anon public** key.
2. In `portal.js`, replace the two placeholders at the top:

   ```js
   url: 'https://YOUR-PROJECT.supabase.co',
   anonKey: 'PASTE_YOUR_ANON_KEY_HERE'
   ```

3. In `_headers`, replace `YOUR-PROJECT` in the portal `connect-src` with the
   same project ref. **Both places must match**, or the browser blocks every
   request and the login fails with no useful message.

The anon key is public by design: it identifies the project, and RLS decides what
it can read. That is the only key this repository holds. The other key on the
API screen is not used anywhere: linking a login is the `admin_link_profile`
function, which checks `is_admin()` itself.

## 5. Add the first client

The Admin tab has two things on it: a "Create a new client" form and the
profiles of clients that already exist. Clicking a profile opens that client's
page, and every panel on that page writes to that one client.

1. In the Admin tab, fill in "Create a new client" and submit. Its profile opens
   straight away.
2. On the profile, edit the details if needed, tick the services bought, then
   Save. Prices stay on the public pages; this table records what was bought,
   not what was charged.
3. Create the client's login under Authentication → Users (Add user, auto-confirm
   on), then use the profile's "Link a login" panel with that email.
4. Add the question panel and the competitor list first: pasted runs link to the
   panel, so a typo becomes one question rather than a second one. Then add
   tasks (Standard tasks fills a whole service checklist in one press), checks
   and targets, paste the run results as CSV, and upload documents, all from
   the same profile.

### Standard tasks per service

"Standard tasks" on a client profile adds that service's full checklist in one
click: five open tasks in `tasks`, ready to tick off. Titles already on the
client are skipped, so pressing it twice adds nothing the second time and a
task you reworded is left alone.

The second button, "Add every service bought", does the same for every service
ticked further up the page, in one insert. On a new client, that is the whole
starting workload in two presses: tick the services, save, then press it.

The lists are `TASK_TEMPLATES` in `portal.js`, one array per service, written
to match what the public service pages promise. Change the wording there to
change what future presses create; tasks already added keep their old text.

- Audit: confirm the panel, run the baseline, record who is named, mark the gaps, send the report.
- Entity and schema: audit existing markup, add Organization and LocalBusiness, add Service and FAQ, match the listings, validate.
- Page rewrite: pick the pages, rewrite the openings, add answer and proof, publish and recrawl, rerun the panel.
- Crawler access: robots.txt for the retrieval bots, sitemap, unblock content, server-rendered HTML, fix crawl errors.
- Off-site: list targets, draft the description, submit listings, pitch mentions, record placements.
- Monthly: rerun the panel, record mentions, update competitors, flag the next questions, send the report.

Adding tasks for a service that is not ticked in "Services bought" is allowed,
but the client cannot see them until that service is saved.

Every task is listed in the **Tasks** panel at the top of the profile's Work
section, grouped by service with a done count, and marked done or deleted from
there. The rest of the profile is split into Client, Work, AI visibility, Files
and access, and Recorded data; the archived rows sit collapsed at the bottom.

### CSV columns for run results

Paste with a header row. Unknown columns are ignored.

A `question` that matches a prompt in the panel (case and spacing ignored) is
stored with that `prompt_id`, which is what groups the same question across
months. Questions not in the panel yet are counted in the preview, and the "Add
the unknown questions to the panel" box decides whether they are created: leave
it ticked for a new panel, untick it for a one-off run you do not want in the
trend.

```
run_date,question,platform,mentioned,position,cited_url,competitors,is_monthly
2026-12-03,who fits a new roof in leeds,ChatGPT,yes,2,https://example.com/roof,Leeds Roof Co,no
```

- `run_date` must be `YYYY-MM-DD`.
- `platform` must be ChatGPT, Perplexity, Gemini, Copilot or Google AI Overviews.
  Common spellings ("AI Overviews", "Google AIO", "Chat GPT") are mapped to
  those names on import; anything else is stored as written and will not chart.
- `mentioned` accepts yes/no/true/false/1/0 and is required. A blank cell means
  the row has not been run yet, so it is skipped in the preview: a half-filled
  sheet cannot import as a wall of "no".
- `is_monthly` accepts yes/true/1; leave it blank for baseline (audit) rows.
- Quoted fields with commas are supported.

The heatmap header shortens the names to GPT, PPLX, GEM, COP and AIO so five
columns fit; the charts, legends and tables spell them out.

**Download run sheet (CSV)** in the question panel writes the panel ready to
run: one row per question per tracked tool (five rows per question, in panel
order), with `run_date` set to today, `mentioned` left blank and `is_monthly`
preset to no. The header and column order are exactly what the importer reads,
so the same file comes back through **CSV file** in the run results panel
unchanged: run a question by hand, fill in yes or no, the position and the cited
URL, then upload it and press Insert rows. The file is
`<client>-run-sheet-YYYY-MM-DD.csv`; change `run_date` if the runs happen on a
later day. Uploads are capped at 5 MB, so split very large panels by run.

### Question panel and competitors

Each client profile has two panels above the CSV box.

- **Question panel**: the fixed questions every run is measured against. Add one
  per line and pick an intent. Archive retires a question without deleting the
  runs that used it. To reword a question, add the new wording and archive the
  old one: past runs keep the text they were actually run with.
- **Competitors**: who the engines name instead. Put spelling variants in the
  aliases field of one row, or the audit's "who is named instead" list counts the
  same company twice.

Both tables are readable by a client only when they bought the audit or monthly
tracking, and writable by an admin only. `runs.prompt_id` is nullable on purpose:
rows recorded before the panel existed keep only their question text.

### Owner guide

Admin landing, bottom of the page, **Open the owner guide**. It is a third admin
screen (`state.adminGuide`) and is never rendered on a client sign-in. It covers
the panel map, a playbook per service (what it is, acceptance criteria, ordered
steps and what to record), the order of work for a new client, a troubleshooting
table for what clients report as broken, and a 200-target outreach library: 50
directories, 50 press and community outlets, 50 associations and 50 partner
routes, each with the route in. Target names are real organisations; submission
rules change, so verify before adding one to a client's Off-site list.

### Visibility score

The AI visibility section of a client profile opens with one number from 0 to
100, built from the latest run for each question so an old baseline cannot hide
what is happening now. Four parts, each scored 0-100:

- Mentions (45): share of answered questions where the client was named.
- Position (25): average position, where 1st is 100 and each place below costs 20.
- Panel coverage (20): active panel questions that have a run.
- Competitor pressure (10): answers that named a rival, inverted.

A part with no data — no positions, no panel yet — is dropped and the others
share its weight, rather than scoring the client zero for a gap in the records.
The score is admin-only and appears once the client has a run; it is a reading
of the data on file, not a promise about future answers.

### "This sign-in is not linked to a client account"

This message means the signed-in auth user is neither linked to a client
(`profiles.client_id`) nor an admin (`public.admins`), **or** it is an admin but no
client exists yet. To see which, run this in the SQL editor:

```sql
select u.email,
       (a.user_id is not null) as is_admin,
       p.client_id
from auth.users u
left join public.admins a on a.user_id = u.id
left join public.profiles p on p.id = u.id
order by u.created_at;

select count(*) as clients from public.clients;
```

- `is_admin = true` and `clients = 0`: an admin signed in with no clients. The
  Admin tab opens on "Create a client" — create one and the tab fills in. (Older
  builds blocked this; the fix is the `emptyData()`/`create-client` change in
  `portal.js`.)
- `is_admin = false` for the admin login: the row in `public.admins` is missing.
  Run the two inserts from step 3 using that user's UUID.
- No rows at all for your user: the login lives in a different Supabase project
  than the `CONFIG.url` in `portal.js`.

## 6. Documents

Upload from a client's profile → "Upload a document". Files are stored at
`<client_id>/<timestamp>-<name>` in the private `client-files` bucket. A client sees a five-minute signed URL,
created when they click, and nothing is cached.

If you upload with another tool, keep the first folder of the object path equal to
the client's UUID, or the read policy will hide the file.

### Deleting a client permanently

The bottom of a client's profile has a permanent delete, marked with a warning
sign. You must type the client's name exactly before the button unlocks, and the
browser asks once more. It removes the client row and everything that cascades
from it (purchases, prompts, competitors, runs, tasks, checks, targets,
documents) and then empties the
client's folder in the private bucket. There is no undo and no soft delete.

The client's login is **not** deleted: the profile row keeps the account and
drops the client link, so it shows "not linked" the next time it signs in.

## 7. Test the isolation (scratch project only)

Run `backend/tests.sql` on a **scratch** project, never on live. It creates two
fake clients inside a transaction and rolls everything back. Every line of output
should end in `PASS`. A `FAIL` means a policy is wrong — fix the SQL before you
let a real client in.

If the `insert into auth.users` block fails on a NOT NULL column, your project's
auth schema has an extra column: add it to the insert with an empty value.

## 8. Deploy

Nothing in Part D changes how you deploy; the checks are in the root task list.
After deploying, run:

```bash
curl -I https://weblyftgo.online/portal
```

Expect a single `X-Frame-Options: DENY`, a single
`Referrer-Policy: no-referrer`, `X-Robots-Tag: noindex, nofollow`,
`Cache-Control: no-store`, and a `Content-Security-Policy` whose `connect-src`
names your project. Two values for a header means two rules are adding it — the
`_headers` file cannot replace a header, only append.

## 9. What this deliberately does not do

- No sign-up, no password reset by email that creates an account, no invites.
- No privileged key, no server function, no secrets in the repository.
- No undo and no soft delete: a row removed on a profile, and a whole client
  deleted from it, are gone. Supabase's own backups are the only recovery.
- No billing. Prices are fixed on the public pages, and the portal only records
  which service was bought.
