// Weekly dinner plan: dates, family members, who is home each day, and the dinner per day.
// Pure functions over a node:sqlite db. Dates are 'YYYY-MM-DD' strings in Norwegian local time.
import { ValidationError } from './recipes.mjs';
import { transaction } from './db.mjs';
import { createUser, setPassword } from './auth.mjs';

export const DAY_NAMES = ['Mandag', 'Tirsdag', 'Onsdag', 'Torsdag', 'Fredag', 'Lørdag', 'Søndag'];
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'mai', 'jun', 'jul', 'aug', 'sep', 'okt', 'nov', 'des'];

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export function isDate(s) {
  if (!DATE_RE.test(String(s ?? ''))) return false;
  const d = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}

function requireDate(s) {
  if (!isDate(s)) throw new ValidationError('Ugyldig dato.');
  return s;
}

export function todayOslo(now = new Date()) {
  return new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Oslo' }).format(now);
}

export function addDays(date, n) {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

// Monday of the week the date is in.
export function weekStart(date) {
  const dow = (new Date(`${date}T00:00:00Z`).getUTCDay() + 6) % 7; // 0 = Monday
  return addDays(date, -dow);
}

export function isoWeekNumber(date) {
  const thursday = addDays(weekStart(date), 3);
  const jan1 = new Date(`${thursday.slice(0, 4)}-01-01T00:00:00Z`);
  return Math.floor((new Date(`${thursday}T00:00:00Z`).getTime() - jan1.getTime()) / (7 * 864e5)) + 1;
}

// The ?uke= param: any date in the week, else the current week.
/** @param {string | null | undefined} param */
export function resolveWeek(param, now = new Date()) {
  return weekStart(isDate(param) ? param : todayOslo(now));
}

export function shortDate(date) {
  const [, m, d] = date.split('-').map(Number);
  return `${d}. ${MONTHS[m - 1]}`;
}

export function weekLabel(start) {
  return `Uke ${isoWeekNumber(start)} · ${shortDate(start)} – ${shortDate(addDays(start, 6))}`;
}

// --- Members ------------------------------------------------------------------

export function listMembers(db, { includeInactive = false } = {}) {
  return db.prepare(`SELECT m.id, m.name, m.user_id AS userId, m.home_by_default AS homeByDefault, m.active,
                       u.email, u.role FROM members m LEFT JOIN users u ON u.id = m.user_id
                     ${includeInactive ? '' : 'WHERE m.active = 1'} ORDER BY m.active DESC, m.home_by_default DESC, m.id`)
    .all().map((m) => ({ ...m, homeByDefault: !!m.homeByDefault, active: !!m.active }));
}

/** @param {{ name: string, homeByDefault?: boolean }} input */
export function addMember(db, input) {
  const { name, homeByDefault = true } = input;
  const n = String(name ?? '').trim().replace(/\s+/g, ' ');
  if (!n) throw new ValidationError('Skriv inn et navn.');
  if (n.length > 40) throw new ValidationError('Navnet er for langt.');
  const existing = db.prepare('SELECT id, active FROM members WHERE name = ?').get(n);
  if (existing) {
    if (existing.active) throw new ValidationError(`${n} finnes allerede.`);
    db.prepare('UPDATE members SET active = 1, home_by_default = ? WHERE id = ?').run(homeByDefault ? 1 : 0, existing.id);
    return existing.id;
  }
  // Link to a login with the same name, if there is one that is not linked yet.
  const user = db.prepare('SELECT id FROM users WHERE name = ? AND id NOT IN (SELECT user_id FROM members WHERE user_id IS NOT NULL)').get(n);
  return Number(db.prepare('INSERT INTO members (name, user_id, home_by_default) VALUES (?, ?, ?)')
    .run(n, user?.id ?? null, homeByDefault ? 1 : 0).lastInsertRowid);
}

/** @param {{ homeByDefault?: boolean, active?: boolean }} change */
export function updateMember(db, id, change) {
  const { homeByDefault, active } = change;
  if (homeByDefault !== undefined) db.prepare('UPDATE members SET home_by_default = ? WHERE id = ?').run(homeByDefault ? 1 : 0, id);
  if (active !== undefined) db.prepare('UPDATE members SET active = ? WHERE id = ?').run(active ? 1 : 0, id);
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function checkPassword(pw) {
  if (String(pw ?? '').length < 10) throw new ValidationError('Passordet må ha minst 10 tegn.');
  return String(pw);
}

// Gives a family member a login (admin only, checked by the caller).
/** @param {{ email: string, password: string, role?: string }} input */
export function createLoginForMember(db, memberId, input) {
  const email = String(input.email ?? '').trim();
  const role = input.role === 'admin' ? 'admin' : 'member';
  if (!EMAIL_RE.test(email)) throw new ValidationError('Skriv inn en gyldig e-postadresse.');
  const password = checkPassword(input.password);
  return transaction(db, () => {
    const m = db.prepare('SELECT name, user_id FROM members WHERE id = ?').get(memberId);
    if (!m) throw new ValidationError('Fant ikke personen.');
    if (m.user_id) throw new ValidationError(`${m.name} har allerede innlogging.`);
    if (db.prepare('SELECT 1 FROM users WHERE email = ?').get(email)) throw new ValidationError('E-postadressen er allerede i bruk.');
    const userId = Number(createUser(db, { email, name: String(m.name), role, password }));
    db.prepare('UPDATE members SET user_id = ? WHERE id = ?').run(userId, memberId);
    return userId;
  });
}

export function resetMemberPassword(db, memberId, password) {
  const pw = checkPassword(password);
  const m = db.prepare('SELECT user_id FROM members WHERE id = ?').get(memberId);
  if (!m?.user_id) throw new ValidationError('Personen har ingen innlogging.');
  setPassword(db, m.user_id, pw);
}

// Promote a member's login to admin or back. There must always be at least one admin, and
// taking away your own admin role needs confirmSelf.
/** @param {{ actorUserId?: number | null, confirmSelf?: boolean }} [opts] */
export function setMemberRole(db, memberId, role, opts = {}) {
  if (role !== 'admin' && role !== 'member') throw new ValidationError('Ukjent rolle.');
  return transaction(db, () => {
    const m = db.prepare('SELECT m.name, m.user_id AS userId, u.role FROM members m LEFT JOIN users u ON u.id = m.user_id WHERE m.id = ?').get(memberId);
    if (!m) throw new ValidationError('Fant ikke personen.');
    if (!m.userId) throw new ValidationError(`${m.name} har ingen innlogging ennå.`);
    if (m.role === role) return;
    if (role === 'member') {
      const admins = Number(db.prepare(`SELECT count(*) AS n FROM users WHERE role = 'admin'`).get().n);
      if (admins <= 1) throw new ValidationError('Det må være minst én admin. Gjør noen andre til admin først.');
      if (opts.actorUserId != null && Number(m.userId) === opts.actorUserId && !opts.confirmSelf) {
        throw new ValidationError('Bekreft at du vil fjerne din egen admin-rolle.');
      }
    }
    db.prepare('UPDATE users SET role = ? WHERE id = ?').run(role, m.userId);
  });
}

// --- Plan ---------------------------------------------------------------------

// A dinner is voted out when at least VOTE_OUT_MIN people dislike it and dislikes outnumber likes.
export const VOTE_OUT_MIN = 2;
export const isVotedOut = (likes, dislikes) => dislikes >= VOTE_OUT_MIN && dislikes > likes;

// Seven days from start, each with its dinner, votes, who is home and the number of portions.
// userId (optional) fills in myVote.
/** @param {number | null} [userId] */
export function getWeek(db, start, userId = null) {
  requireDate(start);
  const end = addDays(start, 6);
  const members = listMembers(db);
  const days = new Map(db.prepare(`SELECT p.date, p.guests, p.suggested, r.id AS recipeId, r.title, r.servings, r.image
      FROM plan_days p LEFT JOIN recipes r ON r.id = p.recipe_id WHERE p.date BETWEEN ? AND ?`)
    .all(start, end).map((r) => [r.date, r]));
  const overrides = new Map();
  for (const o of db.prepare('SELECT date, member_id AS memberId, home FROM plan_presence WHERE date BETWEEN ? AND ?').all(start, end)) {
    overrides.set(`${o.date}:${o.memberId}`, !!o.home);
  }
  // Only votes on the dinner that is planned now count.
  const votes = db.prepare(`SELECT v.date, v.user_id AS userId, v.vote, u.name FROM plan_votes v
      JOIN plan_days p ON p.date = v.date AND p.recipe_id = v.recipe_id JOIN users u ON u.id = v.user_id
      WHERE v.date BETWEEN ? AND ? ORDER BY v.at`).all(start, end);
  return Array.from({ length: 7 }, (_, i) => {
    const date = addDays(start, i);
    const row = days.get(date);
    const people = members.map((m) => ({
      memberId: m.id,
      name: m.name,
      home: overrides.get(`${date}:${m.id}`) ?? m.homeByDefault,
    }));
    const guests = row?.guests ?? 0;
    const dayVotes = votes.filter((v) => v.date === date);
    const likedBy = dayVotes.filter((v) => v.vote > 0).map((v) => String(v.name));
    const dislikedBy = dayVotes.filter((v) => v.vote < 0).map((v) => String(v.name));
    const recipe = row?.recipeId ? { id: row.recipeId, title: row.title, servings: row.servings, image: row.image } : null;
    return {
      date,
      dayName: DAY_NAMES[i],
      recipe,
      guests,
      people,
      servings: people.filter((p) => p.home).length + guests,
      likedBy,
      dislikedBy,
      myVote: Number(dayVotes.find((v) => v.userId === userId)?.vote ?? 0),
      votedOut: !!recipe && isVotedOut(likedBy.length, dislikedBy.length),
      suggested: !!recipe && !!row?.suggested,
    };
  });
}

// --- Lock -----------------------------------------------------------------------

export function getLock(db, week) {
  const r = db.prepare(`SELECT l.locked_at AS lockedAt, u.name AS lockedBy FROM week_locks l
                        LEFT JOIN users u ON u.id = l.locked_by WHERE l.week = ?`).get(weekStart(requireDate(week)));
  return r ? { lockedAt: String(r.lockedAt), lockedBy: r.lockedBy == null ? null : String(r.lockedBy) } : null;
}

export function assertOpen(db, date) {
  if (db.prepare('SELECT 1 FROM week_locks WHERE week = ?').get(weekStart(date))) {
    throw new ValidationError('Uka er låst fordi det er handlet. En admin kan låse den opp.');
  }
}

/** @param {number | null} [userId] */
export function lockWeek(db, week, userId = null) {
  db.prepare('INSERT OR IGNORE INTO week_locks (week, locked_by) VALUES (?, ?)').run(weekStart(requireDate(week)), userId);
}

export function unlockWeek(db, week) {
  db.prepare('DELETE FROM week_locks WHERE week = ?').run(weekStart(requireDate(week)));
}

// vote: 1 like, -1 dislike, 0 takes the vote back.
export function vote(db, date, userId, value) {
  requireDate(date);
  assertOpen(db, date);
  const v = Number(value);
  if (![1, -1, 0].includes(v)) throw new ValidationError('Ugyldig stemme.');
  const day = db.prepare('SELECT recipe_id AS recipeId FROM plan_days WHERE date = ?').get(date);
  if (!day?.recipeId) throw new ValidationError('Det er ingen middag å stemme på denne dagen.');
  if (v === 0) {
    db.prepare('DELETE FROM plan_votes WHERE date = ? AND user_id = ? AND recipe_id = ?').run(date, userId, day.recipeId);
    return;
  }
  db.prepare(`INSERT INTO plan_votes (date, user_id, recipe_id, vote) VALUES (?, ?, ?, ?)
              ON CONFLICT(date, user_id, recipe_id) DO UPDATE SET vote = excluded.vote, at = datetime('now')`)
    .run(date, userId, day.recipeId, v);
}

export function ensureDay(db, date) {
  db.prepare('INSERT OR IGNORE INTO plan_days (date) VALUES (?)').run(requireDate(date));
}

/** @param {number | null} recipeId @param {number | null} [userId] */
export function setDinner(db, date, recipeId, userId = null) {
  requireDate(date);
  assertOpen(db, date);
  ensureDay(db, date);
  if (recipeId != null && !db.prepare('SELECT 1 FROM recipes WHERE id = ?').get(recipeId)) {
    throw new ValidationError('Fant ikke oppskriften.');
  }
  db.prepare(`UPDATE plan_days SET recipe_id = ?, suggested = 0, updated_by = ?, updated_at = datetime('now') WHERE date = ?`)
    .run(recipeId ?? null, userId, date);
}

export function setGuests(db, date, guests) {
  const n = Number(guests);
  if (!Number.isInteger(n) || n < 0 || n > 50) throw new ValidationError('Antall gjester må være mellom 0 og 50.');
  ensureDay(db, date);
  db.prepare('UPDATE plan_days SET guests = ? WHERE date = ?').run(n, date);
}

// Flips whether a member is home that day. Rows that match the member's default are removed.
export function togglePresence(db, date, memberId) {
  requireDate(date);
  const m = db.prepare('SELECT home_by_default AS d FROM members WHERE id = ?').get(memberId);
  if (!m) throw new ValidationError('Fant ikke personen.');
  const cur = db.prepare('SELECT home FROM plan_presence WHERE date = ? AND member_id = ?').get(date, memberId);
  const next = cur ? !cur.home : !m.d;
  if (next === !!m.d) db.prepare('DELETE FROM plan_presence WHERE date = ? AND member_id = ?').run(date, memberId);
  else db.prepare('INSERT OR REPLACE INTO plan_presence (date, member_id, home) VALUES (?, ?, ?)').run(date, memberId, next ? 1 : 0);
  return next;
}
