import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openDb } from '../lib/db.mjs';
import { migrate, migrations } from '../lib/migrations.mjs';
import { createUser } from '../lib/auth.mjs';
import { createRecipe } from '../lib/recipes.mjs';
import {
  weekStart, addDays, isoWeekNumber, resolveWeek, isDate, todayOslo, weekLabel,
  listMembers, addMember, updateMember, getWeek, setDinner, setGuests, togglePresence,
} from '../lib/plan.mjs';
import {
  planItems, setPlanMark, itemKey, cleanName, listOwnItems, addItem, toggleItem, deleteItem,
  listStaples, addStaple, toggleStapleFlag, addStapleToList, deleteStaple,
} from '../lib/shopping.mjs';

function fresh() {
  const db = openDb(':memory:');
  migrate(db);
  return db;
}

test('date helpers', () => {
  assert.equal(weekStart('2026-11-30'), '2026-11-30'); // Monday
  assert.equal(weekStart('2026-12-06'), '2026-11-30'); // Sunday
  assert.equal(weekStart('2026-12-07'), '2026-12-07');
  assert.equal(addDays('2026-12-30', 3), '2027-01-02');
  assert.equal(isoWeekNumber('2026-11-30'), 49);
  assert.equal(isoWeekNumber('2027-01-01'), 53); // 2026 has 53 ISO weeks
  assert.equal(isoWeekNumber('2027-01-04'), 1);
  assert.ok(isDate('2026-02-28'));
  assert.ok(!isDate('2026-02-30'));
  assert.ok(!isDate('x'));
  assert.equal(resolveWeek('2026-12-03'), '2026-11-30');
  assert.equal(resolveWeek('nonsense', new Date('2026-12-02T12:00:00Z')), '2026-11-30');
  // 23:30 UTC on Sunday is already Monday in Oslo.
  assert.equal(todayOslo(new Date('2026-12-06T23:30:00Z')), '2026-12-07');
  assert.equal(weekLabel('2026-11-30'), 'Uke 49 · 30. nov – 6. des');
});

test('members are seeded from logins that exist when the migration runs', () => {
  const db = openDb(':memory:');
  // Simulate the live DB: migrations 1-3 applied and logins created before migration 4.
  db.exec('CREATE TABLE schema_migrations (id INTEGER PRIMARY KEY, name TEXT NOT NULL, applied_at TEXT)');
  for (const m of migrations.filter((x) => x.id < 4)) {
    db.exec(m.sql);
    db.prepare('INSERT INTO schema_migrations (id, name) VALUES (?, ?)').run(m.id, m.name);
  }
  createUser(db, { email: 'o@example.com', name: 'Omar', role: 'admin', password: 'longenough1' });
  createUser(db, { email: 'r@example.com', name: 'Rakel', password: 'longenough1' });
  migrate(db);
  assert.deepEqual(listMembers(db).map((m) => [m.name, m.userId, m.homeByDefault]), [['Omar', 1, true], ['Rakel', 2, true]]);

  // A member added later links to a login with the same name.
  createUser(db, { email: 'g@example.com', name: 'Gabriel', password: 'longenough1' });
  addMember(db, { name: 'Gabriel', homeByDefault: false });
  assert.equal(listMembers(db).find((m) => m.name === 'Gabriel').userId, 3);
});

test('headcount follows defaults, toggles and guests', () => {
  const db = fresh();
  const omar = addMember(db, { name: 'Omar' });
  addMember(db, { name: 'Rakel' });
  addMember(db, { name: 'Emilia' });
  const gabriel = addMember(db, { name: 'Gabriel', homeByDefault: false });
  assert.throws(() => addMember(db, { name: 'omar' }), /finnes allerede/);

  let week = getWeek(db, '2026-11-30');
  assert.equal(week.length, 7);
  assert.equal(week[0].dayName, 'Mandag');
  assert.equal(week[0].servings, 3);

  assert.equal(togglePresence(db, '2026-12-04', gabriel), true);
  setGuests(db, '2026-12-04', 2);
  assert.equal(togglePresence(db, '2026-12-05', omar), false);
  week = getWeek(db, '2026-11-30');
  assert.equal(week[4].servings, 6);
  assert.equal(week[5].servings, 2);

  // Toggling back to the default removes the override row.
  togglePresence(db, '2026-12-05', omar);
  assert.equal(db.prepare('SELECT count(*) AS n FROM plan_presence').get().n, 1);

  // Making Gabriel live at home changes every day without an override.
  updateMember(db, gabriel, { homeByDefault: true });
  assert.equal(getWeek(db, '2026-11-30')[0].servings, 4);
  updateMember(db, gabriel, { active: false });
  assert.equal(getWeek(db, '2026-11-30')[0].servings, 3);
  assert.equal(listMembers(db, { includeInactive: true }).length, 4);
  assert.throws(() => setGuests(db, '2026-12-04', -1));
});

