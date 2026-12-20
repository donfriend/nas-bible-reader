"""Database access: Bible texts (read-only), study data, search index."""
import logging
import os
import shutil
import sqlite3
import time
from pathlib import Path

from flask import current_app, g

log = logging.getLogger("nas-bible")

TRANSLATIONS = [
    ("kjv", "King James Version", "KJV"),
    ("asv", "American Standard Version", "ASV"),
    ("web", "World English Bible", "WEB"),
]
SCHEMA_VERSION = 2


def data_path(name, app=None):
    """Writable per-user file: study.sqlite, index.sqlite, secret.key, downloads."""
    return os.path.join((app or current_app).config["DATA_DIR"], name)


def text_path(name, app=None):
    """Bible text: a copy in the data folder wins over the bundled read-only copy."""
    cfg = (app or current_app).config
    own = os.path.join(cfg["DATA_DIR"], name)
    if os.path.exists(own) or not cfg.get("TEXT_DIR"):
        return own
    return os.path.join(cfg["TEXT_DIR"], name)


def _ro(path):
    con = sqlite3.connect(Path(path).resolve().as_uri() + "?mode=ro", uri=True,
                          check_same_thread=False)
    return con


def _cached(key, factory):
    con = getattr(g, key, None)
    if con is None:
        con = factory()
        setattr(g, key, con)
        g.setdefault("_dbs", []).append(con)
    return con


def bible(code="kjv"):
    if code not in current_app.config["TRANSLATIONS"]:
        code = "kjv"
    return _cached("bible_" + code, lambda: _ro(text_path(code + ".sqlite")))


def strongs():
    path = text_path("strongs.sqlite")
    if not os.path.exists(path):
        return None
    return _cached("strongs_db", lambda: _ro(path))


def study():
    def make():
        con = sqlite3.connect(data_path("study.sqlite"), timeout=10)
        con.row_factory = sqlite3.Row
        con.execute("PRAGMA foreign_keys=ON")
        return con
    return _cached("study_db", make)


def index():
    return _cached("index_db", lambda: _ro(data_path("index.sqlite")))


def close_all(_exc=None):
    for con in g.pop("_dbs", []):
        try:
            con.close()
        except sqlite3.Error:
            pass


# ---------------------------------------------------------------- schema

STUDY_SCHEMA = """
CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL UNIQUE COLLATE NOCASE,
    pw_hash TEXT,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS bookmarks (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    book_id INTEGER NOT NULL, chapter INTEGER NOT NULL, verse INTEGER NOT NULL,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(user_id, book_id, chapter, verse)
);
CREATE TABLE IF NOT EXISTS highlights (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    book_id INTEGER NOT NULL, chapter INTEGER NOT NULL, verse INTEGER NOT NULL,
    color TEXT NOT NULL DEFAULT 'yellow',
    created_at TEXT DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(user_id, book_id, chapter, verse)
);
CREATE TABLE IF NOT EXISTS notes (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    book_id INTEGER NOT NULL, chapter INTEGER NOT NULL, verse INTEGER NOT NULL,
    note TEXT NOT NULL, tags TEXT NOT NULL DEFAULT '',
    created_at TEXT DEFAULT CURRENT_TIMESTAMP,
    updated_at TEXT DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(user_id, book_id, chapter, verse)
);
CREATE TABLE IF NOT EXISTS plan_enrollments (
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    plan_id TEXT NOT NULL, start_date TEXT NOT NULL,
    PRIMARY KEY (user_id, plan_id)
);
CREATE TABLE IF NOT EXISTS plan_days (
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    plan_id TEXT NOT NULL, day INTEGER NOT NULL,
    done_at TEXT DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (user_id, plan_id, day)
);
CREATE TABLE IF NOT EXISTS app_settings (key TEXT PRIMARY KEY, value TEXT);
CREATE TABLE IF NOT EXISTS sermons (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    title TEXT NOT NULL DEFAULT '',
    passage TEXT NOT NULL DEFAULT '',
    body TEXT NOT NULL DEFAULT '{}',
    created_at TEXT DEFAULT CURRENT_TIMESTAMP,
    updated_at TEXT DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_sermons_user ON sermons(user_id, updated_at);
CREATE INDEX IF NOT EXISTS idx_bm_ch ON bookmarks(user_id, book_id, chapter);
CREATE INDEX IF NOT EXISTS idx_hl_ch ON highlights(user_id, book_id, chapter);
CREATE INDEX IF NOT EXISTS idx_nt_ch ON notes(user_id, book_id, chapter);
"""


def _columns(con, table):
    return {r[1] for r in con.execute(f"PRAGMA table_info({table})")}


