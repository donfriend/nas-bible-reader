-- Church spaces. A person can belong to any number of churches. Each church chooses how people
-- join (open with its link or code, or approved by its admins) and whether members may also share
-- a church post with everyone. Church posts are ordinary posts with a church_id: visibility
-- 'friends' means "this church only", 'public' means shared with everyone (when the church allows it).
CREATE TABLE IF NOT EXISTS churches (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  name       TEXT NOT NULL,
  code       TEXT NOT NULL UNIQUE,                 -- join code, letters and numbers, e.g. CROSSROADS
  about      TEXT NOT NULL DEFAULT '',
  join_mode  TEXT NOT NULL DEFAULT 'open' CHECK (join_mode IN ('open', 'approval')),
  share_out  INTEGER NOT NULL DEFAULT 0,           -- 1: members may also share a church post with everyone
  created_by TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS church_members (
  church_id  INTEGER NOT NULL,
  user_id    TEXT NOT NULL,
  role       TEXT NOT NULL DEFAULT 'member' CHECK (role IN ('admin', 'moderator', 'member')),
  status     TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'pending')),
  joined_at  TEXT NOT NULL,
  PRIMARY KEY (church_id, user_id)
);
CREATE INDEX IF NOT EXISTS church_members_user ON church_members (user_id);
ALTER TABLE posts ADD COLUMN church_id INTEGER;
CREATE INDEX IF NOT EXISTS posts_church ON posts (church_id, id);
