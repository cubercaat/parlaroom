const path = require('node:path');
const fs = require('node:fs');
const { DatabaseSync } = require('node:sqlite');

const DB_PATH = process.env.DB_PATH || path.join(__dirname, '..', 'data', 'parlaroom.db');
fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });

// Storage: a local SQLite file by default. On hosts whose disk is wiped on every restart (Render free),
// set TURSO_DATABASE_URL + TURSO_AUTH_TOKEN: the same file becomes an embedded replica of a Turso cloud
// database, so accounts and progress survive restarts.
let db;
const TURSO = process.env.TURSO_DATABASE_URL;
if (TURSO) {
  const Database = require('libsql');
  db = new Database(DB_PATH, { syncUrl: TURSO, authToken: process.env.TURSO_AUTH_TOKEN });
  db.sync();
  setInterval(() => { try { db.sync(); } catch (e) { console.error('[db sync]', e.message); } }, 30_000).unref();
  try { db.exec('PRAGMA foreign_keys = ON;'); } catch { /* not every replica mode accepts pragmas */ }
  console.log('Database: Turso replica of', TURSO.replace(/\?.*$/, ''));
} else {
  db = new DatabaseSync(DB_PATH);
  db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;');
}

db.exec(`
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  email TEXT UNIQUE NOT NULL,
  pass_hash TEXT NOT NULL,
  name TEXT NOT NULL,
  country TEXT DEFAULT '',
  ui_lang TEXT DEFAULT 'en',
  native_lang TEXT DEFAULT 'en',
  bio TEXT DEFAULT '',
  learning_lang TEXT,
  level TEXT,
  interests TEXT DEFAULT '[]',
  onboarded INTEGER DEFAULT 0,
  is_admin INTEGER DEFAULT 0,
  banned INTEGER DEFAULT 0,
  ai_day TEXT,
  ai_count INTEGER DEFAULT 0,
  created_at INTEGER NOT NULL,
  last_seen INTEGER
);

CREATE TABLE IF NOT EXISTS sessions (
  token TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS personas (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  lang TEXT NOT NULL,
  preset_id TEXT,
  name TEXT NOT NULL,
  gender TEXT NOT NULL,
  age INTEGER NOT NULL,
  city TEXT NOT NULL,
  interests TEXT DEFAULT '[]',
  style TEXT NOT NULL,
  topic TEXT,
  temperament TEXT NOT NULL,
  correction_timing TEXT NOT NULL,
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS ai_sessions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  persona_id INTEGER NOT NULL REFERENCES personas(id) ON DELETE CASCADE,
  lang TEXT NOT NULL,
  level TEXT NOT NULL,
  current_level TEXT NOT NULL,
  started_at INTEGER NOT NULL,
  ended_at INTEGER,
  report TEXT
);

CREATE TABLE IF NOT EXISTS ai_messages (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  session_id INTEGER NOT NULL REFERENCES ai_sessions(id) ON DELETE CASCADE,
  role TEXT NOT NULL,
  content TEXT NOT NULL,
  corrections TEXT DEFAULT '[]',
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS rooms (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  kind TEXT NOT NULL,           -- 'dm' | 'group'
  lang TEXT NOT NULL,
  level TEXT,
  topic TEXT,
  title TEXT,
  max_members INTEGER NOT NULL DEFAULT 2,
  created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at INTEGER NOT NULL,
  closed INTEGER DEFAULT 0
);

CREATE TABLE IF NOT EXISTS room_members (
  room_id INTEGER NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  joined_at INTEGER NOT NULL,
  left_at INTEGER,
  PRIMARY KEY (room_id, user_id)
);

CREATE TABLE IF NOT EXISTS room_messages (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  room_id INTEGER NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
  user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  kind TEXT NOT NULL DEFAULT 'text',   -- 'text' | 'system' | 'intro'
  content TEXT NOT NULL,
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS friends (
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  friend_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (user_id, friend_id)
);

CREATE TABLE IF NOT EXISTS blocks (
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  blocked_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (user_id, blocked_id)
);

CREATE TABLE IF NOT EXISTS reports (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  reporter_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  target_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  room_id INTEGER,
  reason TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'open',
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS activity (
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  day TEXT NOT NULL,
  lang TEXT NOT NULL,
  seconds INTEGER DEFAULT 0,
  messages INTEGER DEFAULT 0,
  words INTEGER DEFAULT 0,
  PRIMARY KEY (user_id, day, lang)
);

CREATE TABLE IF NOT EXISTS mistakes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  lang TEXT NOT NULL,
  type TEXT NOT NULL,
  wrong TEXT NOT NULL,
  right_text TEXT NOT NULL,
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS saved_words (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  lang TEXT NOT NULL,
  word TEXT NOT NULL,
  translation TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  UNIQUE (user_id, lang, word)
);

CREATE TABLE IF NOT EXISTS level_history (
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  lang TEXT NOT NULL,
  level TEXT NOT NULL,
  at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS exams (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  lang TEXT NOT NULL,
  level TEXT,
  result TEXT NOT NULL,
  created_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_room_messages_room ON room_messages(room_id, id);
CREATE INDEX IF NOT EXISTS idx_ai_messages_session ON ai_messages(session_id, id);
CREATE INDEX IF NOT EXISTS idx_mistakes_user ON mistakes(user_id, lang);
`);