def init_study(path):
    """Create or migrate study.sqlite. Safe to run on every start."""
    existed = os.path.exists(path)
    con = sqlite3.connect(path, timeout=10)
    try:
        version = con.execute("PRAGMA user_version").fetchone()[0]
        tables = {r[0] for r in con.execute(
            "SELECT name FROM sqlite_master WHERE type='table'")}
        legacy = existed and version < SCHEMA_VERSION and "bookmarks" in tables \
            and "user_id" not in _columns(con, "bookmarks")
        if legacy:
            con.close()
            backup = f"{path}.before-upgrade-{time.strftime('%Y%m%d-%H%M%S')}"
            shutil.copy2(path, backup)
            log.info("Backed up study data to %s", backup)
            con = sqlite3.connect(path, timeout=10)
            _migrate_v1(con)
        con.executescript(STUDY_SCHEMA)
        if not con.execute("SELECT 1 FROM users LIMIT 1").fetchone():
            con.execute("INSERT INTO users (name) VALUES ('Me')")
        con.execute(f"PRAGMA user_version={SCHEMA_VERSION}")
        con.execute("PRAGMA journal_mode=WAL")
        con.commit()
    finally:
        con.close()


def _migrate_v1(con):
    """Original single-user tables -> per-user tables (all data to 'Me')."""
    con.isolation_level = None
    con.execute("BEGIN")
    existing = {r[0] for r in con.execute("SELECT name FROM sqlite_master WHERE type='table'")}
    for table in ("bookmarks", "highlights", "notes"):
        if table in existing:
            con.execute(f"ALTER TABLE {table} RENAME TO old_{table}")
    for stmt in STUDY_SCHEMA.split(";"):
        if stmt.strip():
            con.execute(stmt)
    con.execute("INSERT OR IGNORE INTO users (id, name) VALUES (1, 'Me')")
    names = {r[0] for r in con.execute("SELECT name FROM sqlite_master WHERE type='table'")}
    if "old_bookmarks" in names:
        con.execute("""INSERT OR IGNORE INTO bookmarks (user_id, book_id, chapter, verse, created_at)
                       SELECT 1, book_id, chapter, verse, COALESCE(created_at, CURRENT_TIMESTAMP)
                       FROM old_bookmarks""")
    if "old_highlights" in names:
        con.execute("""INSERT OR IGNORE INTO highlights (user_id, book_id, chapter, verse, color)
                       SELECT 1, book_id, chapter, verse, color FROM old_highlights""")
    if "old_notes" in names:
        con.execute("""INSERT OR IGNORE INTO notes (user_id, book_id, chapter, verse, note, updated_at)
                       SELECT 1, book_id, chapter, verse, note, COALESCE(updated_at, CURRENT_TIMESTAMP)
                       FROM old_notes""")
    for t in ("old_bookmarks", "old_highlights", "old_notes"):
        con.execute(f"DROP TABLE IF EXISTS {t}")
    con.execute(f"PRAGMA user_version={SCHEMA_VERSION}")
    con.execute("COMMIT")
    con.isolation_level = ""
    log.info("Migrated study data to multi-profile format")


# ---------------------------------------------------------------- search index

def fts_available():
    try:
        con = sqlite3.connect(":memory:")
        con.execute("CREATE VIRTUAL TABLE t USING fts5(x)")
        con.close()
        return True
    except sqlite3.OperationalError:
        return False


def build_index(app, codes):
    """(Re)build the FTS5 index for each translation whose file changed."""
    path = data_path("index.sqlite", app)
    con = sqlite3.connect(path)
    try:
        con.execute("CREATE TABLE IF NOT EXISTS meta (name TEXT PRIMARY KEY, stamp TEXT)")
        for code in codes:
            src = text_path(code + ".sqlite", app)
            st = os.stat(src)
            stamp = f"{st.st_size}-{int(st.st_mtime)}"
            row = con.execute("SELECT stamp FROM meta WHERE name=?", (code,)).fetchone()
            if row and row[0] == stamp:
                continue
            t0 = time.time()
            con.execute(f"DROP TABLE IF EXISTS fts_{code}")
            con.execute(f"""CREATE VIRTUAL TABLE fts_{code} USING fts5(
                text, book_id UNINDEXED, chapter UNINDEXED, number UNINDEXED,
                tokenize='unicode61 remove_diacritics 2')""")
            s = _ro(src)
            rows = s.execute("SELECT id, text, book_id, chapter, number FROM verses "
                             "ORDER BY book_id, chapter, number").fetchall()
            s.close()
            # rowid in canonical order so ORDER BY rowid is reading order
            con.executemany(f"INSERT INTO fts_{code} (rowid, text, book_id, chapter, number) "
                            "VALUES (?,?,?,?,?)",
                            [(i, r[1], r[2], r[3], r[4]) for i, r in enumerate(rows, 1)])
            con.execute("INSERT OR REPLACE INTO meta VALUES (?,?)", (code, stamp))
            con.commit()
            log.info("Built search index for %s in %.1fs", code, time.time() - t0)
    finally:
        con.close()


def chapter_map(app):
    con = _ro(text_path("kjv.sqlite", app))
    rows = con.execute("SELECT book_id, MAX(chapter) FROM verses GROUP BY book_id").fetchall()
    con.close()
    return {b: c for b, c in rows}
