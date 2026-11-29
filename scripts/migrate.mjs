import { openDb, dbPath } from '../lib/db.mjs';
import { migrate } from '../lib/migrations.mjs';
const db = openDb();
const applied = migrate(db);
db.close();
console.log(applied.length ? `Applied migrations ${applied.join(', ')} to ${dbPath()}` : `No pending migrations (${dbPath()})`);
