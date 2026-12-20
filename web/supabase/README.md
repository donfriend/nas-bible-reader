# Supabase setup (phase 2: accounts and sync)

Nothing here is needed yet: the web app works fully without accounts. Do these steps when you are ready
for sign-in, so people's notes, highlights, plans and prayer lists follow them between devices.

## 1. Create the project under the ministry

1. Go to <https://supabase.com> and sign up with the ministry's Google account or email
   (the same one that owns the Cloudflare and GitHub accounts).
2. Create an **organization** named *Friend Family Ministries* (Free plan).
3. **New project** → name `nas-bible-reader`, region close to most readers (for example *East US*),
   and let Supabase generate the database password. Save that password in the ministry's password manager;
   it is not needed by the app.

## 2. Create the tables

1. In the project: **SQL Editor** → **New query**.
2. Paste all of `web/supabase/schema.sql` and press **Run**. It is safe to run again later.
3. Check **Database → Tables**: `profiles`, `bookmarks`, `highlights`, `notes`, `plan_progress`,
   `prayer_requests`, `reading_days` and `sermons` (a placeholder), each marked **RLS enabled**.

Row-level security means every signed-in person can read and change only their own rows, and signed-out
visitors can read nothing. (This was checked against Postgres 16: another user sees 0 rows, can't change or
add rows for someone else, and the anonymous role is refused.)

## 3. Turn on sign-in methods

**Authentication → Sign In / Providers**:

- **Email**: on, with **magic link** (no passwords to manage). Under **Authentication → Emails**, set the sender
  name to *NAS Bible Reader*. For more than a few sign-ins an hour, add the ministry's own SMTP
  (Authentication → Emails → SMTP settings), because Supabase's built-in mailer is rate-limited.
- **Google**: on. In Google Cloud Console (ministry account) create an OAuth client of type *Web application*;
  add the **Callback URL** Supabase shows you as an authorised redirect URI; paste the client ID and secret
  back into Supabase.

**Authentication → URL Configuration**:

- **Site URL**: the live address, for example `https://nas-bible-reader.pages.dev` or the custom domain.
- **Redirect URLs**: the same address plus `/**`, and `http://localhost:8788/**` for testing.

## 4. Give the web app the project's public keys

In Supabase: **Project Settings → API** (or **Data API**). Copy the **Project URL** and the **anon / publishable
key**. These two are designed to be public (the row-level security above protects the data). Never copy the
`service_role` / secret key anywhere in the web app.

In Cloudflare: **Workers & Pages → nas-bible-reader → Settings → Variables and Secrets** → add, for
*Production* (and *Preview* if you use it):

| Name | Value |
|---|---|
| `SUPABASE_URL` | the Project URL, e.g. `https://abcdefgh.supabase.co` |
| `SUPABASE_ANON_KEY` | the anon / publishable key |

Then redeploy. (The phase-2 build step will write these into a small config file; the Content-Security-Policy in
`web/public/_headers` already allows `https://*.supabase.co`.)

## What phase 2 will add in the app

- A real **Sign in** entry (today it says "Sign in (coming soon)" in Settings).
- A Supabase backend behind `web/src/app/store.js`, with the same functions the app already calls. On first sign-in,
  what's in the browser is uploaded; after that, changes sync both ways by `updated_at`, and deletions sync as
  `deleted = true`.
