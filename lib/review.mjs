// Dinners the family doesn't like: when the family average is low (and at least MIN_RATINGS
// people have rated it), the recipe is left out of the planner and the dinner choices and listed
// for review. An admin keeps it anyway, hides it (restorable) or deletes it.
import { ValidationError } from './recipes.mjs';

export const MIN_RATINGS = 2;
// 'lt3': average under 3 is low (3 = ok). 'le3': 3 and under is low.
export const LOW_RATING_OPTIONS = { lt3: 'Snitt under 3 stjerner', le3: 'Snitt 3 stjerner eller lavere' };

export function getSetting(db, key, fallback) {
  const r = db.prepare('SELECT value FROM app_settings WHERE key = ?').get(key);
  return r ? String(r.value) : fallback;
}

export function setSetting(db, key, value) {
  db.prepare(`INSERT INTO app_settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value`).run(key, String(value));
}

export function lowRatingMode(db) {
  const m = getSetting(db, 'low_rating', 'lt3');
  return m === 'le3' ? 'le3' : 'lt3';
}

export function setLowRatingMode(db, mode) {
  if (!(mode in LOW_RATING_OPTIONS)) throw new ValidationError('Ukjent valg.');
  setSetting(db, 'low_rating', mode);
}

const isLow = (avg, mode) => (mode === 'le3' ? avg <= 3 : avg < 3);

// { pending: low-rated, not decided; kept: low-rated but kept; hidden: hidden ones }
export function reviewList(db) {
  const mode = lowRatingMode(db);
  const decisions = new Map(db.prepare('SELECT recipe_id AS id, decision FROM recipe_review').all().map((r) => [Number(r.id), String(r.decision)]));
  const rows = db.prepare(`SELECT r.id, r.title, r.image, avg(x.stars) AS avg, count(x.stars) AS n
                           FROM recipes r LEFT JOIN recipe_ratings x ON x.recipe_id = r.id
                           GROUP BY r.id ORDER BY avg(x.stars), r.title`).all()
    .map((r) => ({ id: Number(r.id), title: String(r.title), image: r.image == null ? null : String(r.image), avg: r.avg == null ? 0 : Number(r.avg), count: Number(r.n) }));
  const low = (r) => r.count >= MIN_RATINGS && isLow(r.avg, mode);
  return {
    pending: rows.filter((r) => low(r) && !decisions.has(r.id)),
    kept: rows.filter((r) => low(r) && decisions.get(r.id) === 'keep'),
    hidden: rows.filter((r) => decisions.get(r.id) === 'hidden'),
  };
}

// Recipes the planner and the dinner choices leave out.
export function excludedIds(db) {
  const { pending, hidden } = reviewList(db);
  return new Set([...pending, ...hidden].map((r) => r.id));
}

export function hiddenIds(db) {
  return new Set(db.prepare(`SELECT recipe_id AS id FROM recipe_review WHERE decision = 'hidden'`).all().map((r) => Number(r.id)));
}

// decision null puts it back to undecided.
/** @param {'keep' | 'hidden' | null} decision @param {number | null} [userId] */
export function decide(db, recipeId, decision, userId = null) {
  if (decision === null) { db.prepare('DELETE FROM recipe_review WHERE recipe_id = ?').run(recipeId); return; }
  if (decision !== 'keep' && decision !== 'hidden') throw new ValidationError('Ukjent valg.');
  if (!db.prepare('SELECT 1 FROM recipes WHERE id = ?').get(recipeId)) throw new ValidationError('Fant ikke oppskriften.');
  db.prepare(`INSERT INTO recipe_review (recipe_id, decision, by_user) VALUES (?, ?, ?)
              ON CONFLICT(recipe_id) DO UPDATE SET decision = excluded.decision, by_user = excluded.by_user, at = datetime('now')`)
    .run(recipeId, decision, userId);
}
