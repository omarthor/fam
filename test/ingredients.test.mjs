import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseIngredient, parseIngredientLines, formatIngredient, roundForUnit } from '../lib/ingredients.mjs';

const p = (s) => { const { quantity, quantityMax, unit, name } = parseIngredient(s); return { quantity, quantityMax, unit, name }; };

test('parses quantity, unit and name', () => {
  assert.deepEqual(p('400 g kjøttdeig'), { quantity: 400, quantityMax: null, unit: 'g', name: 'kjøttdeig' });
  assert.deepEqual(p('400g kjøttdeig'), { quantity: 400, quantityMax: null, unit: 'g', name: 'kjøttdeig' });
  assert.deepEqual(p('2 ss olivenolje'), { quantity: 2, quantityMax: null, unit: 'ss', name: 'olivenolje' });
  assert.deepEqual(p('1,5 dl fløte'), { quantity: 1.5, quantityMax: null, unit: 'dl', name: 'fløte' });
  assert.deepEqual(p('3 egg'), { quantity: 3, quantityMax: null, unit: null, name: 'egg' });
  assert.deepEqual(p('1 boks hakkede tomater'), { quantity: 1, quantityMax: null, unit: 'boks', name: 'hakkede tomater' });
  assert.deepEqual(p('2 stk. løk'), { quantity: 2, quantityMax: null, unit: 'stk', name: 'løk' });
  assert.deepEqual(p('1 tbsp honey'), { quantity: 1, quantityMax: null, unit: 'ss', name: 'honey' });
});

test('parses fractions and ranges', () => {
  assert.equal(p('½ ts salt').quantity, 0.5);
  assert.equal(p('1½ dl melk').quantity, 1.5);
  assert.equal(p('1 1/2 dl melk').quantity, 1.5);
  assert.equal(p('3/4 kopp sukker').quantity, 0.75);
  assert.deepEqual(p('2-3 fedd hvitløk'), { quantity: 2, quantityMax: 3, unit: 'fedd', name: 'hvitløk' });
  assert.deepEqual(p('ca. 500 g poteter'), { quantity: 500, quantityMax: null, unit: 'g', name: 'poteter' });
});

test('lines without an amount keep the whole line as name', () => {
  assert.deepEqual(p('Salt og pepper'), { quantity: null, quantityMax: null, unit: null, name: 'Salt og pepper' });
  // a word starting with a unit letter is not a unit
  assert.deepEqual(p('1 laks'), { quantity: 1, quantityMax: null, unit: null, name: 'laks' });
  assert.deepEqual(p('2 glassnudler'), { quantity: 2, quantityMax: null, unit: null, name: 'glassnudler' });
});

test('raw line is kept and bullets are ignored', () => {
  const [a, b] = parseIngredientLines('- 200 g ost\n\n  • 1 løk  \n');
  assert.equal(a.raw, '- 200 g ost');
  assert.equal(a.name, 'ost');
  assert.equal(b.name, 'løk');
});

test('rounds to kitchen-friendly amounts', () => {
  assert.equal(roundForUnit(437, 'g'), 440);
  assert.equal(roundForUnit(62, 'g'), 60);
  assert.equal(roundForUnit(1234, 'g'), 1250);
  assert.equal(roundForUnit(0.47, 'ss'), 0.5);
  assert.equal(roundForUnit(0.05, 'ts'), 0.25);
  assert.equal(roundForUnit(1.26, 'dl'), 1.3);
});

test('scales and formats with Norwegian notation', () => {
  const ing = (s) => parseIngredient(s);
  assert.deepEqual(formatIngredient(ing('400 g kjøttdeig'), 1.5), { amount: '600 g', name: 'kjøttdeig' });
  assert.deepEqual(formatIngredient(ing('1 ss smør'), 0.5), { amount: '½ ss', name: 'smør' });
  assert.deepEqual(formatIngredient(ing('3 egg'), 0.5), { amount: '1½', name: 'egg' });
  assert.deepEqual(formatIngredient(ing('1,5 dl fløte'), 1.25), { amount: '1,9 dl', name: 'fløte' });
  assert.deepEqual(formatIngredient(ing('2-3 fedd hvitløk'), 2), { amount: '4–6 fedd', name: 'hvitløk' });
  assert.deepEqual(formatIngredient(ing('2-3 fedd hvitløk'), 1.5), { amount: '3–5 fedd', name: 'hvitløk' });
  assert.deepEqual(formatIngredient(ing('Salt og pepper'), 3), { amount: '', name: 'Salt og pepper' });
});
