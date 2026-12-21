# NAS Bible Reader API

One API for the website, the desktop app and future phone apps. It runs free on Cloudflare
Workers with a D1 database, and is deployed by `.github/workflows/api.yml`.

## What it serves

| Address | What |
|---|---|
| `GET /v1` | List of everything below |
| `GET /v1/meta.json` | Books, chapter counts, translations, reading plans, credits |
| `GET /v1/text/{kjv,asv,web}/{book}/{chapter}.json` | A chapter: `[[verse, text], ...]` |
| `GET /v1/xrefs/{book}/{chapter}.json` | Cross-references |
| `GET /v1/history/{book}.json` | History notes by chapter |
| `GET /v1/words/{book}/{chapter}.json`, `/v1/lex/...` | Original Hebrew and Greek words (STEP Bible, CC BY 4.0) |
| `GET /v1/topics/...`, `/v1/devo/{MM}.json`, `/v1/votd.json` | Topics and doctrines, Morning and Evening, verse of the day |
| `GET /v1/search?q=&t=kjv&mode=all\|any\|phrase\|prefix&book=&scope=ot\|nt&limit=&offset=` | Search, with every form of a word |
| `GET /v1/passage?ref=John 3:16-18&t=kjv` | Look up a passage by reference |
| `GET /v1/me` | Your account and item counts (signed in) |
| `POST /v1/sync` | Send this device's changes, get your other devices' changes (signed in) |
| `DELETE /v1/me` | Delete everything you've saved (signed in) |

Content files are static, served straight from Cloudflare's edge, so they cost nothing however
much they're used. Audio is at `https://nas-bible-audio.pages.dev/kjv/{book}/{chapter}.mp3`
with verse timings in the matching `.json`.

## Accounts and offline use

Sign-in is handled by Supabase Auth (free; it sends the confirmation and password-reset emails).
Apps send the access token as `Authorization: Bearer ...`; the API checks it against
Supabase's public keys, so passwords never reach the API.

Apps keep everything on the device and work offline, signed in or not. When they're online they
call `/v1/sync`:

```json
POST /v1/sync
{ "since": 41, "changes": { "notes": [ { "id": "…uuid…", "updated_at": "2026-12-20T20:00:00Z", "deleted": false, "book_id": 43, "chapter": 3, "verse": 16, "text": "…" } ] } }

→ { "cursor": 57, "changes": { "notes": [ … ], "highlights": [ … ] }, "more": false }
```

Keep the returned `cursor` and send it as `since` next time. If `more` is true, call again
straight away. When two devices changed the same item, the newer `updated_at` wins; deletions
are items with `deleted: true`. Collections: bookmarks, highlights, notes, plans, prayer,
reading_days, settings, devotionals.

## Devotional Studio and administration

Devotionals are written and published in Devotional Studio at https://nas-bible-reader.pages.dev/studio
(administrators only). Published devotionals are served at `/v1/devotionals/index.json` and
`/v1/devotionals/{id}.json` in the same shape as the static files, so a publish shows up in the
website and the desktop app straight away. Anything the Studio doesn't have (and the month files
of the classics) still comes from the static files. Run **Import from website** once in the
Studio to copy the current devotionals in.

Administrators are kept in the `roles` table, filled the first time from `ADMIN_EMAILS`; add and
remove them in the Studio (the last one can't be removed). Everything under `/v1/admin/` needs an
administrator's sign-in, and every look at someone's account and every change is written to the
`audit` table, which the Studio shows.

| Endpoint | What it does |
| --- | --- |
| `GET /v1/admin/me` | Whether you're an administrator |
| `GET /v1/admin/devotionals`, `GET\|POST\|DELETE /v1/admin/devotionals/{id}` | List, open, save a draft, delete an unpublished one |
| `POST /v1/admin/devotionals/{id}/publish\|unpublish\|restore` | Publish, take down, bring back an older version |
| `POST /v1/admin/devotionals/import`, `POST /v1/admin/devotionals/order` | Import from the website, set the order |
| `GET /v1/admin/users?q=`, `GET\|DELETE /v1/admin/users/{id}` | People, everything they've saved, delete an account (`?sign_in=1` also removes the sign-in) |
| `POST /v1/admin/users/{id}/ban\|unban`, `DELETE /v1/admin/posts/{id}` | Pause someone's Community access, remove a post |
| `GET\|POST /v1/admin/moderators`, `DELETE /v1/admin/moderators/{email}` | Administrators |
| `GET /v1/admin/audit?before=` | The log |

To list people who signed up but never synced, and to delete sign-ins, add the Supabase
`service_role` key as the Worker secret `SUPABASE_SERVICE_ROLE_KEY` (Cloudflare dashboard → Workers
& Pages → nas-bible-api → Settings → Variables and Secrets → Add → Secret). It never leaves the Worker.

## Working on it

```sh
cd api
npm ci
npm run build                       # copies web/public/data into the API's static files
node scripts/bible-sql.mjs          # SQL to load the Bible text for search
npx wrangler d1 migrations apply nas-bible --local
for f in .bible-sql/*.sql; do npx wrangler d1 execute nas-bible --local --file "$f"; done
npm test                            # starts the API locally and tests every endpoint
```

## Setup (once)

1. The Cloudflare key saved as the `CLOUDFLARE_API_TOKEN` secret needs **Workers Scripts: Edit**
   and **D1: Edit** as well as Cloudflare Pages: Edit.
2. To switch accounts on, set the repository variable `SUPABASE_URL` to the Supabase project's
   address (`https://<project>.supabase.co`).

The first deploy creates the database and loads the Bible text (about 93,000 verses); later
deploys only reload it when the text changes, to stay inside D1's free daily allowance.