test('shopping list merges and scales the week\'s dinners', () => {
  const db = fresh();
  addMember(db, { name: 'A' });
  addMember(db, { name: 'B' });
  const taco = createRecipe(db, { title: 'Taco', servings: '4', ingredientsText: '400 g kjøttdeig\n1 pk tacokrydder\n1 løk, finhakket\nSalt' });
  const lasagne = createRecipe(db, { title: 'Lasagne', servings: '2', ingredientsText: '0,5 kg kjøttdeig\n2 dl fløte\n2 stk løk (gul)' });
  setDinner(db, '2026-11-30', taco);
  setDinner(db, '2026-12-01', lasagne);
  setGuests(db, '2026-12-01', 2); // 4 people, lasagne doubles

  const items = planItems(db, '2026-11-30');
  const by = Object.fromEntries(items.map((i) => [i.name, i]));
  // taco: 400 g * 2/4 = 200 g; lasagne: 500 g * 4/2 = 1000 g
  assert.equal(by['Kjøttdeig'].amount, '1,2 kg');
  assert.deepEqual(by['Kjøttdeig'].recipes, ['Taco', 'Lasagne']);
  assert.equal(by['Fløte'].amount, '4 dl');
  assert.equal(by['Løk'].amount, '5'); // ½ from taco + 4 stk from lasagne, rounded up to whole onions
  assert.equal(by['Tacokrydder'].amount, '1 pk'); // ½ pk rounds up to a whole pack
  assert.equal(by['Salt'].amount, '');

  setPlanMark(db, '2026-11-30', itemKey('salt', null), 'have');
  setPlanMark(db, '2026-11-30', itemKey('kjøttdeig', 'kg'), 'checked');
  const again = Object.fromEntries(planItems(db, '2026-11-30').map((i) => [i.name, i]));
  assert.equal(again['Salt'].state, 'have');
  assert.equal(again['Kjøttdeig'].state, 'checked');
  setPlanMark(db, '2026-11-30', itemKey('salt', null), null);
  assert.equal(planItems(db, '2026-11-30').find((i) => i.name === 'Salt').state, null);
  assert.throws(() => setPlanMark(db, '2026-11-30', 'x|', 'bogus'));

  // Nobody home: no ingredients for that day.
  setDinner(db, '2026-12-01', null);
  assert.equal(planItems(db, '2026-11-30').find((i) => i.name === 'Fløte'), undefined);
  assert.deepEqual(planItems(db, '2026-12-07'), []);
});

test('cleanName drops preparation notes', () => {
  assert.equal(cleanName('løk, finhakket'), 'løk');
  assert.equal(cleanName('paprika (rød)'), 'paprika');
  assert.equal(itemKey('Hvitløk', 'kg'), itemKey('hvitløk', 'g'));
});

test('own items, staples and one-tap add', () => {
  const db = fresh();
  const user = Number(createUser(db, { email: 'r@example.com', name: 'Rakel', password: 'longenough1' }));
  const staples = listStaples(db);
  assert.ok(staples.length > 10, 'seeded');
  const melk = staples.find((s) => s.name === 'Melk');
  assert.ok(melk.essential);

  const id = addStapleToList(db, melk.id, user);
  assert.equal(addStapleToList(db, melk.id, user), id, 'no duplicate while it is on the list');
  assert.equal(addItem(db, { name: 'melk' }), id, 'typed by hand also matches');
  assert.ok(listStaples(db).find((s) => s.id === melk.id).onList);

  const bananer = addItem(db, { name: 'bananer', amount: '1 klase', userId: user });
  let list = listOwnItems(db);
  assert.deepEqual(list.map((i) => i.name), ['Melk', 'Bananer']);
  assert.equal(list[1].addedBy, 'Rakel');

  toggleItem(db, id, user);
  list = listOwnItems(db);
  assert.deepEqual(list.map((i) => [i.name, i.checked]), [['Bananer', false], ['Melk', true]]);
  assert.ok(!listStaples(db).find((s) => s.id === melk.id).onList);
  // Once bought, adding again creates a new row.
  assert.notEqual(addStapleToList(db, melk.id), id);

  deleteItem(db, bananer);
  assert.ok(!listOwnItems(db).some((i) => i.name === 'Bananer'));
  // Checked items fall off the list after 12 hours.
  db.prepare("UPDATE shopping_items SET checked_at = datetime('now','-13 hours') WHERE id = ?").run(id);
  assert.ok(!listOwnItems(db).some((i) => i.id === id));

  const sjampo = addStaple(db, { name: 'barbergel', category: 'hygiene' });
  assert.throws(() => addStaple(db, { name: 'Barbergel' }), /finnes allerede/);
  assert.throws(() => addStaple(db, { name: 'x', category: 'nope' }));
  toggleStapleFlag(db, sjampo, 'essential');
  toggleStapleFlag(db, sjampo, 'buyOnSale');
  const s = listStaples(db).find((x) => x.id === sjampo);
  assert.equal(s.name, 'Barbergel');
  assert.ok(s.essential && s.buyOnSale);
  assert.throws(() => toggleStapleFlag(db, sjampo, 'name'));
  deleteStaple(db, sjampo);
  assert.ok(!listStaples(db).some((x) => x.id === sjampo));
});

