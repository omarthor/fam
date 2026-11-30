// Password hashing (scrypt), sessions (random token, only its hash stored) and login throttling.
import crypto from 'node:crypto';

const SESSION_DAYS = 30;
const MAX_FAILS = 10; // per email per 15 minutes

export function hashPassword(password) {
  const salt = crypto.randomBytes(16);
  const hash = crypto.scryptSync(password, salt, 64);
  return `scrypt$${salt.toString('hex')}$${hash.toString('hex')}`;
}

export function verifyPassword(password, stored) {
  const [scheme, saltHex, hashHex] = String(stored).split('$');
  if (scheme !== 'scrypt' || !saltHex || !hashHex) return false;
  const expected = Buffer.from(hashHex, 'hex');
  const actual = crypto.scryptSync(password, Buffer.from(saltHex, 'hex'), expected.length);
  return crypto.timingSafeEqual(actual, expected);
}

const sha256 = (s) => crypto.createHash('sha256').update(s).digest('hex');

export function createUser(db, { email, name, role = 'member', password }) {
  if (!email || !name || !password) throw new Error('email, name and password are required');
  if (password.length < 10) throw new Error('password must be at least 10 characters');
  return db
    .prepare('INSERT INTO users (email, name, role, password_hash) VALUES (?, ?, ?, ?)')
    .run(email.trim(), name.trim(), role, hashPassword(password)).lastInsertRowid;
}

// Sets a new password and signs the user out everywhere.
export function setPassword(db, userId, password) {
  if (!password || password.length < 10) throw new Error('password must be at least 10 characters');
  const r = db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(hashPassword(password), userId);
  if (!r.changes) throw new Error('user not found');
  db.prepare('DELETE FROM sessions WHERE user_id = ?').run(userId);
}

// Only an admin or the person who added a recipe may change or delete it.
export function canEditRecipe(user, createdBy) {
  return !!user && (user.role === 'admin' || (createdBy != null && createdBy === user.id));
}

export function isThrottled(db, email) {
  const { n } = db
    .prepare("SELECT count(*) AS n FROM login_attempts WHERE email = ? AND at > datetime('now','-15 minutes')")
    .get(email);
  return n >= MAX_FAILS;
}

// Returns a session token on success, null on failure.
export function login(db, email, password) {
  email = String(email || '').trim();
  if (!email || isThrottled(db, email)) return null;
  const user = db.prepare('SELECT id, password_hash FROM users WHERE email = ?').get(email);
  if (!user || !verifyPassword(String(password || ''), user.password_hash)) {
    db.prepare('INSERT INTO login_attempts (email) VALUES (?)').run(email);
    return null;
  }
  db.prepare('DELETE FROM login_attempts WHERE email = ?').run(email);
  const token = crypto.randomBytes(32).toString('base64url');
  db.prepare(`INSERT INTO sessions (token_hash, user_id, expires_at)
              VALUES (?, ?, datetime('now', '+${SESSION_DAYS} days'))`).run(sha256(token), user.id);
  return token;
}

export function userForSession(db, token) {
  if (!token) return null;
  return (
    db
      .prepare(`SELECT u.id, u.email, u.name, u.role FROM sessions s JOIN users u ON u.id = s.user_id
                WHERE s.token_hash = ? AND s.expires_at > datetime('now')`)
      .get(sha256(token)) || null
  );
}

export function logout(db, token) {
  if (token) db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(sha256(token));
}

export const SESSION_COOKIE = 'fam_session';
export const SESSION_MAX_AGE = SESSION_DAYS * 24 * 3600;
