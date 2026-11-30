import { transaction } from './db.mjs';

// Append-only list. Never edit or reorder an applied migration; add a new one.
export const migrations = [
  {
    id: 1,
    name: 'users_and_sessions',
    sql: `
      CREATE TABLE users (
        id INTEGER PRIMARY KEY,
        email TEXT NOT NULL UNIQUE COLLATE NOCASE,
        name TEXT NOT NULL,
        role TEXT NOT NULL CHECK (role IN ('admin','member')),
        password_hash TEXT NOT NULL,
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      );
      CREATE TABLE sessions (
        token_hash TEXT PRIMARY KEY,
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        expires_at TEXT NOT NULL
      );
      CREATE INDEX sessions_user ON sessions(user_id);
      CREATE TABLE login_attempts (
        id INTEGER PRIMARY KEY,
        email TEXT NOT NULL COLLATE NOCASE,
        at TEXT NOT NULL DEFAULT (datetime('now'))
      );
      CREATE INDEX login_attempts_email_at ON login_attempts(email, at);
    `,
  },
  {
    id: 2,
    name: 'recipes',
    // Only new tables: safe on a live DB.
    // status/source_kind/source_image exist so a later photo-to-recipe import can create
    // a 'draft' from a screenshot that a person reviews before it becomes 'ready'.
    sql: `
      CREATE TABLE recipes (
        id INTEGER PRIMARY KEY,
        title TEXT NOT NULL,
        description TEXT NOT NULL DEFAULT '',
        servings INTEGER NOT NULL DEFAULT 4 CHECK (servings BETWEEN 1 AND 100),
        prep_minutes INTEGER CHECK (prep_minutes IS NULL OR prep_minutes BETWEEN 0 AND 10000),
        steps TEXT NOT NULL DEFAULT '[]',
        image TEXT,
        source_url TEXT,
        source_kind TEXT NOT NULL DEFAULT 'manual'
          CHECK (source_kind IN ('manual','instagram','family','web','photo')),
        source_image TEXT,
        status TEXT NOT NULL DEFAULT 'ready' CHECK (status IN ('draft','ready')),
        search_text TEXT NOT NULL DEFAULT '',
        created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        updated_at TEXT NOT NULL DEFAULT (datetime('now'))
      );
      CREATE INDEX recipes_updated ON recipes(updated_at);
      CREATE TABLE recipe_ingredients (
        id INTEGER PRIMARY KEY,
        recipe_id INTEGER NOT NULL REFERENCES recipes(id) ON DELETE CASCADE,
        position INTEGER NOT NULL,
        raw TEXT NOT NULL,
        quantity REAL,
        quantity_max REAL,
        unit TEXT,
        name TEXT NOT NULL
      );
      CREATE INDEX recipe_ingredients_recipe ON recipe_ingredients(recipe_id, position);
      CREATE TABLE tags (
        id INTEGER PRIMARY KEY,
        name TEXT NOT NULL UNIQUE COLLATE NOCASE
      );
      CREATE TABLE recipe_tags (
        recipe_id INTEGER NOT NULL REFERENCES recipes(id) ON DELETE CASCADE,
        tag_id INTEGER NOT NULL REFERENCES tags(id) ON DELETE CASCADE,
        PRIMARY KEY (recipe_id, tag_id)
      );
      CREATE INDEX recipe_tags_tag ON recipe_tags(tag_id);
      INSERT INTO tags (name) VALUES
        ('middag'),('snacks'),('frokost'),('lunsj'),('dessert'),('bakst'),
        ('sunn'),('rask'),('vegetar'),('fisk'),('kylling'),('barnevennlig');
    `,
  },
  {
    id: 3,
    name: 'recipe_notes_and_ingredient_sections',
    // ADD COLUMN with constant defaults only: safe on a live DB.
    sql: `
      ALTER TABLE recipes ADD COLUMN notes TEXT NOT NULL DEFAULT '';
      ALTER TABLE recipes ADD COLUMN source_note TEXT NOT NULL DEFAULT '';
      ALTER TABLE recipe_ingredients ADD COLUMN section TEXT;
    `,
  },
];

export function migrate(db) {
  db.exec(`CREATE TABLE IF NOT EXISTS schema_migrations (
    id INTEGER PRIMARY KEY, name TEXT NOT NULL, applied_at TEXT NOT NULL DEFAULT (datetime('now')))`);
  const done = new Set(db.prepare('SELECT id FROM schema_migrations').all().map((r) => r.id));
  const applied = [];
  for (const m of migrations) {
    if (done.has(m.id)) continue;
    transaction(db, () => {
      db.exec(m.sql);
      db.prepare('INSERT INTO schema_migrations (id, name) VALUES (?, ?)').run(m.id, m.name);
    });
    applied.push(m.id);
  }
  return applied;
}
