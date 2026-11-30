import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openDb } from '../lib/db.mjs';
import { migrate } from '../lib/migrations.mjs';
import { getRecipe, createRecipe } from '../lib/recipes.mjs';
import { parseFrontMatter, parseRecipeFile, importRecipes, parseRenameTable } from '../lib/importer.mjs';
import { parseIngredientLines, ingredientsToText } from '../lib/ingredients.mjs';

const BULGOGI = `---
title: Kremet bulgogi-bolle
description: Biff over ris med kremet saus.
servings: 4
prep_minutes: 35
tags: [middag, kylling]
source_kind: instagram
source_url:
source_note: "Instagram, ukjent konto. Originaltittel: \\"Beef Bowl\\"."
source_images:
  - processed/kremet-bulgogi-bolle/IMG_4398.JPEG
  - processed/kremet-bulgogi-bolle/IMG_4399.JPEG
image: recipes/bilder/kremet-bulgogi-bolle.jpg
status: draft
---

## Ingredienser

### Biff
- 700 g biffstrimler
- 4 fedd hvitløk, finhakket

### Til servering
- 3,5 dl ris
- salt

## Fremgangsmåte
1. Tørk: Klapp biffen tørr.
2. Stek biffen i omganger
   til den er brun.

## Notater
- Asiatisk pære er byttet til eple.
`;

const fresh = () => { const db = openDb(':memory:'); migrate(db); return db; };

