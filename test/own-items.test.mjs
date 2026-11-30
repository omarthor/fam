import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openDb } from '../lib/db.mjs';
import { migrate } from '../lib/migrations.mjs';
import { createUser } from '../lib/auth.mjs';
import { lockWeek } from '../lib/plan.mjs';
import { addItem, listOwnItems, targetWeek, mergeAmounts, toggleItem } from '../lib/shopping.mjs';

const today = '2026-12-02'; // a Wednesday in the week of 2026-11-30
const thisWeek = '2026-11-30';
const nextWeek = '2026-12-07';

function setup() {
  const db = openDb(':memory:');
  migrate(db);
  const emilia = Number(createUser(db, { email: 'e@example.com', name: 'Emilia', password: 'longenough1' }));
  const omar = Number(createUser(db, { email: 'o@example.com', name: 'Omar', password: 'longenough1' }));
  return { db, emilia, omar };
}

test('Kiwi with no amount, then "3 Kiwi", is one row of 4 added by both', () => {
  const { db, emilia, omar } = setup();
  const id = addItem(db, { name: 'Kiwi', userId: emilia, today });
  assert.equal(addItem(db, { name: '3 Kiwi', userId: omar, today }), id);
  const list = listOwnItems(db, thisWeek, today);
  assert.equal(list.length, 1);
  assert.equal(list[0].name, 'Kiwi');
  assert.equal(list[0].amount, '4');
  assert.equal(list[0].addedBy, 'Emilia, Omar');
  // Another one with no amount makes 5; the same person is not listed twice.
  addItem(db, { name: 'kiwi', userId: emilia, today });
  assert.equal(listOwnItems(db, thisWeek, today)[0].amount, '5');
  assert.equal(listOwnItems(db, thisWeek, today)[0].addedBy, 'Emilia, Omar');
  // The amount field works the same as a number in front of the name.
  addItem(db, { name: 'Kiwi', amount: '2', userId: omar, today });
  assert.equal(listOwnItems(db, thisWeek, today)[0].amount, '7');
});

test('amounts add up per unit', () => {
  assert.equal(mergeAmounts('', ''), '2');
  assert.equal(mergeAmounts('500 g', '1 kg'), '1,5 kg');
  assert.equal(mergeAmounts('1 l', '5 dl'), '1,5 l');
  assert.equal(mergeAmounts('1 klase', ''), '1 klase + 1');
  assert.equal(mergeAmounts('2 pk', '1 pk'), '3 pk');
  assert.equal(mergeAmounts('litt', '2'), '2 + litt', 'text that is not an amount is kept');
});

test('an item belongs to one week: this week, or the next open week once this week is locked', () => {
  const { db, emilia } = setup();
  addItem(db, { name: 'Kiwi', userId: emilia, today });
  assert.deepEqual(listOwnItems(db, thisWeek, today).map((i) => i.name), ['Kiwi']);
  assert.deepEqual(listOwnItems(db, nextWeek, today).map((i) => i.name), [], 'not on next week too');

  lockWeek(db, thisWeek, emilia);
  assert.equal(targetWeek(db, null, today), nextWeek);
  addItem(db, { name: 'Melk', userId: emilia, today });
  assert.deepEqual(listOwnItems(db, nextWeek, today).map((i) => i.name), ['Melk']);
  assert.ok(!listOwnItems(db, thisWeek, today).some((i) => i.name === 'Melk'));
  // Adding from a past week's page lands on the first open week too.
  assert.equal(targetWeek(db, '2026-11-23', today), nextWeek);
});

test('unbought items from earlier weeks carry over to this week, bought ones do not', () => {
  const { db, emilia } = setup();
  const old = addItem(db, { name: 'Sjampo', userId: emilia, today: '2026-11-25' });
  const bought = addItem(db, { name: 'Ost', userId: emilia, today: '2026-11-25' });
  toggleItem(db, bought, emilia);
  db.prepare("UPDATE shopping_items SET checked_at = datetime('now','-2 days') WHERE id = ?").run(bought);
  assert.deepEqual(listOwnItems(db, thisWeek, today).map((i) => i.name), ['Sjampo']);
  assert.deepEqual(listOwnItems(db, nextWeek, today).map((i) => i.name), []);
  // Adding it again this week merges into the old row and moves it here.
  assert.equal(addItem(db, { name: 'sjampo', userId: emilia, today }), old);
  assert.equal(listOwnItems(db, thisWeek, today)[0].week, thisWeek);
});
