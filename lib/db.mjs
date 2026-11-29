// Single SQLite connection for the app and scripts.
import Database from 'better-sqlite3';
import fs from 'node:fs';
import path from 'node:path';

export function dbPath() {
  const url = process.env.DATABASE_URL || 'file:./data/dev.db';
  return url.startsWith('file:') ? url.slice(5) : url;
}

export function openDb(file = dbPath()) {
  if (file !== ':memory:') fs.mkdirSync(path.dirname(path.resolve(file)), { recursive: true });
  const db = new Database(file);
  db.pragma('journal_mode = WAL');
  db.pragma('foreign_keys = ON');
  db.pragma('busy_timeout = 5000');
  return db;
}

let shared;
export function getDb() {
  if (!shared) shared = openDb();
  return shared;
}
