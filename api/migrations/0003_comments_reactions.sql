-- Comments on posts, and more kinds of reaction (🙏 Amen, ❤️ Love, 🙌 Praise God, 💪 Encouraged).

CREATE TABLE IF NOT EXISTS comments (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  post_id    INTEGER NOT NULL,
  user_id    TEXT NOT NULL,
  body       TEXT NOT NULL,                       -- plain text, at most 1000 characters
  deleted    INTEGER NOT NULL DEFAULT 0,          -- removed by its writer, the post's author or an admin
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS comments_post ON comments (post_id, id);
CREATE INDEX IF NOT EXISTS comments_user ON comments (user_id, created_at);

-- SQLite can't change a CHECK constraint in place, so the reactions table is copied into a new one
-- that allows the new kinds. Existing "amen" reactions stay "amen" (shown as 🙏) and "prayed" stays.
CREATE TABLE reactions_new (
  post_id    INTEGER NOT NULL,
  user_id    TEXT NOT NULL,
  kind       TEXT NOT NULL CHECK (kind IN ('amen', 'prayed', 'love', 'praise', 'encouraged')),
  created_at TEXT NOT NULL,
  PRIMARY KEY (post_id, user_id, kind)
);
INSERT INTO reactions_new (post_id, user_id, kind, created_at) SELECT post_id, user_id, kind, created_at FROM reactions;
DROP TABLE reactions;
ALTER TABLE reactions_new RENAME TO reactions;

-- Notifications: when each person last opened their notifications, and when a friendship was accepted.
CREATE TABLE IF NOT EXISTS notif_seen (
  user_id TEXT PRIMARY KEY,
  seen_at TEXT NOT NULL
);
ALTER TABLE friendships ADD COLUMN accepted_at TEXT;
