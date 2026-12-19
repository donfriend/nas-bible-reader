# NAS Bible Reader

A self-hosted Bible reader and study notebook for your home network. Run it on a Raspberry Pi, NAS, Linux server or a Mac, and read from any computer, tablet or phone in a web browser. Everything stays on your own device.

## Features

**Reading**
- King James Version, plus the American Standard Version and World English Bible (all public domain)
- Side-by-side comparison with a second translation
- "Go to" box that understands references: `John 3:16`, `1 Cor 13`, `ps23`, `Rom 8:28-30`
- Links straight to a verse (`/read/43/3#v16`), with the verse highlighted on arrival
- Adjustable text size, light / sepia / dark themes, verse-by-verse or paragraph layout
- Reading mode that hides all study marks; it stays on as you move between chapters
- Left/right arrow keys for previous/next chapter, `/` to jump to the search box
- Installable as an app, with chapters you've read available offline (on `localhost` or HTTPS)

**Study**
- Tap any verse for bookmarks, five highlight colours, notes, copy and share link. Everything saves instantly without reloading the page.
- Notes with tags; Bible references you type in a note (e.g. "see Rom 5:8") become links
- My Study page listing notes, highlights and bookmarks, filterable by tag, colour or text
- Optional: Strong's numbers for KJV words with Hebrew and Greek dictionary entries, and every verse that uses each word (see the licensing note below)
- Reading plans (Bible in a Year, Bible in 90 Days, New Testament in 90 Days, Gospels in 30 Days, Psalms and Proverbs in a Month) with progress tracking
- Export your study as a JSON backup, readable Markdown, or a CSV spreadsheet; import a JSON backup into any profile

**Household and security**
- Separate profiles, each with its own bookmarks, highlights, notes and plans, optionally password-protected
- Optional site password so only your household can open the reader on the network
- CSRF protection on every change, strict Content Security Policy, throttled password attempts
- Production web server (Waitress) instead of Flask's development server
- Fast full-text search (SQLite FTS5): all words, exact phrase, any word or word prefix, filtered by testament or book, with matches highlighted and results paged

## Install

### Desktop app (Mac and Windows)

The desktop app runs the reader in its own window, with nothing else to install. Download it from the project's **Releases** page, or from the **Actions** tab (latest build, under *Artifacts*):

- **Mac (Apple Silicon):** open the `.dmg` and drag **NAS Bible Reader** to Applications. The app isn't signed by Apple, so the first time you open it, macOS will refuse; go to **System Settings → Privacy & Security** and click **Open Anyway**.
- **Windows 10/11:** run `NAS-Bible-Reader-…-Windows-Setup.exe` (no administrator rights needed), or unzip the portable version. Windows SmartScreen may warn about an unrecognised app; choose **More info → Run anyway**.

Your notes, highlights and plans are stored in `~/Library/Application Support/NAS Bible Reader` (Mac) or `%APPDATA%\NAS Bible Reader` (Windows), and are kept when you update or uninstall. Strong's word study can be added from **Settings**.

To build the Mac app yourself, double-click `build-mac.command`. It installs the build tools in a private folder, builds `NAS Bible Reader.app`, copies it to Applications, and brings across study data from a web install in the same folder. Builds for both systems are made by the **Desktop apps** workflow in `.github/workflows/desktop.yml`; push a tag such as `v2.1.0` to publish them as a release.

### Raspberry Pi / Debian Linux

```bash
git clone https://github.com/donfriend/nas-bible-reader.git
cd nas-bible-reader
sudo ./install.sh                 # options: --dir /opt/nas-bible --port 5001 --with-strongs
```

The installer downloads the Bible data (checked against pinned SHA-256 hashes) and creates a `nas-bible` service. Add `--with-strongs` to also build the Strong's word-study data. Open `http://YOUR-PI-IP:5001`, then go to **Settings → Network access** and set a site password.

Running `install.sh` again upgrades an existing install. Your `study.sqlite` is backed up first, and data from the original version is migrated automatically into a profile called "Me".

### macOS

Double-click `start.command`. The first run sets up Python and opens the reader at `http://127.0.0.1:5001`. It listens on this Mac only. To share it on your Wi-Fi, run `NAS_BIBLE_HOST=0.0.0.0 ./start.command` from Terminal and set a site password.

### Docker

```bash
docker compose up -d
```

Data, including your study notes, is kept in `./data`. To add Strong's word study, uncomment `FETCH_STRONGS` in `compose.yaml`.

### Settings

| Variable | Default | Meaning |
|---|---|---|
| `NAS_BIBLE_HOST` | `127.0.0.1` | Address to listen on (`0.0.0.0` for your network) |
| `NAS_BIBLE_PORT` | `5001` | Port |
| `NAS_BIBLE_DATA` | app folder | Where the Bible databases and `study.sqlite` live |
| `NAS_BIBLE_PASSWORD` | none | Site password (overrides the one set in Settings) |

## Service management (Linux)

```bash
sudo systemctl status nas-bible
sudo systemctl restart nas-bible
sudo journalctl -u nas-bible -f
```

## Your data

Bookmarks, highlights, notes, plans and profiles are stored in `study.sqlite`. Back it up, or use **Settings → Download backup**. `secret.key` signs login cookies; keep it private.

## Development

```bash
python3 -m venv venv && venv/bin/pip install -r requirements-dev.txt
venv/bin/python scripts/fetch_data.py --strongs
venv/bin/python -m pytest tests
NAS_BIBLE_PORT=5001 venv/bin/python app.py
```

Desktop app: `desktop.py` starts the server on `127.0.0.1` and opens a pywebview window; `nas-bible-reader.spec` (PyInstaller) and `packaging/` hold the build configuration. Run `python desktop.py` after `pip install -r requirements-desktop.txt` to try it without building, or `python desktop.py --server-only` without a window.

Code layout: `bible/routes.py` (pages and API), `bible/db.py` (databases, migration, search index), `bible/refs.py` (reference parsing and linking), `bible/study.py` (study data, export/import), `bible/search.py`, `bible/lexicon.py`, `bible/plans.py`, `bible/auth.py`, templates in `bible/templates`, CSS/JS in `bible/static`.

## Data sources and licences

- **Bible texts**: KJV, ASV and WEB from [midvash/bible-data](https://github.com/midvash/bible-data), all identified there as public domain. The project notes the original source file for its KJV import wasn't recorded.
- **Strong's dictionaries**: [Open Scriptures](https://github.com/openscriptures/strongs), licensed CC BY-SA.
- **Strong's word tags**: from [kaiserlik/kjv](https://github.com/kaiserlik/kjv), a community-tagged KJV that publishes no licence and was gathered by web scraping. Its tagged text leaves out some words in about 12% of verses, so it's used only for the word-study panel; the verse text you read always comes from the KJV database. Because of the unclear licence it is **off by default**: it's only downloaded if you ask for it (`--with-strongs`, `fetch_data.py --strongs` or `FETCH_STRONGS`). Without it, the Strong's button and pages simply don't appear.

## Security

The reader has profiles and an optional site password, but it's designed for a trusted home network or a private VPN such as Tailscale. Don't forward its port to the public internet.
