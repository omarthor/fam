import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openDb } from '../lib/db.mjs';
import { migrate } from '../lib/migrations.mjs';
import { guessZone, zoneFor, zoneOverrides, setZone, ZONE_KEYS } from '../lib/zones.mjs';

test('guessZone: longest keyword, compound head on a tie, short words at a word start', () => {
  const cases = {
    'Melk': 'meieri', 'Kokosmelk': 'torr', 'Hakkede tomater': 'torr', 'Cherrytomater': 'frukt', 'Tomat': 'frukt',
    'Kyllingbuljong': 'torr', 'Kyllingfilet': 'kjott', 'Laks': 'kjott', 'Ris': 'torr', 'Is': 'frys', 'Pris': 'annet',
    'Løk, finhakket': 'frukt', 'Rødløk': 'frukt', 'Hvitløk': 'frukt', 'Smør': 'meieri', 'Egg': 'meieri',
    'Revet ost': 'meieri', 'Brød': 'brod', 'Tortilla': 'brod', 'Sjampo': 'hygiene', 'Oppvaskmiddel': 'husholdning',
    'Toalettpapir': 'hygiene', 'Tørkerull': 'husholdning', 'Chips': 'snacks', 'Spekeskinke': 'palegg',
    'Frosne erter': 'frys', 'Mystisk vare': 'annet', 'Soyasaus': 'torr', 'Fløte': 'meieri', 'Ingefær': 'frukt',
  };
  for (const [name, zone] of Object.entries(cases)) assert.equal(guessZone(name), zone, name);
  assert.equal(guessZone('Dove', 'hygiene'), 'hygiene');
  assert.equal(guessZone('Klorin', 'vask'), 'husholdning');
});

test('a moved item is remembered for everyone by name', () => {
  const db = openDb(':memory:');
  migrate(db);
  assert.equal(zoneFor('Mystisk vare', zoneOverrides(db)), 'annet');
  setZone(db, 'Mystisk vare (stor)', 'frys');
  setZone(db, 'mystisk vare', 'drikke'); // same item, later choice wins
  assert.equal(zoneFor('Mystisk vare', zoneOverrides(db)), 'drikke');
  assert.throws(() => setZone(db, 'x', 'nope'));
  assert.equal(ZONE_KEYS[0], 'frukt');
  assert.equal(ZONE_KEYS.at(-1), 'annet');
});