test('admin gives a member a login and resets the password', async () => {
  const { login, userForSession, canEditRecipe } = await import('../lib/auth.mjs');
  const { createLoginForMember, resetMemberPassword } = await import('../lib/plan.mjs');
  const db = fresh();
  const emilia = addMember(db, { name: 'Emilia' });
  assert.throws(() => createLoginForMember(db, emilia, { email: 'nope', password: 'longenough1' }), /gyldig e-post/);
  assert.throws(() => createLoginForMember(db, emilia, { email: 'e@example.com', password: 'short' }), /10 tegn/);
  const uid = createLoginForMember(db, emilia, { email: 'e@example.com', password: 'longenough1' });
  const m = listMembers(db)[0];
  assert.equal(m.userId, uid);
  assert.equal(m.email, 'e@example.com');
  assert.equal(m.role, 'member');
  assert.throws(() => createLoginForMember(db, emilia, { email: 'x@example.com', password: 'longenough1' }), /allerede innlogging/);
  const other = addMember(db, { name: 'Daniel' });
  assert.throws(() => createLoginForMember(db, other, { email: 'E@example.com', password: 'longenough1' }), /allerede i bruk/);

  const token = login(db, 'e@example.com', 'longenough1');
  assert.ok(userForSession(db, token));
  resetMemberPassword(db, emilia, 'another-password');
  assert.equal(userForSession(db, token), null, 'old sessions end');
  assert.ok(login(db, 'e@example.com', 'another-password'));
  assert.throws(() => resetMemberPassword(db, other, 'longenough1'), /ingen innlogging/);

  assert.ok(canEditRecipe({ id: 1, role: 'admin' }, null));
  assert.ok(canEditRecipe({ id: 2, role: 'member' }, 2));
  assert.ok(!canEditRecipe({ id: 2, role: 'member' }, 1));
  assert.ok(!canEditRecipe({ id: 2, role: 'member' }, null));
});

test('voting a dinner out, replacing it, and locking the week', async () => {
  const { vote, lockWeek, unlockWeek, getLock, isVotedOut } = await import('../lib/plan.mjs');
  const db = fresh();
  const [o, r, e] = ['Omar', 'Rakel', 'Emilia'].map((n, i) =>
    Number(createUser(db, { email: `${i}@example.com`, name: n, password: 'longenough1' })));
  for (const n of ['Omar', 'Rakel', 'Emilia']) addMember(db, { name: n });
  const fisk = createRecipe(db, { title: 'Fiskegrateng', servings: '4', ingredientsText: '600 g torsk' });
  const taco = createRecipe(db, { title: 'Taco', servings: '4', ingredientsText: '400 g kjøttdeig' });
  const day = '2026-12-01';
  setDinner(db, day, fisk, o);
  assert.throws(() => vote(db, '2026-12-02', o, 1), /ingen middag/);

  assert.ok(!isVotedOut(0, 1));
  assert.ok(!isVotedOut(2, 2));
  assert.ok(isVotedOut(1, 2));

  vote(db, day, e, -1);
  let d = getWeek(db, '2026-11-30', e)[1];
  assert.deepEqual([d.dislikedBy, d.myVote, d.votedOut], [['Emilia'], -1, false]);
  vote(db, day, r, -1);
  vote(db, day, o, 1);
  d = getWeek(db, '2026-11-30', o)[1];
  assert.equal(d.myVote, 1);
  assert.ok(d.votedOut, '2 dislikes beat 1 like');
  assert.equal(planItems(db, '2026-11-30').length, 0, 'a voted-out dinner leaves the shopping list');

  vote(db, day, r, 0); // Rakel takes her vote back
  assert.ok(!getWeek(db, '2026-11-30')[1].votedOut);
  vote(db, day, r, -1);
  assert.throws(() => vote(db, day, r, 5));

  // Replacing the dinner starts it at zero votes.
  setDinner(db, day, taco, o);
  d = getWeek(db, '2026-11-30', r)[1];
  assert.deepEqual([d.likedBy, d.dislikedBy, d.myVote, d.votedOut], [[], [], 0, false]);
  assert.equal(planItems(db, '2026-11-30')[0].name, 'Kjøttdeig');

  // Lock: no dinner changes or votes; presence and guests still work.
  lockWeek(db, '2026-12-03', o); // any day in the week locks that week
  assert.equal(getLock(db, '2026-11-30').lockedBy, 'Omar');
  assert.equal(getLock(db, '2026-12-07'), null);
  assert.throws(() => setDinner(db, day, fisk, o), /låst/);
  assert.throws(() => vote(db, day, e, -1), /låst/);
  setGuests(db, day, 1);
  setDinner(db, '2026-12-07', fisk, o); // next week is open
  unlockWeek(db, '2026-11-30');
  vote(db, day, e, -1);
  assert.equal(getWeek(db, '2026-11-30')[1].dislikedBy.length, 1);
});

