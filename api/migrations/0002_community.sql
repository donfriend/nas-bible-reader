-- Friends and the post feed.
CREATE TABLE IF NOT EXISTS profiles (
  user_id    TEXT PRIMARY KEY,
  handle     TEXT NOT NULL UNIQUE COLLATE NOCASE,   -- @name people use to find each other
  name       TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS friendships (   -- one row per request; accepted = friends both ways
  requester  TEXT NOT NULL,
  addressee  TEXT NOT NULL,
  status     TEXT NOT NULL CHECK (status IN ('pending', 'accepted')),
  created_at TEXT NOT NULL,
  PRIMARY KEY (requester, addressee)
);
CREATE INDEX IF NOT EXISTS friendships_addressee ON friendships (addressee, status);
CREATE TABLE IF NOT EXISTS blocks (
  blocker TEXT NOT NULL, blocked TEXT NOT NULL, created_at TEXT NOT NULL,
  PRIMARY KEY (blocker, blocked)
);
CREATE TABLE IF NOT EXISTS posts (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id    TEXT NOT NULL,
  kind       TEXT NOT NULL CHECK (kind IN ('text', 'verse', 'image', 'prayer')),
  visibility TEXT NOT NULL CHECK (visibility IN ('friends', 'public')),
  body       TEXT NOT NULL DEFAULT '',
  data       TEXT NOT NULL DEFAULT '{}',          -- verse reference, verse text, image design
  hidden     INTEGER NOT NULL DEFAULT 0,          -- taken down after reports or by an admin
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS posts_user ON posts (user_id, id);
CREATE INDEX IF NOT EXISTS posts_public ON posts (visibility, hidden, id);
CREATE TABLE IF NOT EXISTS reactions (
  post_id INTEGER NOT NULL, user_id TEXT NOT NULL, kind TEXT NOT NULL CHECK (kind IN ('amen', 'prayed')),
  created_at TEXT NOT NULL,
  PRIMARY KEY (post_id, user_id, kind)
);
CREATE TABLE IF NOT EXISTS reports (
  post_id INTEGER NOT NULL, user_id TEXT NOT NULL, reason TEXT NOT NULL DEFAULT '', created_at TEXT NOT NULL,
  PRIMARY KEY (post_id, user_id)
);
