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
   `purchases`, `runs`, `tasks`, `checks`, `targets`, `documents`.
4. Confirm the bucket: Storage should list `client-files`, marked **Private**.
   If you create it by hand instead, the name must be exactly `client-files` and
   it must be private, or every download link in the portal breaks.
5. Confirm RLS: Authentication → Policies, or the Table Editor's "RLS enabled"
   badge on each table. Every table must show RLS on.

The script can be run twice without harm.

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

1. In the portal's Admin tab, create the client.
2. Tick the services bought, then Save. Prices stay on the public pages; this
   table records what was bought, not what was charged.
3. Create the client's login under Authentication → Users (Add user, auto-confirm
   on), then use Admin → "Link a login to a client" with that email.
4. Add tasks, checks and targets, and paste the run results as CSV.

### CSV columns for run results

Paste with a header row. Unknown columns are ignored.

```
run_date,question,platform,mentioned,position,cited_url,competitors,is_monthly
2026-12-03,who fits a new roof in leeds,ChatGPT,yes,2,https://example.com/roof,Leeds Roof Co,no
```

- `run_date` must be `YYYY-MM-DD`.
- `mentioned` accepts yes/true/1.
- `is_monthly` accepts yes/true/1; leave it blank for baseline (audit) rows.
- Quoted fields with commas are supported.

## 6. Documents

Upload from Admin → Documents. Files are stored at `<client_id>/<timestamp>-<name>`
in the private `client-files` bucket. A client sees a five-minute signed URL,
created when they click, and nothing is cached.

If you upload with another tool, keep the first folder of the object path equal to
the client's UUID, or the read policy will hide the file.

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
- No deletion of client data from the portal: a document or a run removed in
  Admin is gone. There is no undo and no backup beyond Supabase's own.
- No billing. Prices are fixed on the public pages, and the portal only records
  which service was bought.
