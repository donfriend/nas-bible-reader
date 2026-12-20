# NAS Bible Reader

A free Bible reader and study notebook for Windows and Mac, from Friend Family Ministries. Your notes, highlights and bookmarks stay on your own computer.

[![Download for Windows](https://img.shields.io/badge/Download%20for%20Windows-0078D4?style=for-the-badge&logo=windows&logoColor=white)](https://github.com/nfrienddeveloper/nas-bible-reader-releases/releases/latest/download/NAS-Bible-Reader-Windows-Setup.exe) [![Download for Mac](https://img.shields.io/badge/Download%20for%20Mac-000000?style=for-the-badge&logo=apple&logoColor=white)](https://github.com/nfrienddeveloper/nas-bible-reader-releases/releases/latest/download/NAS-Bible-Reader-Mac.dmg)

Install guides: [Windows](docs/install-windows.md) · [Mac](docs/install-mac.md) · [All releases](https://github.com/nfrienddeveloper/nas-bible-reader-releases/releases/latest)

This page holds the installers and release notes. Once installed, the app updates itself: when a new version comes out, it offers **Update now**.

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

## Credits

Scripture: the King James Version, American Standard Version and World English Bible are in the public domain. Hebrew and Greek word data from [STEP Bible](https://www.STEPBible.org) (Tyndale House Cambridge), CC BY 4.0. Topics from Torrey's New Topical Textbook and Nave's Topical Bible (public domain). Spurgeon's *Morning and Evening* (1865) is in the public domain.
