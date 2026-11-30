import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openDb } from '../lib/db.mjs';
import { migrate } from '../lib/migrations.mjs';
import { createUser } from '../lib/auth.mjs';
import { createRecipe } from '../lib/recipes.mjs';
import { rate } from '../lib/ratings.mjs';
import { reviewList, excludedIds, decide, setLowRatingMode } from '../lib/review.mjs';
import { generate } from '../lib/planner.mjs';

function setup() {
  const db = openDb(':memory:');
  migrate(db);
  const users = ['a', 'b', 'c'].map((n) => Number(createUser(db, { email: `${n}@example.com`, name: n, password: 'longenough1' })));
  const mk = (title) => Number(createRecipe(db, { title, servings: 4, ingredients: '1 løk', tags: ['middag'] }));
  return { db, users, mk };
}

test('low family average with 2+ ratings goes to review and out of the planner', () => {
  const { db, users: [a, b], mk } = setup();
  const bad = mk('Tørr fisk');
  const one = mk('Bare én stemme');
  const ok = mk('Grei middag');
  rate(db, a, bad, 2); rate(db, b, bad, 1);
  rate(db, a, one, 1);                         // only one rating: not enough
  rate(db, a, ok, 3); rate(db, b, ok, 3);      // 3 is ok by default
  assert.deepEqual(reviewList(db).pending.map((r) => r.title), ['Tørr fisk']);
  assert.ok(excludedIds(db).has(bad));

  // "3 or lower" setting catches the 3-star one too.
  setLowRatingMode(db, 'le3');
  assert.deepEqual(reviewList(db).pending.map((r) => r.title).sort(), ['Grei middag', 'Tørr fisk']);
  setLowRatingMode(db, 'lt3');

  // The planner never picks it.
  for (let i = 0; i < 3; i++) {
    generate(db, '2026-12-07', { weeks: 2, today: '2026-12-07', random: () => 0.5 });
    const used = db.prepare('SELECT DISTINCT recipe_id AS id FROM plan_days WHERE recipe_id IS NOT NULL').all().map((r) => Number(r.id));
    assert.ok(!used.includes(bad));
  }

  // Keep it anyway: back in the pool. Hide it: out, and listed as hidden. Undo: pending again.
  decide(db, bad, 'keep', a);
  assert.ok(!excludedIds(db).has(bad));
  assert.equal(reviewList(db).kept.length, 1);
  decide(db, ok, 'hidden', a);
  assert.ok(excludedIds(db).has(ok));
  assert.deepEqual(reviewList(db).hidden.map((r) => r.title), ['Grei middag']);
  decide(db, bad, null);
  assert.deepEqual(reviewList(db).pending.map((r) => r.title), ['Tørr fisk']);
});
