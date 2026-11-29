// Usage (on the server, as fam, in ~/fam):  npm run user:add -- <email> "<Name>" [admin|member]
// Prompts for the password without echoing it.
import readline from 'node:readline';
import { openDb } from '../lib/db.mjs';
import { migrate } from '../lib/migrations.mjs';
import { createUser } from '../lib/auth.mjs';

const [email, name, role = 'member'] = process.argv.slice(2);
if (!email || !name || !['admin', 'member'].includes(role)) {
  console.error('Usage: npm run user:add -- <email> "<Name>" [admin|member]');
  process.exit(1);
}

function askHidden(question) {
  return new Promise((resolve) => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    rl._writeToOutput = (s) => { if (s.includes(question)) process.stdout.write(s); };
    rl.question(question, (answer) => { rl.close(); process.stdout.write('\n'); resolve(answer); });
  });
}

const pw = await askHidden('Password (min 10 chars): ');
const pw2 = await askHidden('Repeat password: ');
if (pw !== pw2) { console.error('Passwords do not match.'); process.exit(1); }
const db = openDb();
migrate(db);
createUser(db, { email, name, role, password: pw });
db.close();
console.log(`Created ${role} ${name} <${email}>`);
