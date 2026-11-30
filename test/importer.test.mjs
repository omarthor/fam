import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openDb } from '../lib/db.mjs';
import { migrate } from '../lib/migrations.mjs';
import { getRecipe, createRecipe } from '../lib/recipes.mjs';
import { parseFrontMatter, parseRecipeFile, importRecipes } from '../lib/importer.mjs';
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

test('import creates recipes with images, skips duplicates by title, reports missing images', () => {
  const db = fresh();
  createRecipe(db, { title: 'Fredagstaco' });
  const taco = BULGOGI.replace('Kremet bulgogi-bolle', 'FREDAGSTACO');
  const noImg = BULGOGI.replace('Kremet bulgogi-bolle', 'Uten bilde').replace(/image: .*/, 'image:');
  const missing = BULGOGI.replace('Kremet bulgogi-bolle', 'Mangler bilde').replace('kremet-bulgogi-bolle.jpg', 'borte.jpg');
  const saved = [];
  const res = importRecipes(db,
    [{ name: 'a.md', text: BULGOGI }, { name: 'b.md', text: taco }, { name: 'c.md', text: noImg },
      { name: 'd.md', text: missing }, { name: 'e.md', text: BULGOGI }, { name: 'f.md', text: '---\ntitle:\n---\n' }],
    new Map([['kremet-bulgogi-bolle.jpg', Buffer.from([0xff, 0xd8, 0xff])]]),
    { userId: null, saveImage: (b) => { saved.push(b); return 'f'.repeat(32) + '.jpg'; } });
  assert.deepEqual(res.map((r) => r.outcome), ['imported', 'skipped', 'imported', 'imported', 'skipped', 'error']);
  assert.equal(res[0].image, true);
  assert.equal(res[2].image, false);
  assert.match(res[3].message, /borte\.jpg/);
  assert.equal(saved.length, 1);
  const r = getRecipe(db, res[0].id);
  assert.equal(r.status, 'draft');
  assert.equal(r.image, 'f'.repeat(32) + '.jpg');
  assert.equal(r.sourceNote, 'Instagram, ukjent konto. Originaltittel: "Beef Bowl".');
  assert.equal(r.ingredients[2].section, 'Til servering');
});
