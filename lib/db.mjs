// Single SQLite connection for the app and scripts.
// Uses Node's built-in node:sqlite (no native npm module, so no compiler is ever needed on the server).
import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';

export function dbPath() {
  // Production must name its database explicitly, so the app and the npm scripts can never
  // end up on two different files (the scripts load .env via --env-file-if-exists).
  if (!process.env.DATABASE_URL && process.env.NODE_ENV === 'production') {
    throw new Error('DATABASE_URL is not set. Check /home/fam/fam/.env (see .env.example).');
  }
  const url = process.env.DATABASE_URL || 'file:./data/dev.db';
  return url.startsWith('file:') ? url.slice(5) : url;
}

export function openDb(file = dbPath()) {
  if (file !== ':memory:') fs.mkdirSync(path.dirname(path.resolve(file)), { recursive: true });
  const db = new DatabaseSync(file);
  db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;');
  return db;
}

// Runs fn inside BEGIN/COMMIT, rolling back on error.
export function transaction(db, fn) {
  db.exec('BEGIN IMMEDIATE');
  try {
    const result = fn();
    db.exec('COMMIT');
    return result;
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}

let shared;
export function getDb() {
  if (!shared) shared = openDb();
  return shared;
}