test('shopping list merges the many ways recipes name the same thing', async () => {
  const { normName } = await import('../lib/shopping.mjs');
  const same = [
    ['finhakket hvitløk', 'hvitløk'], ['revet fersk ingefær', 'ingefær'], ['gul løk, hakket', 'løk'], ['liten løk', 'løk'],
    ['stor gul løk', 'løk'], ['røde chili', 'rød chili'], ['kyllingfileter (ca. 600 g)', 'kyllingfilet'],
    ['laksefilet uten skinn', 'laksefilet'], ['frisk koriander, hakket', 'koriander'], ['fetaost', 'feta'],
    ['hele kyllinglår', 'kyllinglår'], ['modne avokadoer', 'avokado'], ['agurk i terninger', 'agurk'],
  ];
  for (const [a, b] of same) assert.equal(normName(a), b, a);
  // Different products stay apart.
  for (const [a, b] of [['tørket persille', 'persille'], ['malt ingefær', 'ingefær'], ['ristet løk', 'løk'], ['sitronsaft', 'sitron']]) {
    assert.notEqual(normName(a), normName(b), a);
  }

  const db = fresh();
  addMember(db, { name: 'A' });
  addMember(db, { name: 'B' });
  const a = createRecipe(db, { title: 'A', servings: '2', ingredientsText: '3 fedd hvitløk, finhakket\n1 ss finhakket hvitløk\n1 boks hakkede tomater\n2 ss olivenolje\n1 dl olivenolje\n1 dl vann\nSalt' });
  const b = createRecipe(db, { title: 'B', servings: '2', ingredientsText: '400 g hakkede tomater\n2 kyllingfileter\n1 gul løk\n2 ss soyasaus\n1 ts soyasaus' });
  const c = createRecipe(db, { title: 'C', servings: '2', ingredientsText: '300 g kyllingfilet\n1 løk, finhakket' });
  setDinner(db, '2026-11-30', a);
  setDinner(db, '2026-12-01', b);
  setDinner(db, '2026-12-02', c);
  const by = Object.fromEntries(planItems(db, '2026-11-30').map((i) => [i.name, i]));
  assert.equal(by['Hvitløk'].amount, '3 fedd + 1 ss', 'one row, both amounts');
  assert.equal(by['Hakkede tomater'].amount, '1 boks + 400 g');
  assert.equal(by['Olivenolje'].amount, '1,3 dl', 'spoons and dl add up');
  assert.equal(by['Soyasaus'].amount, '2¼ ss', 'spoons only stay spoons (2 ss + 1 ts)');
  assert.equal(by['Kyllingfilet'].amount, '2 + 300 g');
  assert.deepEqual(by['Kyllingfilet'].recipes, ['B', 'C']);
  assert.equal(by['Løk'].amount, '2');
  assert.equal(by['Vann'], undefined, 'water is never shopped for');

  // A hand-added item with the same name is not added twice.
  const first = addItem(db, { name: 'Gul løk' });
  assert.equal(addItem(db, { name: 'løk, hakket' }), first);
});
