-- ViewRight database schema at migration version 5. Schema and migration versions only: no user rows.
CREATE TABLE _migrations (version INTEGER PRIMARY KEY, applied_at INTEGER NOT NULL);
CREATE TABLE pinned_files (
  path         TEXT PRIMARY KEY,
  display_name TEXT NOT NULL,
  format       TEXT NOT NULL,        -- 'md' | 'mdx' | 'txt' | 'pdf'
  sort_order   INTEGER NOT NULL,
  pinned_at    INTEGER NOT NULL
, kind TEXT NOT NULL DEFAULT 'file');
CREATE TABLE recent_files (
  path           TEXT PRIMARY KEY,
  display_name   TEXT NOT NULL,
  format         TEXT NOT NULL,
  opened_at      INTEGER NOT NULL,
  last_view      TEXT,               -- 'preview' | 'source' | 'split'
  last_scroll_pos INTEGER DEFAULT 0
, view_meta TEXT);
CREATE INDEX idx_recent_by_opened ON recent_files(opened_at DESC);
CREATE TABLE session_tabs (sort_order INTEGER PRIMARY KEY, path TEXT NOT NULL, active INTEGER NOT NULL DEFAULT 0);
CREATE TABLE settings_kv (key TEXT PRIMARY KEY, value TEXT NOT NULL, updated_at TEXT NOT NULL);
INSERT INTO _migrations(version, applied_at) VALUES(1, 0);
INSERT INTO _migrations(version, applied_at) VALUES(2, 0);
INSERT INTO _migrations(version, applied_at) VALUES(3, 0);
INSERT INTO _migrations(version, applied_at) VALUES(4, 0);
INSERT INTO _migrations(version, applied_at) VALUES(5, 0);
