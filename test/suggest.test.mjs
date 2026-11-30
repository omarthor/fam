import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openDb } from '../lib/db.mjs';
import { migrate } from '../lib/migrations.mjs';
import { createRecipe, getRecipe, listRecipes } from '../lib/recipes.mjs';
import { detectProteins, tagSuggestions, addTags, similarRecipes } from '../lib/suggest.mjs';

function fresh() { const db = openDb(':memory:'); migrate(db); return db; }

test('detectProteins reads ingredient names', () => {
  assert.deepEqual(detectProteins(['laksefilet', 'sitron']), ['fisk']);
  assert.deepEqual(detectProteins(['kyllinglår', 'kyllingbuljong']), ['kylling']);
  assert.deepEqual(detectProteins(['pasta', 'kyllingbuljong', 'fiskesaus']), ['vegetar']);
  assert.deepEqual(detectProteins(['kjøttdeig', 'bacon']).sort(), ['kjøtt', 'svin']);
  assert.deepEqual(detectProteins(['lammecarre']), ['lam']);
  assert.deepEqual(detectProteins(['Scampi']), ['fisk']);
});

test('tag suggestions skip recipes already tagged with a protein and non-dinners', () => {
  const db = fresh();
  const laks = createRecipe(db, { title: 'Ovnslaks', tags: 'middag, sunn', ingredientsText: '600 g laks' });
  createRecipe(db, { title: 'Kyllinggryte', tags: 'middag, kylling', ingredientsText: '500 g kylling' });
  createRecipe(db, { title: 'Chiliolje', tags: 'saus', ingredientsText: '1 dl olje' });
  const pasta = createRecipe(db, { title: 'Tomatpasta', ingredientsText: '400 g pasta\n1 boks tomater' });
  const s = tagSuggestions(db);
  assert.deepEqual(s.map((x) => [x.title, x.suggested]), [['Ovnslaks', ['fisk']], ['Tomatpasta', ['vegetar']]]);

  addTags(db, laks, ['fisk', 'ugyldig']);
  addTags(db, laks, ['fisk']); // idempotent
  assert.deepEqual(getRecipe(db, laks).tags, ['fisk', 'middag', 'sunn']);
  assert.equal(listRecipes(db, { q: 'fisk' })[0].id, laks, 'search finds the new tag');
  addTags(db, pasta, ['vegetar']);
  assert.equal(tagSuggestions(db).length, 0);
});

test('similar recipes rank same protein, shared tags and time', () => {
  const db = fresh();
  const a = createRecipe(db, { title: 'Honningkylling', prepMinutes: '25', tags: 'middag, kylling, rask, barnevennlig', ingredientsText: '600 g kylling' });
  const b = createRecipe(db, { title: 'Kyllingkarri', prepMinutes: '30', tags: 'middag, kylling, rask', ingredientsText: '600 g kylling' });
  const c = createRecipe(db, { title: 'Kjøttboller', prepMinutes: '45', tags: 'middag, barnevennlig', ingredientsText: '500 g kjøttdeig' });
  const d = createRecipe(db, { title: 'Butter chicken', prepMinutes: '90', tags: 'middag', ingredientsText: '800 g kyllingfilet' });
  createRecipe(db, { title: 'Ostesnacks', tags: 'snacks', ingredientsText: '100 g ost' });
  createRecipe(db, { title: 'Utkast-kylling', status: 'draft', tags: 'middag, kylling', ingredientsText: '1 kylling' });
  const s = similarRecipes(db, a);
  assert.deepEqual(s.map((r) => r.title), ['Kyllingkarri', 'Butter chicken', 'Kjøttboller']);
  assert.deepEqual(s[0].reasons, ['kylling', 'rask']);
  assert.deepEqual(similarRecipes(db, a, { exclude: [b] }).map((r) => r.id), [d, c]);
  assert.deepEqual(similarRecipes(db, 999), []);
});
