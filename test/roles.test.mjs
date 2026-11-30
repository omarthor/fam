import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openDb } from '../lib/db.mjs';
import { migrate } from '../lib/migrations.mjs';
import { addMember, createLoginForMember, setMemberRole } from '../lib/plan.mjs';

const role = (db, userId) => String(db.prepare('SELECT role FROM users WHERE id = ?').get(userId).role);

test('promote and demote, never the last admin, own demotion needs confirming', () => {
  const db = openDb(':memory:');
  migrate(db);
  const omar = addMember(db, { name: 'Omar', homeByDefault: true });
  const rakel = addMember(db, { name: 'Rakel', homeByDefault: true });
  const emilia = addMember(db, { name: 'Emilia', homeByDefault: true });
  const omarUser = createLoginForMember(db, omar, { email: 'o@example.com', password: 'longenough1', role: 'admin' });
  const rakelUser = createLoginForMember(db, rakel, { email: 'r@example.com', password: 'longenough1' });

  assert.throws(() => setMemberRole(db, emilia, 'admin'), /ingen innlogging/);
  assert.throws(() => setMemberRole(db, omar, 'member', { actorUserId: omarUser, confirmSelf: true }), /minst én admin/);

  setMemberRole(db, rakel, 'admin', { actorUserId: omarUser });
  assert.equal(role(db, rakelUser), 'admin');
  assert.throws(() => setMemberRole(db, omar, 'member', { actorUserId: omarUser }), /Bekreft/);
  setMemberRole(db, omar, 'member', { actorUserId: omarUser, confirmSelf: true });
  assert.equal(role(db, omarUser), 'member');
  // Rakel is now the only admin and can't be demoted.
  assert.throws(() => setMemberRole(db, rakel, 'member', { actorUserId: omarUser }), /minst én admin/);
  setMemberRole(db, omar, 'admin');
  setMemberRole(db, rakel, 'member', { actorUserId: omarUser });
  assert.equal(role(db, rakelUser), 'member');
});
