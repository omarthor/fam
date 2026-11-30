// Star ratings: one 1–5 rating per person per recipe, changeable. 0 removes it.
import { ValidationError } from './recipes.mjs';

export function rate(db, userId, recipeId, stars) {
  const n = Number(stars);
  if (!Number.isInteger(n) || n < 0 || n > 5) throw new ValidationError('Velg 1–5 stjerner.');
  if (!db.prepare('SELECT 1 FROM recipes WHERE id = ?').get(recipeId)) throw new ValidationError('Fant ikke oppskriften.');
  if (n === 0) {
    db.prepare('DELETE FROM recipe_ratings WHERE user_id = ? AND recipe_id = ?').run(userId, recipeId);
    return;
  }
  db.prepare(`INSERT INTO recipe_ratings (user_id, recipe_id, stars) VALUES (?, ?, ?)
              ON CONFLICT(user_id, recipe_id) DO UPDATE SET stars = excluded.stars, at = datetime('now')`).run(userId, recipeId, n);
}

// recipeId -> { avg, count, mine }
/** @param {number | null} [userId] */
export function ratingsFor(db, recipeIds, userId = null) {
  const out = new Map();
  if (!recipeIds.length) return out;
  const qs = recipeIds.map(() => '?').join(',');
  for (const r of db.prepare(`SELECT recipe_id AS id, avg(stars) AS avg, count(*) AS n FROM recipe_ratings
                              WHERE recipe_id IN (${qs}) GROUP BY recipe_id`).all(...recipeIds)) {
    out.set(Number(r.id), { avg: Number(r.avg), count: Number(r.n), mine: 0 });
  }
  if (userId != null) {
    for (const r of db.prepare(`SELECT recipe_id AS id, stars FROM recipe_ratings WHERE user_id = ? AND recipe_id IN (${qs})`)
      .all(userId, ...recipeIds)) {
      const e = out.get(Number(r.id)) ?? { avg: 0, count: 0, mine: 0 };
      e.mine = Number(r.stars);
      out.set(Number(r.id), e);
    }
  }
  return out;
}

// Average stars per recipe, for the planner.
export function averageStars(db) {
  return new Map(db.prepare('SELECT recipe_id AS id, avg(stars) AS avg FROM recipe_ratings GROUP BY recipe_id').all()
    .map((r) => [Number(r.id), Number(r.avg)]));
}

// Per person, their rated recipes best first; plus the family's overall top list.
export function favourites(db) {
  const rows = db.prepare(`SELECT u.id AS userId, u.name AS userName, r.id AS recipeId, r.title, rr.stars
      FROM recipe_ratings rr JOIN users u ON u.id = rr.user_id JOIN recipes r ON r.id = rr.recipe_id
      ORDER BY u.name, rr.stars DESC, r.title`).all();
  const people = new Map();
  for (const r of rows) {
    if (!people.has(r.userId)) people.set(r.userId, { userId: Number(r.userId), name: String(r.userName), ratings: [] });
    people.get(r.userId).ratings.push({ recipeId: Number(r.recipeId), title: String(r.title), stars: Number(r.stars) });
  }
  const family = db.prepare(`SELECT r.id AS recipeId, r.title, avg(rr.stars) AS avg, count(*) AS n
      FROM recipe_ratings rr JOIN recipes r ON r.id = rr.recipe_id GROUP BY r.id ORDER BY avg DESC, n DESC, r.title LIMIT 15`).all()
    .map((r) => ({ recipeId: Number(r.recipeId), title: String(r.title), avg: Number(r.avg), count: Number(r.n) }));
  return { people: [...people.values()], family };
}
