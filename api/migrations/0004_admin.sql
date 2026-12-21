-- Devotional Studio online, moderators and the admin audit log.

-- Devotionals written in the Studio. draft is what's being edited; published is what readers see.
-- Both are the devotional's full JSON, in the same shape as the website's static files.
CREATE TABLE IF NOT EXISTS devotionals (
  id           TEXT PRIMARY KEY,                 -- lowercase-hyphen id, also the address
  title        TEXT NOT NULL DEFAULT '',
  category     TEXT,
  draft        TEXT NOT NULL,
  published    TEXT,                             -- NULL = not on the website
  position     INTEGER NOT NULL DEFAULT 1000,    -- order on the Devotionals page
  updated_at   TEXT NOT NULL,
  updated_by   TEXT,
  published_at TEXT,
  published_by TEXT
);
-- Every version that went live, so an older one can be brought back.
CREATE TABLE IF NOT EXISTS devotional_versions (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  devotional_id  TEXT NOT NULL,
  json           TEXT NOT NULL,
  published_at   TEXT NOT NULL,
  published_by   TEXT
);
CREATE INDEX IF NOT EXISTS devotional_versions_by ON devotional_versions (devotional_id, id);

-- Moderators (by sign-in email). Seeded from ADMIN_EMAILS the first time it's needed.
CREATE TABLE IF NOT EXISTS roles (
  email      TEXT PRIMARY KEY COLLATE NOCASE,
  role       TEXT NOT NULL CHECK (role IN ('admin')),
  granted_by TEXT,
  granted_at TEXT NOT NULL
);

-- People an administrator has kept out of the Community.
CREATE TABLE IF NOT EXISTS user_flags (
  user_id    TEXT PRIMARY KEY,
  banned     INTEGER NOT NULL DEFAULT 0,
  note       TEXT NOT NULL DEFAULT '',
  updated_at TEXT NOT NULL,
  updated_by TEXT
);

-- Every time an administrator looks at someone's data or changes anything.
CREATE TABLE IF NOT EXISTS audit (
  id     INTEGER PRIMARY KEY AUTOINCREMENT,
  at     TEXT NOT NULL,
  actor  TEXT NOT NULL,          -- the administrator's email
  action TEXT NOT NULL,          -- e.g. view_user, publish, ban, delete_user, grant
  target TEXT NOT NULL DEFAULT '',
  detail TEXT NOT NULL DEFAULT ''
);
CREATE INDEX IF NOT EXISTS audit_at ON audit (id DESC);
