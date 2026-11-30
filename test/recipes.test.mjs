import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { openDb } from '../lib/db.mjs';
import { migrate } from '../lib/migrations.mjs';
import { createUser } from '../lib/auth.mjs';
import {
  createRecipe, updateRecipe, deleteRecipe, getRecipe, listRecipes, listTags, countRecipes,
  parseSteps, ValidationError,
} from '../lib/recipes.mjs';
import { saveImage, sniffImageType, imagePath, deleteImage } from '../lib/images.mjs';

function fresh() { const db = openDb(':memory:'); migrate(db); return db; }

const taco = {
  title: 'Fredagstaco',
  description: 'Klassiker',
  servings: '4',
  prepMinutes: '30',
  ingredientsText: '400 g kjøttdeig\n1 pk tacokrydder\nSalt',
  steps: '1. Stek kjøttet\n2) Tilsett krydder og vann',
  tags: 'Middag, barnevennlig, middag',
  sourceUrl: 'https://www.instagram.com/p/abc/',
  sourceKind: 'instagram',
};

test('create and read back a recipe', () => {
  const db = fresh();
  const uid = Number(createUser(db, { email: 'o@example.com', name: 'Omar', password: 'longenough1' }));
  const id = createRecipe(db, taco, { userId: uid, image: 'a'.repeat(32) + '.jpg' });
  const r = getRecipe(db, id);
  assert.equal(r.title, 'Fredagstaco');
  assert.equal(r.servings, 4);
  assert.equal(r.prepMinutes, 30);
  assert.deepEqual(r.steps, ['Stek kjøttet', 'Tilsett krydder og vann']);
  assert.deepEqual(r.tags, ['barnevennlig', 'middag']);
  assert.equal(r.ingredients.length, 3);
  assert.deepEqual(r.ingredients[0], { raw: '400 g kjøttdeig', quantity: 400, quantityMax: null, unit: 'g', name: 'kjøttdeig', section: null });
  assert.equal(r.ingredients[2].quantity, null);
  assert.equal(r.sourceKind, 'instagram');
  assert.equal(r.status, 'ready');
  assert.equal(r.createdBy, uid);
  assert.equal(getRecipe(db, 999), null);
});

test('validation rejects bad input', () => {
  const db = fresh();
  assert.throws(() => createRecipe(db, { title: '  ' }), ValidationError);
  assert.throws(() => createRecipe(db, { title: 'x', servings: '0' }), ValidationError);
  assert.throws(() => createRecipe(db, { title: 'x', servings: '2.5' }), ValidationError);
  assert.throws(() => createRecipe(db, { title: 'x', sourceUrl: 'javascript:alert(1)' }), ValidationError);
  assert.throws(() => createRecipe(db, { title: 'x', sourceKind: 'tiktok' }), ValidationError);
  assert.equal(countRecipes(db), 0);
  // defaults
  const r = getRecipe(db, createRecipe(db, { title: 'Bare tittel' }));
  assert.equal(r.servings, 4);
  assert.equal(r.prepMinutes, null);
  assert.deepEqual(r.ingredients, []);
});

test('drafts from a future photo import are supported', () => {
  const db = fresh();
  const id = createRecipe(db, { title: 'Fra bilde', sourceKind: 'photo', status: 'draft' });
  assert.equal(getRecipe(db, id).status, 'draft');
  assert.equal(listRecipes(db)[0].status, 'draft');
});

