-- Bible text for search. Loaded by scripts/bible-sql.mjs only when the text changes.
-- Kept lean (no extra indexes, no FTS column sizes) to stay inside D1's free daily write allowance.
CREATE TABLE IF NOT EXISTS verses (
  id   INTEGER PRIMARY KEY,           -- canonical order: translation, book, chapter, verse
  t    TEXT    NOT NULL,              -- translation code: kjv, asv, web
  b    INTEGER NOT NULL,
  c    INTEGER NOT NULL,
  v    INTEGER NOT NULL,
  text TEXT    NOT NULL
);
CREATE VIRTUAL TABLE IF NOT EXISTS verses_fts USING fts5 (
  text, content = 'verses', content_rowid = 'id', tokenize = 'porter unicode61 remove_diacritics 2', columnsize = 0
);

CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);

-- Everything a reader creates. One row per record; the record itself is JSON.
-- seq increases on every change for that user, so clients sync with "give me what changed since seq N".
CREATE TABLE IF NOT EXISTS records (
  user_id    TEXT    NOT NULL,
  collection TEXT    NOT NULL,
  id         TEXT    NOT NULL,
  updated_at TEXT    NOT NULL,
  deleted    INTEGER NOT NULL DEFAULT 0,
  data       TEXT    NOT NULL,
  seq        INTEGER NOT NULL,
  PRIMARY KEY (user_id, collection, id)
);
CREATE INDEX IF NOT EXISTS records_seq ON records (user_id, seq);

CREATE TABLE IF NOT EXISTS users (
  id         TEXT PRIMARY KEY,         -- the sign-in provider's user id
  email      TEXT,
  name       TEXT,
  seq        INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  seen_at    TEXT NOT NULL
);