test('front matter: scalars, inline lists, block lists, quotes, empty values', () => {
  const { data, body } = parseFrontMatter(BULGOGI);
  assert.equal(data.title, 'Kremet bulgogi-bolle');
  assert.equal(data.servings, '4');
  assert.deepEqual(data.tags, ['middag', 'kylling']);
  assert.equal(data.source_url, '');
  assert.equal(data.source_note, 'Instagram, ukjent konto. Originaltittel: "Beef Bowl".');
  assert.equal(data.source_images.length, 2);
  assert.match(body, /## Ingredienser/);
  assert.deepEqual(parseFrontMatter('no front matter').data, {});
});

test('recipe file maps to app fields, keeping sections, draft status and notes', () => {
  const { input, image } = parseRecipeFile(BULGOGI);
  assert.equal(image, 'kremet-bulgogi-bolle.jpg');
  assert.equal(input.status, 'draft');
  assert.equal(input.sourceKind, 'instagram');
  assert.deepEqual(input.steps, ['Tørk: Klapp biffen tørr.', 'Stek biffen i omganger til den er brun.']);
  assert.match(input.notes, /Asiatisk pære/);
  const ings = parseIngredientLines(input.ingredientsText);
  assert.deepEqual(ings.map((i) => [i.section, i.name]), [
    ['Biff', 'biffstrimler'], ['Biff', 'hvitløk, finhakket'], ['Til servering', 'ris'], ['Til servering', 'salt'],
  ]);
  assert.equal(ings[0].raw, '700 g biffstrimler');
});

test('ingredient sections round-trip through the edit text', () => {
  const text = 'Saus:\n2 dl fløte\n1 ts salt\nTopping:\n1 vårløk';
  const parsed = parseIngredientLines(text);
  assert.deepEqual(parsed.map((i) => i.section), ['Saus', 'Saus', 'Topping']);
  assert.equal(ingredientsToText(parsed), text);
  // a normal ingredient line is never a heading
  assert.equal(parseIngredientLines('2 dl fløte:')[0].section, null);
});

test('import creates recipes, updates existing ones by file, rename list or title, and keeps id and photo', () => {
  const db = fresh();
  const jpg = Buffer.from([0xff, 0xd8, 0xff]);
  let n = 0;
  const saveImage = () => `${String(++n).repeat(32).slice(0, 32)}.jpg`;
  const imgs = new Map([['kremet-bulgogi-bolle.jpg', jpg], ['ny-biff.jpg', jpg]]);

  // first import, like the live app had before import keys existed
  const old = createRecipe(db, { title: 'Kremet bulgogi-bolle', ingredientsText: '1 kg biff' }, { image: '9'.repeat(32) + '.jpg' });
  const res1 = importRecipes(db, [
    { name: 'kremet-bulgogi-bolle.md', text: BULGOGI },
    { name: 'uten-bilde.md', text: BULGOGI.replace('Kremet bulgogi-bolle', 'Uten bilde').replace(/image: .*/, 'image:') },
    { name: 'mangler.md', text: BULGOGI.replace('Kremet bulgogi-bolle', 'Mangler bilde').replace('kremet-bulgogi-bolle.jpg', 'borte.jpg') },
    { name: 'tom.md', text: '---\ntitle:\n---\n' },
  ], imgs, { saveImage });
  assert.deepEqual(res1.map((r) => r.outcome), ['updated', 'imported', 'imported', 'error']);
  assert.equal(res1[0].id, Number(old));
  assert.equal(getRecipe(db, old).image, '9'.repeat(32) + '.jpg', 'existing photo kept');
  assert.equal(getRecipe(db, old).ingredients[0].name, 'biffstrimler', 'text replaced');
  assert.match(res1[2].message, /borte\.jpg/);

  // rewritten and renamed file + rename list: same recipe is updated, plan rows keep pointing at it
  const renamed = BULGOGI.replace('Kremet bulgogi-bolle', 'Koreansk biffbolle').replace('kremet-bulgogi-bolle.jpg', 'ny-biff.jpg');
  const table = '# Omdøpte\n\n| Gammel tittel | Ny tittel | Fil | Bilde |\n|---|---|---|---|\n| Kremet bulgogi-bolle | Koreansk biffbolle | recipes/koreansk-biffbolle.md | ja |\n';
  // the old file name is gone; without the list the renamed file would be a new recipe
  const res2 = importRecipes(db, [{ name: 'omdoeping.md', text: table }, { name: 'koreansk-biffbolle.md', text: renamed }], imgs, { saveImage });
  assert.equal(res2.length, 1);
  assert.equal(res2[0].outcome, 'updated');
  assert.equal(res2[0].id, Number(old));
  assert.match(res2[0].message, /Het før «Kremet bulgogi-bolle»/);
  assert.equal(getRecipe(db, old).title, 'Koreansk biffbolle');

  // next time the file name alone finds it, even with a new title and no list
  const res3 = importRecipes(db, [{ name: 'koreansk-biffbolle.md', text: renamed.replace('Koreansk biffbolle', 'Biffbolle') }], imgs, { saveImage });
  assert.deepEqual([res3[0].outcome, res3[0].id], ['updated', Number(old)]);

  // a recipe without a photo gets the file's photo on update
  const noPhoto = res1[1].id;
  const res4 = importRecipes(db, [{ name: 'uten-bilde.md', text: BULGOGI.replace('Kremet bulgogi-bolle', 'Uten bilde') }], imgs, { saveImage });
  assert.equal(res4[0].id, noPhoto);
  assert.ok(getRecipe(db, noPhoto).image);

  // a title already owned by another file is not taken over
  const res5 = importRecipes(db, [{ name: 'annen-fil.md', text: BULGOGI.replace('Kremet bulgogi-bolle', 'Uten bilde') }], imgs, { saveImage });
  assert.equal(res5[0].outcome, 'imported');
  assert.equal(db.prepare('SELECT count(*) AS n FROM recipes').get().n, 4);
});

test('rename list parsing', () => {
  const m = parseRenameTable('| Gammel tittel | Ny tittel | Fil |\n|---|---|---|\n| A | B | recipes/b-fil.md |\n');
  assert.equal(m.get('slug:b-fil'), 'A');
  assert.equal(m.get('title:b'), 'A');
  assert.equal(parseRenameTable('| x | y |\n|---|---|\n| 1 | 2 |'), null);
  assert.equal(parseRenameTable('ingen tabell'), null);
});