test('update replaces ingredients and tags and reports the old image', () => {
  const db = fresh();
  const id = createRecipe(db, taco, { image: 'a'.repeat(32) + '.jpg' });
  // keep image
  assert.equal(updateRecipe(db, id, { ...taco, ingredientsText: '500 g kyllingkjøtt', tags: 'kylling' }), null);
  let r = getRecipe(db, id);
  assert.deepEqual(r.ingredients.map((i) => i.name), ['kyllingkjøtt']);
  assert.deepEqual(r.tags, ['kylling']);
  assert.equal(r.image, 'a'.repeat(32) + '.jpg');
  // replace image
  assert.equal(updateRecipe(db, id, taco, { image: 'b'.repeat(32) + '.png' }), 'a'.repeat(32) + '.jpg');
  // remove image
  assert.equal(updateRecipe(db, id, taco, { image: null }), 'b'.repeat(32) + '.png');
  assert.equal(getRecipe(db, id).image, null);
  assert.throws(() => updateRecipe(db, 999, taco), ValidationError);
});

test('delete cascades and returns image names', () => {
  const db = fresh();
  const id = createRecipe(db, taco, { image: 'c'.repeat(32) + '.webp' });
  assert.deepEqual(deleteRecipe(db, id), ['c'.repeat(32) + '.webp']);
  assert.equal(getRecipe(db, id), null);
  assert.equal(db.prepare('SELECT count(*) AS n FROM recipe_ingredients').get().n, 0);
  assert.equal(db.prepare('SELECT count(*) AS n FROM recipe_tags').get().n, 0);
  assert.deepEqual(deleteRecipe(db, id), []);
});

test('search matches title, ingredients and tags, with æøå, and filters by tag', () => {
  const db = fresh();
  createRecipe(db, taco);
  createRecipe(db, { title: 'Ørret i ovn', ingredientsText: '600 g ørretfilet\n1 sitron', tags: 'middag, fisk, sunn' });
  createRecipe(db, { title: 'Havrebar', ingredientsText: '3 dl havregryn\n2 ss honning', tags: 'snacks, sunn' });
  const titles = (o) => listRecipes(db, o).map((r) => r.title).sort();
  assert.deepEqual(titles({ q: 'ØRRET' }), ['Ørret i ovn']);
  assert.deepEqual(titles({ q: 'havregryn' }), ['Havrebar']);
  assert.deepEqual(titles({ q: 'kjøtt taco' }), ['Fredagstaco']);
  assert.deepEqual(titles({ q: '100%' }), []);
  assert.deepEqual(titles({ tags: ['sunn'] }), ['Havrebar', 'Ørret i ovn']);
  assert.deepEqual(titles({ tags: ['sunn', 'middag'] }), ['Ørret i ovn']);
  assert.deepEqual(titles({ q: 'sitron', tags: ['snacks'] }), []);
  assert.equal(listRecipes(db).length, 3);
  const tags = listTags(db);
  assert.deepEqual(tags[0], { name: 'middag', count: 2 });
  assert.ok(tags.some((t) => t.name === 'dessert' && t.count === 0));
});

test('parseSteps strips numbering and blank lines', () => {
  assert.deepEqual(parseSteps('1. A\n\n2) B\n- C\n10. D'), ['A', 'B', 'C', 'D']);
});

test('images: type sniffing, save, safe paths, delete', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fam-img-'));
  const jpg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]);
  const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0]);
  const webp = Buffer.from('RIFF\0\0\0\0WEBPVP8 ', 'ascii');
  assert.equal(sniffImageType(jpg), 'jpg');
  assert.equal(sniffImageType(png), 'png');
  assert.equal(sniffImageType(webp), 'webp');
  assert.equal(sniffImageType(Buffer.from('<svg onload=alert(1)>')), null);
  assert.throws(() => saveImage(Buffer.from('<html>'), dir));
  assert.throws(() => saveImage(Buffer.alloc(0), dir));
  const name = saveImage(jpg, dir);
  assert.match(name, /^[a-f0-9]{32}\.jpg$/);
  assert.ok(fs.existsSync(path.join(dir, name)));
  assert.equal(imagePath('../../etc/passwd', dir), null);
  assert.equal(imagePath('x.jpg', dir), null);
  deleteImage(name, dir);
  assert.ok(!fs.existsSync(path.join(dir, name)));
  fs.rmSync(dir, { recursive: true, force: true });
});
