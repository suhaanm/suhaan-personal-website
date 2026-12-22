-- The leaderboard's database (Cloudflare D1, binding DB). Safe to run again.
CREATE TABLE IF NOT EXISTS settings (name TEXT PRIMARY KEY, value TEXT NOT NULL);
-- signs each game's dice; made here, so it is never in the repository or on anyone's screen
INSERT OR IGNORE INTO settings VALUES ('key', lower(hex(randomblob(32))));
CREATE TABLE IF NOT EXISTS scores (
  id INTEGER PRIMARY KEY,
  game TEXT NOT NULL UNIQUE,          -- one entry per game
  name TEXT NOT NULL,
  bots INTEGER NOT NULL,
  rounds INTEGER NOT NULL,
  moves TEXT NOT NULL,                -- every decision, so tools/leaderboard.py can check the bots' moves too
  created TEXT NOT NULL DEFAULT (datetime('now')),
  hidden INTEGER NOT NULL DEFAULT 0   -- taken off the board by Suhaan
);
CREATE INDEX IF NOT EXISTS best ON scores (hidden, bots DESC, rounds, id);
