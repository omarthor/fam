// Usage: npm run db:backup -- /path/to/backup.db   (online backup, safe while the app runs)
import fs from 'node:fs';
import { backup } from 'node:sqlite';
import { openDb, dbPath } from '../lib/db.mjs';
const target = process.argv[2];
if (!target) { console.error('Usage: npm run db:backup -- <target file>'); process.exit(1); }
if (!fs.existsSync(dbPath())) { console.log(`No database at ${dbPath()} yet, nothing to back up.`); process.exit(0); }
const db = openDb();
await backup(db, target);
db.close();
fs.chmodSync(target, 0o600);
console.log(`Backed up ${dbPath()} to ${target}`);
