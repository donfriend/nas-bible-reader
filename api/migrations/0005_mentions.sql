-- @mentions: someone tagged a friend in a post or a comment. One row per person tagged.
CREATE TABLE IF NOT EXISTS mentions (
  user_id    TEXT NOT NULL,          -- the person tagged
  by_user    TEXT NOT NULL,          -- who tagged them
  post_id    INTEGER NOT NULL,
  comment_id INTEGER,                -- null when the tag is in the post itself
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS mentions_user ON mentions (user_id, created_at);
CREATE INDEX IF NOT EXISTS mentions_post ON mentions (post_id);
