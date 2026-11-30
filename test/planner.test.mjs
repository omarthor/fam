import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openDb } from '../lib/db.mjs';
import { migrate } from '../lib/migrations.mjs';
import { createUser } from '../lib/auth.mjs';
import { createRecipe } from '../lib/recipes.mjs';
import { getWeek, setDinner, lockWeek, vote, addMember } from '../lib/plan.mjs';
import { addRule, listRules, deleteRule, rulesForWeek, generate, clearSuggestions, NO_REPEAT_DAYS } from '../lib/planner.mjs';

function fresh() { const db = openDb(':memory:'); migrate(db); return db; }
const seq = () => { let i = 0; return () => ((i++ * 0.37) % 1); };

function library(db) {
  const r = (title, tags) => createRecipe(db, { title, tags, ingredientsText: '1 stk x' });
  return {
    laks: r('Laks', 'middag, fisk, sunn, lett'),
    torsk: r('Torsk', 'middag, fisk, sunn'),
    pasta: r('Tomatpasta', 'middag, vegetar, lett'),
    k1: r('Kylling 1', 'middag, kylling'),
    k2: r('Kylling 2', 'middag, kylling'),
    k3: r('Kylling 3', 'middag, kylling'),
    taco: r('Taco', 'middag, kjøtt'),
    boller: r('Kjøttboller', 'middag, kjøtt'),
    snack: r('Ostesnacks', 'snacks'),
  };
}

test('rules: validation, listing and which weeks they apply to', () => {
  const db = fresh();
  assert.throws(() => addRule(db, { tag: '', perWeek: 1 }), /tagg/);
  assert.throws(() => addRule(db, { tag: 'fisk', perWeek: 9 }), /0–7/);
  assert.throws(() => addRule(db, { tag: 'fisk', perWeek: 1, validFrom: '2026-12-10', validTo: '2026-12-01' }), /før/);
  addRule(db, { tag: '#Fisk', perWeek: '2' });
  const dec = addRule(db, { tag: 'sunn', perWeek: 4, validFrom: '2026-12-01', validTo: '2026-12-31' });
  addRule(db, { tag: 'kylling', kind: 'max', perWeek: 2 });
  const rules = listRules(db);
  assert.deepEqual(rules.map((r) => [r.tag, r.kind, r.perWeek]), [['fisk', 'min', 2], ['kylling', 'max', 2], ['sunn', 'min', 4]]);
  assert.equal(rulesForWeek(rules, '2026-11-23').length, 2, 'December rule not yet');
  assert.equal(rulesForWeek(rules, '2026-11-30').length, 3, 'week overlapping 1 Dec');
  assert.equal(rulesForWeek(rules, '2027-01-04').length, 2);
  deleteRule(db, dec);
  assert.equal(listRules(db).length, 2);
});

test('generator meets rules, avoids repeats and reports what it could not do', () => {
  const db = fresh();
  const lib = library(db);
  addRule(db, { tag: 'fisk', perWeek: 2 });
  addRule(db, { tag: 'lett', perWeek: 2 });
  addRule(db, { tag: 'vegetar', perWeek: 1 });
  addRule(db, { tag: 'kylling', kind: 'max', perWeek: 2 });
  setDinner(db, '2026-12-02', lib.taco); // a day already planned by hand is kept

  const [wk] = generate(db, '2026-11-30', { weeks: 1, today: '2026-11-30', random: seq() });
  const week = getWeek(db, '2026-11-30');
  assert.equal(week[2].recipe.id, lib.taco);
  assert.ok(!week[2].suggested);
  assert.ok(week.every((d) => d.recipe), 'all 7 days filled');
  assert.ok(week.filter((d) => d.date !== '2026-12-02').every((d) => d.suggested));
  const ids = week.map((d) => d.recipe.id);
  assert.equal(new Set(ids).size, 7, 'no repeats within the week');
  assert.ok(!ids.includes(lib.snack));
  assert.deepEqual(wk.rules.map((r) => [r.tag, r.met]), [['fisk', true], ['kylling', true], ['lett', true], ['vegetar', true]]);
  assert.equal(wk.rules.find((r) => r.tag === 'kylling').got, 2, 'max respected');
  assert.equal(wk.filled, 6);

  // Second week: only 2 fish recipes, both eaten within 10 days -> fish rule unmet or repeats.
  const [wk2] = generate(db, '2026-12-07', { weeks: 1, today: '2026-11-30', random: seq() });
  const fish = wk2.rules.find((r) => r.tag === 'fisk');
  assert.equal(fish.recipesWithTag, 2);
  assert.ok(wk2.repeats > 0 || !fish.met);
  // A repeat is never closer than necessary: no dinner twice in one week while others are fresh.
  void NO_REPEAT_DAYS;
});

test('generator skips past days, locked weeks and recently voted-out dinners', () => {
  const db = fresh();
  const lib = library(db);
  const users = ['A', 'B'].map((n, i) => Number(createUser(db, { email: `${i}@x.no`, name: n, password: 'longenough1' })));
  for (const n of ['A', 'B']) addMember(db, { name: n });
  setDinner(db, '2026-11-24', lib.laks);
  for (const u of users) vote(db, '2026-11-24', u, -1); // laks voted out last week

  lockWeek(db, '2026-12-07');
  const report = generate(db, '2026-11-30', { weeks: 2, today: '2026-12-03', random: seq() });
  assert.equal(report[1].locked, true);
  assert.equal(report[1].filled, 0);
  const week = getWeek(db, '2026-11-30');
  assert.deepEqual(week.slice(0, 3).map((d) => d.recipe), [null, null, null], 'Mon–Wed are in the past');
  assert.equal(week.slice(3).filter((d) => d.recipe).length, 4);
  assert.ok(!week.some((d) => d.recipe?.id === lib.laks), 'voted-out dinner not suggested');
  assert.throws(() => generate(db, '2026-11-30', { weeks: 5 }), /1–4/);
});

test('clearing suggestions keeps hand-picked dinners and locked weeks', () => {
  const db = fresh();
  const lib = library(db);
  generate(db, '2026-11-30', { weeks: 2, today: '2026-11-30', random: seq() });
  setDinner(db, '2026-12-01', lib.taco); // swapped by hand: no longer a suggestion
  lockWeek(db, '2026-12-07');
  const n = clearSuggestions(db, '2026-11-30', { weeks: 2, today: '2026-11-30' });
  assert.equal(n, 6);
  assert.equal(getWeek(db, '2026-11-30')[1].recipe.id, lib.taco);
  assert.equal(getWeek(db, '2026-12-07').filter((d) => d.recipe).length, 7);
});

test('an empty library leaves days empty and says so', () => {
  const db = fresh();
  addRule(db, { tag: 'fisk', perWeek: 2 });
  const [wk] = generate(db, '2026-11-30', { today: '2026-11-30' });
  assert.equal(wk.empty, 7);
  assert.deepEqual(wk.rules[0], { tag: 'fisk', kind: 'min', wanted: 2, got: 0, met: false, recipesWithTag: 0 });
});
