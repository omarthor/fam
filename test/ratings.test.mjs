import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openDb } from '../lib/db.mjs';
import { migrate } from '../lib/migrations.mjs';
import { createUser } from '../lib/auth.mjs';
import { createRecipe } from '../lib/recipes.mjs';
import { rate, ratingsFor, favourites, averageStars } from '../lib/ratings.mjs';
import { generate } from '../lib/planner.mjs';
import { getWeek } from '../lib/plan.mjs';

function fresh() { const db = openDb(':memory:'); migrate(db); return db; }

test('one changeable rating per person per recipe; favourites per person', () => {
  const db = fresh();
  const o = Number(createUser(db, { email: 'o@x.no', name: 'Omar', password: 'longenough1' }));
  const e = Number(createUser(db, { email: 'e@x.no', name: 'Emilia', password: 'longenough1' }));
  const taco = createRecipe(db, { title: 'Taco', tags: 'middag', ingredientsText: '1 x' });
  const laks = createRecipe(db, { title: 'Laks', tags: 'middag', ingredientsText: '1 x' });
  rate(db, o, taco, 5);
  rate(db, o, taco, 4); // changed
  rate(db, e, taco, 2);
  rate(db, o, laks, 3);
  assert.throws(() => rate(db, o, laks, 6), /1–5/);
  assert.throws(() => rate(db, o, 999, 3), /Fant ikke/);

  const m = ratingsFor(db, [taco, laks], e);
  assert.deepEqual(m.get(taco), { avg: 3, count: 2, mine: 2 });
  assert.deepEqual(m.get(laks), { avg: 3, count: 1, mine: 0 });
  rate(db, e, taco, 0); // taken back
  assert.equal(ratingsFor(db, [taco], e).get(taco).count, 1);

  const fav = favourites(db);
  assert.deepEqual(fav.people.map((p) => [p.name, p.ratings.map((r) => `${r.title}:${r.stars}`)]), [['Omar', ['Taco:4', 'Laks:3']]]);
  assert.equal(fav.family[0].title, 'Taco');
  assert.equal(averageStars(db).get(taco), 4);
});

test('the planner prefers well-rated dinners', () => {
  const db = fresh();
  const o = Number(createUser(db, { email: 'o@x.no', name: 'Omar', password: 'longenough1' }));
  const ids = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I'].map((t) => createRecipe(db, { title: t, tags: 'middag', ingredientsText: '1 x' }));
  rate(db, o, ids[8], 5);
  rate(db, o, ids[0], 1);
  generate(db, '2026-11-30', { weeks: 1, today: '2026-11-30', random: () => 0 });
  const week = getWeek(db, '2026-11-30').map((d) => d.recipe.id);
  assert.equal(week[0], ids[8], 'the 5-star dinner comes first');
  assert.ok(!week.includes(ids[0]), 'the 1-star dinner is left out when there are enough others');
});
