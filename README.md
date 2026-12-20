# NAS Bible Reader

A Bible reader and study notebook that keeps everything on your own device. Use it as a **desktop app on Windows or Mac**, or host it on a Raspberry Pi, NAS or server and read from any computer, tablet or phone on your home network.

[![Download for Windows](https://img.shields.io/badge/Download%20for%20Windows-0078D4?style=for-the-badge&logo=windows&logoColor=white)](https://github.com/nfrienddeveloper/nas-bible-reader-releases/releases/latest/download/NAS-Bible-Reader-Windows-Setup.exe) [![Download for Mac](https://img.shields.io/badge/Download%20for%20Mac-000000?style=for-the-badge&logo=apple&logoColor=white)](https://github.com/nfrienddeveloper/nas-bible-reader-releases/releases/latest/download/NAS-Bible-Reader-Mac.dmg)

Install guides: [Windows](docs/install-windows.md) · [Mac](docs/install-mac.md) · [All releases](https://github.com/nfrienddeveloper/nas-bible-reader-releases/releases/latest)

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
- Built-in cross-references you can switch on or off: about 73,000 links, including 2,300 hand-chosen ones with a note on why each matters, shown under each verse and in a **Related** list with the verse text. You can also import your own sets (CSV or JSON); see [Cross-references](docs/cross-references.md)
- A **History** button on every chapter: historical background and archaeological finds (what they are, why they matter, where to see them), with sources. Covers all 66 books plus 200+ key chapters, and you can add your own family notes; see [History notes](docs/history.md)
- **Original words**: tap a verse and choose **Original words** to see the Hebrew, Aramaic or Greek behind it, word by word: the original script, transliteration, English gloss, Strong's number and grammar in plain English. Tap a word for its dictionary entry, how it's translated, and every verse where it's used; see [Original words](docs/original-words.md)
- **Topics**: about 5,900 Bible topics from Torrey's and Nave's topical Bibles, searchable A–Z, plus overviews of 22 major doctrines that say where Christian traditions differ. Tap a verse and choose **Topics** to see every topic that lists it; see [Topics](docs/topics.md)
- **Devotional**: Charles H. Spurgeon's *Morning and Evening* (1865, public domain), a morning and an evening reading for every day of the year including February 29, with the key verse linked into the reader
- **Verse of the day** at the top of the reader and the Devotional page, one of 366 well-known verses chosen for each date (hide it for the day with ×)
- **Share as image**: tap a verse, choose *Share as image*, pick a background and add following verses; save it or copy it to paste into a message
- **Prayer list** (My Study → Prayer): requests with verses to pray and tags; mark them answered with the date and how God answered
- **Reading streak** on My Study: days in a row and a calendar of the last few months; a day counts when you read a chapter, tick off a plan day or finish the devotional
- **▶ Listen**: reads the chapter aloud with your computer's own voices, highlighting each verse, with speed and voice choices and an option to carry on to the next chapter; see [Everyday features](docs/everyday.md)
- My Study page listing notes, highlights and bookmarks, filterable by tag, colour or text
- Optional: Strong's numbers attached to the KJV's English words ("KJV Strong's"), an older word-study source with an unclear licence (see the licensing note below). The built-in **Original words** covers the same ground and needs no download
- Reading plans (Bible in a Year, Bible in 90 Days, New Testament in 90 Days, Gospels in 30 Days, Psalms and Proverbs in a Month) with progress tracking
- Export your study as a JSON backup, readable Markdown, or a CSV spreadsheet; import a JSON backup into any profile

**Household and security**
- Separate profiles, each with its own bookmarks, highlights, notes and plans, optionally password-protected
- Optional site password so only your household can open the reader on the network
- CSRF protection on every change, strict Content Security Policy, throttled password attempts
- Production web server (Waitress) instead of Flask's development server
- Fast full-text search (SQLite FTS5): all words, exact phrase, any word or word prefix, filtered by testament or book, with matches highlighted and results paged

## Install

### Desktop app (Mac and Windows) — easiest

Runs in its own window with nothing else to install.

| | Download | Instructions |
|---|---|---|
| **Windows 10/11** | [Installer](https://github.com/nfrienddeveloper/nas-bible-reader-releases/releases/latest/download/NAS-Bible-Reader-Windows-Setup.exe) · [Single .exe](https://github.com/nfrienddeveloper/nas-bible-reader-releases/releases/latest/download/NAS-Bible-Reader-Windows.exe) · [Portable .zip](https://github.com/nfrienddeveloper/nas-bible-reader-releases/releases/latest/download/NAS-Bible-Reader-Windows-Portable.zip) | [Windows install guide](docs/install-windows.md) |
| **Mac (Apple Silicon)** | [NAS-Bible-Reader-Mac.dmg](https://github.com/nfrienddeveloper/nas-bible-reader-releases/releases/latest/download/NAS-Bible-Reader-Mac.dmg) | [Mac install guide](docs/install-mac.md) |

The apps aren't signed with paid certificates, so the first launch needs one extra click: **More info → Run anyway** on Windows, or **System Settings → Privacy & Security → Open Anyway** on a Mac. The guides walk through it.

The apps update themselves: when a new release is published, they show an **Update now** bar, then download, verify and install it.

Study data is kept in `%APPDATA%\NAS Bible Reader` (Windows) or `~/Library/Application Support/NAS Bible Reader` (Mac), so updating or uninstalling keeps your notes. Strong's word study can be added from **Settings**.

**Building the apps.** The **Desktop apps** workflow (`.github/workflows/desktop.yml`) builds and tests all of the downloads on every pull request that touches the desktop code. Push a tag such as `v2.1.0` and it publishes them as a release, which the links above point to. To build the Mac app on your own Mac, double-click `build-mac.command`; it installs the build tools in a private folder, builds `NAS Bible Reader.app`, copies it to Applications, and brings across study data from a web install in the same folder.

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
- **Original words** (Hebrew, Aramaic and Greek text, glosses, grammar and lexicons): [STEPBible-Data](https://github.com/STEPBible/STEPBible-Data) by Tyndale House Cambridge and STEPBible.org, licensed [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Uses TAHOT, TAGNT, TBESH, TBESG, TEHMC and TEGMC; the changes made are listed in `scripts/words/build.py`.
- **Topics**: Torrey's New Topical Textbook (1897) and Nave's Topical Bible (1896), both public domain, as digitised by the [NEUU Bible Topics Dataset](https://github.com/neuu-org/bible-topics-dataset) (CC BY 4.0). The doctrine overviews were written for this app by Claude (Anthropic).
- **Strong's dictionaries**: [Open Scriptures](https://github.com/openscriptures/strongs), licensed CC BY-SA.
- **Strong's word tags**: from [kaiserlik/kjv](https://github.com/kaiserlik/kjv), a community-tagged KJV that publishes no licence and was gathered by web scraping. Its tagged text leaves out some words in about 12% of verses, so it's used only for the word-study panel; the verse text you read always comes from the KJV database. Because of the unclear licence it is **off by default**: it's only downloaded if you ask for it (`--with-strongs`, `fetch_data.py --strongs` or `FETCH_STRONGS`). Without it, the Strong's button and pages simply don't appear.

## Security

The reader has profiles and an optional site password, but it's designed for a trusted home network or a private VPN such as Tailscale. Don't forward its port to the public internet.
