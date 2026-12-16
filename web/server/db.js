// SQLite 存储（Node 内置 node:sqlite，不需要安装依赖）
const { DatabaseSync } = require('node:sqlite');

const SCHEMA = `
CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  points INTEGER NOT NULL DEFAULT 0,
  daily_date TEXT NOT NULL DEFAULT '',
  daily_used INTEGER NOT NULL DEFAULT 0,
  detect_count INTEGER NOT NULL DEFAULT 0,
  voice TEXT NOT NULL DEFAULT 'us',
  streak INTEGER NOT NULL DEFAULT 0,
  last_study_date TEXT,
  login_code_hash TEXT UNIQUE,
  created_ip TEXT,
  created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at INTEGER NOT NULL,
  last_seen_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS sessions_user ON sessions(user_id);
CREATE TABLE IF NOT EXISTS words (
  word_key TEXT PRIMARY KEY,
  detail TEXT NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS recognitions (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  photo TEXT NOT NULL,
  place TEXT NOT NULL,
  objects TEXT NOT NULL,
  image_width INTEGER NOT NULL DEFAULT 0,
  image_height INTEGER NOT NULL DEFAULT 0,
  charged INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS cards (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  word_key TEXT NOT NULL,
  en TEXT NOT NULL,
  zh TEXT NOT NULL,
  category TEXT NOT NULL,
  place TEXT NOT NULL,
  photo TEXT NOT NULL,
  bbox TEXT,
  recognition_id TEXT,
  last_recognition_id TEXT,
  detail TEXT NOT NULL,
  encounter_count INTEGER NOT NULL DEFAULT 1,
  stage INTEGER NOT NULL DEFAULT 0,
  next_review_at INTEGER NOT NULL,
  last_reviewed_at INTEGER,
  correct INTEGER NOT NULL DEFAULT 0,
  wrong INTEGER NOT NULL DEFAULT 0,
  shared INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  UNIQUE (user_id, word_key)
);
CREATE INDEX IF NOT EXISTS cards_user_created ON cards(user_id, created_at);
CREATE INDEX IF NOT EXISTS cards_user_due ON cards(user_id, next_review_at);
CREATE TABLE IF NOT EXISTS decks (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  UNIQUE (user_id, name)
);
CREATE TABLE IF NOT EXISTS card_decks (
  card_id TEXT NOT NULL REFERENCES cards(id) ON DELETE CASCADE,
  deck_id TEXT NOT NULL REFERENCES decks(id) ON DELETE CASCADE,
  PRIMARY KEY (card_id, deck_id)
);
-- 从场景课收藏的句子，和单词卡一样按间隔重复复习
CREATE TABLE IF NOT EXISTS saved_phrases (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  scene_id TEXT NOT NULL,
  en TEXT NOT NULL,
  zh TEXT NOT NULL,
  note TEXT NOT NULL DEFAULT '',
  stage INTEGER NOT NULL DEFAULT 0,
  next_review_at INTEGER NOT NULL,
  last_reviewed_at INTEGER,
  correct INTEGER NOT NULL DEFAULT 0,
  wrong INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  UNIQUE (user_id, scene_id, en)
);
CREATE INDEX IF NOT EXISTS phrases_user_due ON saved_phrases(user_id, next_review_at);
-- 按 IP、按天计数（新建账号、调用识别模型），防止换账号刷免费次数
CREATE TABLE IF NOT EXISTS ip_usage (
  ip TEXT NOT NULL,
  day TEXT NOT NULL,
  kind TEXT NOT NULL,
  count INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (ip, day, kind)
);
-- 全站当天调用识别模型的总数，控制模型费用上限
CREATE TABLE IF NOT EXISTS daily_usage (
  day TEXT NOT NULL,
  kind TEXT NOT NULL,
  count INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (day, kind)
);
`;

function openDb(file) {
  const db = new DatabaseSync(file);
  db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;');
  db.exec(SCHEMA);
  return db;
}

// 同步执行一组语句；出错回滚
function tx(db, fn) {
  db.exec('BEGIN IMMEDIATE');
  try {
    const r = fn();
    db.exec('COMMIT');
    return r;
  } catch (e) {
    db.exec('ROLLBACK');
    throw e;
  }
}

module.exports = { openDb, tx };