// Lightweight migrations for columns added after the first release
function addColumn(table, column, def) {
  const cols = db.prepare(`PRAGMA table_info(${table})`).all().map((c) => c.name);
  if (!cols.includes(column)) db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${def}`);
}
addColumn('activity', 'speak_seconds', 'INTEGER DEFAULT 0');
addColumn('activity', 'spoken_words', 'INTEGER DEFAULT 0');
addColumn('ai_messages', 'mode', "TEXT DEFAULT 'text'");
addColumn('ai_messages', 'help', 'TEXT');
addColumn('ai_messages', 'parts', 'TEXT');
addColumn('ai_sessions', 'lesson', 'TEXT');
db.exec(`CREATE TABLE IF NOT EXISTS study_plans (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  lang TEXT NOT NULL,
  target REAL NOT NULL,
  months INTEGER NOT NULL,
  start_day TEXT NOT NULL,
  data TEXT NOT NULL,
  remind_at TEXT DEFAULT '19:00',
  tz_offset INTEGER DEFAULT -300,
  last_reminded TEXT,
  active INTEGER DEFAULT 1,
  created_at INTEGER NOT NULL
)`);
db.exec(`CREATE TABLE IF NOT EXISTS plan_tasks (
  plan_id INTEGER NOT NULL REFERENCES study_plans(id) ON DELETE CASCADE,
  day TEXT NOT NULL,
  idx INTEGER NOT NULL,
  status TEXT NOT NULL,
  answer TEXT,
  result TEXT,
  done_at INTEGER,
  PRIMARY KEY (plan_id, day, idx)
)`);
db.exec(`CREATE TABLE IF NOT EXISTS notifications (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind TEXT NOT NULL,
  title TEXT NOT NULL,
  body TEXT DEFAULT '',
  link TEXT DEFAULT '',
  read INTEGER DEFAULT 0,
  created_at INTEGER NOT NULL
)`);
db.exec(`CREATE TABLE IF NOT EXISTS push_subs (
  endpoint TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  sub TEXT NOT NULL,
  created_at INTEGER NOT NULL
)`);
db.exec(`CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL)`);
db.exec(`CREATE TABLE IF NOT EXISTS voices (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  owner_name TEXT NOT NULL,
  provider TEXT NOT NULL,
  provider_id TEXT NOT NULL,
  lang TEXT NOT NULL,
  consent_text TEXT NOT NULL,
  created_at INTEGER NOT NULL
)`);
addColumn('personas', 'voice_id', 'INTEGER');
addColumn('personas', 'memory', 'TEXT');
addColumn('users', 'tier', "TEXT DEFAULT 'free'");
addColumn('users', 'tts_day', 'TEXT');
addColumn('users', 'tts_chars', 'INTEGER DEFAULT 0');
addColumn('users', 'stt_day', 'TEXT');
addColumn('users', 'stt_secs', 'INTEGER DEFAULT 0');
db.exec(`CREATE TABLE IF NOT EXISTS lesson_progress (
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  lang TEXT NOT NULL,
  code TEXT NOT NULL,
  done_at INTEGER NOT NULL,
  PRIMARY KEY (user_id, lang, code)
)`);
addColumn('personas', 'face', 'TEXT');
addColumn('mistakes', 'session_id', 'INTEGER');

const now = () => Date.now();
const today = () => new Date().toISOString().slice(0, 10);

// libsql adds a _metadata field to rows; keep rows identical across both drivers
const clean = (r) => { if (r && r._metadata !== undefined) delete r._metadata; return r; };
function one(sql, ...params) { return clean(db.prepare(sql).get(...params)); }
function all(sql, ...params) { return db.prepare(sql).all(...params).map(clean); }
function run(sql, ...params) { return db.prepare(sql).run(...params); }

function tx(fn) {
  db.exec('BEGIN');
  try { const r = fn(); db.exec('COMMIT'); return r; } catch (e) { db.exec('ROLLBACK'); throw e; }
}

function countWords(text) {
  return (String(text).trim().match(/[\p{L}\p{N}']+/gu) || []).length
    // Xitoy/yapon/koreys matnlarida bo'sh joy yo'q: belgilar soni / 2
    || Math.ceil([...String(text).replace(/\s/g, '')].length / 2);
}

// speakSeconds / spokenText: time actually talking and what was said (from speech recognition)
function logActivity(userId, lang, { seconds = 0, messages = 0, text = '', speakSeconds = 0, spokenText = '' } = {}) {
  const words = text ? countWords(text) : 0;
  const spoken = spokenText ? countWords(spokenText) : 0;
  run(`INSERT INTO activity (user_id, day, lang, seconds, messages, words, speak_seconds, spoken_words) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(user_id, day, lang) DO UPDATE SET
         seconds = seconds + excluded.seconds,
         messages = messages + excluded.messages,
         words = words + excluded.words,
         speak_seconds = speak_seconds + excluded.speak_seconds,
         spoken_words = spoken_words + excluded.spoken_words`,
  userId, today(), lang, seconds, messages, words, Math.round(speakSeconds), spoken);
}

module.exports = { db, one, all, run, tx, now, today, logActivity, countWords };
