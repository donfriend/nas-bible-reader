# NAS Bible Reader on the web

A static, client-side version of NAS Bible Reader for **Cloudflare Pages** (free plan).
It has the same look as the desktop app (it uses `bible/static/app.css` directly) and works on phones,
tablets and computers, including offline for chapters already read. Phone apps can later wrap this same app.

Phase 1 (this folder) needs no server and no accounts: notes, highlights, bookmarks, plans, prayer
requests and reading streaks are kept in the browser. Phase 2 adds sign-in and sync with Supabase
(see `supabase/README.md`); the app already stores everything through one interface,
`src/app/store.js`, with record ids, `updated_at` times and soft deletes, ready for that swap.

## What's here

| Path | What it is |
|---|---|
| `build/export.py` | Exports the Bible texts, cross-references, History notes, original words and lexicon, topics, doctrines, devotional, verse of the day and plans to `public/data/` as small JSON files. |
| `public/data/` | The exported data (committed, so Cloudflare needs no Python or source databases). About 6,200 files / 100 MB; the largest file is 4.4 MB. |
| `public/_headers` | Security headers, including a strict Content-Security-Policy (no inline scripts or styles). |
| `public/_redirects` | Sends every app route (`/read/43/3`, `/search`, …) to the single-page app. |
| `src/` | The app: `index.html`, `web.css`, `sw.js` (offline) and `app/` (plain ES modules, no framework, no dependencies). |
| `scripts/build.mjs` | Builds `dist/` (one command, Node 18+, no `npm install`). |
| `scripts/serve.mjs` | A tiny local server for `dist/`, for testing. |
| `tests/` | Data export tests (pytest), search and storage tests (`node --test`), and a Playwright visual check. |
| `supabase/` | Phase 2 database schema with row-level security, and setup steps. |

## Cloudflare Pages settings

**How it's deployed now:** the code repository belongs to another GitHub account than the Cloudflare one, so Cloudflare's GitHub integration can't see it. Instead `.github/workflows/web.yml` builds the site on GitHub (Linux, about 2 build minutes) and uploads it with Wrangler whenever `web/` changes on `web` or `main`. It needs a repository secret `CLOUDFLARE_API_TOKEN` (a Cloudflare API token with **Account → Cloudflare Pages → Edit** only). The account id and project name default in the workflow and can be overridden with the `CLOUDFLARE_ACCOUNT_ID` and `PAGES_PROJECT` repository variables.

The alternative, Cloudflare's own GitHub integration, works if the repository's owner installs the Cloudflare Pages app:

1. Cloudflare dashboard → **Workers & Pages** → **Create** → **Pages** → **Connect to Git**.
2. Authorise the Cloudflare Pages GitHub app for the **nas-bible-reader** repository only, and pick it.
3. Set up builds:

   | Setting | Value |
   |---|---|
   | Project name | `nas-bible-reader` (or the name you want in `*.pages.dev`) |
   | Production branch | `main` (once `web` is merged; use `web` until then) |
   | Framework preset | None |
   | Build command | `node scripts/build.mjs` |
   | Build output directory | `dist` |
   | Root directory (advanced) | `web` |
   | Environment variable | `NODE_VERSION` = `20` |

4. **Save and Deploy**. The site appears at `https://<project>.pages.dev`.
5. Optional: **Custom domains** → add the ministry's domain (for example `bible.example.org`).
6. Recommended: **Settings → Builds → Build watch paths**: include `web/*` and `bible/static/*`, so desktop-only
   changes don't redeploy the site. Under **Preview deployments**, choose *None* or only the `web` branch if you
   don't want a preview built for every branch.

Phase 2 will add two environment variables (`SUPABASE_URL`, `SUPABASE_ANON_KEY`); see `supabase/README.md`.

## Working on it

```sh
python web/build/export.py /path/to/texts   # only when the data changes (needs the desktop app's data folder)
cd web
node scripts/build.mjs                      # → dist/
node scripts/serve.mjs                      # http://localhost:8788
node --test tests/*.test.mjs                # search and storage tests
python -m pytest tests/test_export.py       # data export tests
python tests/visual_check.py                # screenshots + console-error check (needs Playwright and Chrome)
```

## Notes

- **Search** runs in the browser. The first search loads the translation's text (about 4 MB, cached for offline)
  and builds an index in well under a second. It matches the desktop app: every form of a word
  (`go` finds `went`, `gone`, `goeth`), quotes for an exact phrase, and words-starting-with when nothing else matches.
- **Offline**: the service worker caches the app and the data files you open (the last 400), so recently read
  chapters, their cross-references and words work without a connection.
- **Credits** are shown in the footer, in Settings and next to the data they cover. Original-language words and
  lexicons are from [STEP Bible](https://www.STEPBible.org) (Tyndale House Cambridge), CC BY 4.0; our changes
  are listed in `scripts/words/build.py`. No Strong's dictionary data without a licence is exported.

First deployed to Cloudflare Pages on 20 December 2026.
