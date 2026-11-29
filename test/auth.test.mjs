import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openDb } from '../lib/db.mjs';
import { migrate, migrations } from '../lib/migrations.mjs';
import { createUser, login, userForSession, logout, hashPassword, verifyPassword } from '../lib/auth.mjs';

function fresh() { const db = openDb(':memory:'); migrate(db); return db; }

test('migrations apply once and are idempotent', () => {
  const db = openDb(':memory:');
  assert.deepEqual(migrate(db), migrations.map((m) => m.id));
  assert.deepEqual(migrate(db), []);
});

test('password hash round-trips and rejects wrong password', () => {
  const h = hashPassword('correct horse battery');
  assert.ok(verifyPassword('correct horse battery', h));
  assert.ok(!verifyPassword('wrong password!!', h));
  assert.ok(!verifyPassword('x', 'garbage'));
});

test('login creates a session; logout ends it', () => {
  const db = fresh();
  createUser(db, { email: 'omar@example.com', name: 'Omar', role: 'admin', password: 'longenough1' });
  assert.equal(login(db, 'omar@example.com', 'nope-nope-nope'), null);
  const token = login(db, 'OMAR@example.com', 'longenough1');
  assert.ok(token);
  assert.equal(userForSession(db, token).name, 'Omar');
  logout(db, token);
  assert.equal(userForSession(db, token), null);
});

test('login is throttled after 10 failures', () => {
  const db = fresh();
  createUser(db, { email: 'a@example.com', name: 'A', password: 'longenough1' });
  for (let i = 0; i < 10; i++) login(db, 'a@example.com', 'wrong-password');
  assert.equal(login(db, 'a@example.com', 'longenough1'), null);
});

test('short passwords are refused', () => {
  const db = fresh();
  assert.throws(() => createUser(db, { email: 'b@example.com', name: 'B', password: 'short' }));
});
