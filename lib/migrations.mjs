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
  {
    id: 4,
    name: 'members_plan_shopping_staples',
    // Only new tables plus inserts into them: safe on a live DB.
    // members are the people meals are planned for. They are separate from logins, so someone who
    // visits (or the kids) can be counted without an account; user_id links a member to a login.
    // plan_presence only stores days that differ from members.home_by_default.
    // staples.buy_on_sale is the hook for store-offer data later.
    sql: `
      CREATE TABLE members (
        id INTEGER PRIMARY KEY,
        name TEXT NOT NULL UNIQUE COLLATE NOCASE,
        user_id INTEGER UNIQUE REFERENCES users(id) ON DELETE SET NULL,
        home_by_default INTEGER NOT NULL DEFAULT 1 CHECK (home_by_default IN (0,1)),
        active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0,1)),
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      );
      INSERT OR IGNORE INTO members (name, user_id) SELECT name, id FROM users ORDER BY id;
      CREATE TABLE plan_days (
        date TEXT PRIMARY KEY CHECK (date GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),
        recipe_id INTEGER REFERENCES recipes(id) ON DELETE SET NULL,
        guests INTEGER NOT NULL DEFAULT 0 CHECK (guests BETWEEN 0 AND 50),
        updated_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
        updated_at TEXT NOT NULL DEFAULT (datetime('now'))
      );
      CREATE TABLE plan_presence (
        date TEXT NOT NULL,
        member_id INTEGER NOT NULL REFERENCES members(id) ON DELETE CASCADE,
        home INTEGER NOT NULL CHECK (home IN (0,1)),
        PRIMARY KEY (date, member_id)
      );
      CREATE TABLE staples (
        id INTEGER PRIMARY KEY,
        name TEXT NOT NULL UNIQUE COLLATE NOCASE,
        category TEXT NOT NULL DEFAULT 'mat' CHECK (category IN ('mat','hygiene','vask','annet')),
        essential INTEGER NOT NULL DEFAULT 0 CHECK (essential IN (0,1)),
        buy_on_sale INTEGER NOT NULL DEFAULT 0 CHECK (buy_on_sale IN (0,1)),
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      );
      INSERT INTO staples (name, category, essential, buy_on_sale) VALUES
        ('Melk','mat',1,0),('Egg','mat',1,0),('Smør','mat',1,1),('Tomatpuré','mat',1,1),
        ('Hakkede tomater','mat',1,1),('Kokosmelk','mat',0,1),('Pasta','mat',0,1),('Ris','mat',0,1),
        ('Ost','mat',1,1),('Brød','mat',1,0),('Kaffe','mat',0,1),
        ('Sjampo','hygiene',0,1),('Balsam','hygiene',0,1),('Håndsåpe','hygiene',0,1),
        ('Dusjsåpe','hygiene',0,1),('Tannkrem','hygiene',0,1),('Toalettpapir','hygiene',1,1),
        ('Oppvaskmiddel','vask',1,1),('Oppvasktabletter','vask',0,1),('Tøyvask','vask',0,1),
        ('Tørkerull','vask',1,1),('Søppelposer','vask',0,1),('Rengjøringsspray','vask',0,1);
      CREATE TABLE shopping_items (
        id INTEGER PRIMARY KEY,
        name TEXT NOT NULL,
        amount TEXT NOT NULL DEFAULT '',
        staple_id INTEGER REFERENCES staples(id) ON DELETE SET NULL,
        added_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
        added_at TEXT NOT NULL DEFAULT (datetime('now')),
        checked_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
        checked_at TEXT
      );
      CREATE INDEX shopping_items_checked ON shopping_items(checked_at);
      CREATE TABLE shopping_plan_marks (
        week TEXT NOT NULL,
        item_key TEXT NOT NULL,
        state TEXT NOT NULL CHECK (state IN ('checked','have')),
        by_user INTEGER REFERENCES users(id) ON DELETE SET NULL,
        at TEXT NOT NULL DEFAULT (datetime('now')),
        PRIMARY KEY (week, item_key)
      );
    `,
  },
  {
    id: 5,
    name: 'plan_votes_and_week_locks',
    // Only new tables: safe on a live DB.
    // A vote belongs to the dinner it was cast on (recipe_id), so a replacement dinner starts at zero.
    sql: `
      CREATE TABLE plan_votes (
        date TEXT NOT NULL,
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        recipe_id INTEGER NOT NULL REFERENCES recipes(id) ON DELETE CASCADE,
        vote INTEGER NOT NULL CHECK (vote IN (-1, 1)),
        at TEXT NOT NULL DEFAULT (datetime('now')),
        PRIMARY KEY (date, user_id, recipe_id)
      );
      CREATE TABLE week_locks (
        week TEXT PRIMARY KEY,
        locked_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
        locked_at TEXT NOT NULL DEFAULT (datetime('now'))
      );
    `,
  },
  {
    id: 6,
    name: 'recipe_import_key',
    // Nullable ADD COLUMN plus a new index: safe on a live DB.
    // import_key is the recipe file's name (slug), so a re-import updates the same recipe even after a rename.
    sql: `
      ALTER TABLE recipes ADD COLUMN import_key TEXT;
      CREATE UNIQUE INDEX recipes_import_key ON recipes(import_key) WHERE import_key IS NOT NULL;
    `,
  },
  {
    id: 7,
    name: 'plan_rules_and_suggested_days',
    // New table plus ADD COLUMN with a constant default: safe on a live DB.
    // A rule asks for at least (min) or at most (max) per_week dinners with a tag, optionally
    // only between valid_from and valid_to. plan_days.suggested marks dinners the generator chose.
    sql: `
      CREATE TABLE plan_rules (
        id INTEGER PRIMARY KEY,
        tag TEXT NOT NULL COLLATE NOCASE,
        kind TEXT NOT NULL DEFAULT 'min' CHECK (kind IN ('min','max')),
        per_week INTEGER NOT NULL CHECK (per_week BETWEEN 0 AND 7),
        valid_from TEXT,
        valid_to TEXT,
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      );
      ALTER TABLE plan_days ADD COLUMN suggested INTEGER NOT NULL DEFAULT 0;
    `,
  },
  {
    id: 8,
    name: 'item_zones',
    // Only a new table: safe on a live DB. Store zone a person chose for an item name.
    sql: `
      CREATE TABLE item_zones (
        name_key TEXT PRIMARY KEY,
        zone TEXT NOT NULL
      );
    `,
  },
  {
    id: 9,
    name: 'recipe_ratings',
    // Only a new table: safe on a live DB. One rating (1-5 stars) per person per recipe.
    sql: `
      CREATE TABLE recipe_ratings (
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        recipe_id INTEGER NOT NULL REFERENCES recipes(id) ON DELETE CASCADE,
        stars INTEGER NOT NULL CHECK (stars BETWEEN 1 AND 5),
        at TEXT NOT NULL DEFAULT (datetime('now')),
        PRIMARY KEY (user_id, recipe_id)
      );
      CREATE INDEX recipe_ratings_recipe ON recipe_ratings(recipe_id);
    `,
  },
  {
    id: 10,
    name: 'shopping_items_week_and_people',
    // Own items now belong to one week's list. Existing rows go to the week they were added.
    // Everyone who adds the same item is remembered, not only the first.
    sql: `
      ALTER TABLE shopping_items ADD COLUMN week TEXT;
      UPDATE shopping_items SET week = date(added_at, 'weekday 0', '-6 days');
      CREATE INDEX shopping_items_week ON shopping_items(week);
      CREATE TABLE shopping_item_people (
        item_id INTEGER NOT NULL REFERENCES shopping_items(id) ON DELETE CASCADE,
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        at TEXT NOT NULL DEFAULT (datetime('now')),
        PRIMARY KEY (item_id, user_id)
      );
      INSERT INTO shopping_item_people (item_id, user_id, at)
        SELECT id, added_by, added_at FROM shopping_items WHERE added_by IS NOT NULL;
    `,
  },
  {
    id: 11,
    name: 'recipe_review_and_settings',
    // Low-rated dinners go to review: the family keeps them anyway or hides them (restorable).
    sql: `
      CREATE TABLE recipe_review (
        recipe_id INTEGER PRIMARY KEY REFERENCES recipes(id) ON DELETE CASCADE,
        decision TEXT NOT NULL CHECK (decision IN ('keep','hidden')),
        by_user INTEGER REFERENCES users(id) ON DELETE SET NULL,
        at TEXT NOT NULL DEFAULT (datetime('now'))
      );
      CREATE TABLE app_settings (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL
      );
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
