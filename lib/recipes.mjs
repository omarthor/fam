// Recipe data layer: validation, CRUD, tags and search. Pure functions over a node:sqlite db.
import { transaction } from './db.mjs';
import { parseIngredientLines } from './ingredients.mjs';

export const SOURCE_KINDS = ['manual', 'instagram', 'family', 'web', 'photo'];
export const STATUSES = ['draft', 'ready'];

export class ValidationError extends Error {}

const lower = (s) => String(s ?? '').toLocaleLowerCase('nb-NO');

function intOrNull(v, min, max, label) {
  if (v === null || v === undefined || String(v).trim() === '') return null;
  const n = Number(String(v).trim());
  if (!Number.isInteger(n) || n < min || n > max) throw new ValidationError(`${label} må være et helt tall mellom ${min} og ${max}.`);
  return n;
}

export function normalizeTag(s) {
  return lower(s).trim().replace(/^#/, '').replace(/\s+/g, ' ').slice(0, 30);
}

// Steps arrive as text, one per line. Leading numbering ("1.", "2)", "-") is dropped.
export function parseSteps(text) {
  if (Array.isArray(text)) return text.map((s) => String(s).trim()).filter(Boolean);
  return String(text ?? '')
    .split(/\r?\n/)
    .map((l) => l.trim().replace(/^(\d+\s*[.)]|[-*•])\s*/, '').trim())
    .filter(Boolean);
}

function safeUrl(v) {
  const s = String(v ?? '').trim();
  if (!s) return null;
  let u;
  try { u = new URL(s); } catch { throw new ValidationError('Kilde-lenken er ikke en gyldig nettadresse.'); }
  if (u.protocol !== 'http:' && u.protocol !== 'https:') throw new ValidationError('Kilde-lenken må starte med https://');
  return u.toString();
}

// Turns raw form-ish input into a clean recipe object, or throws ValidationError.
export function validateRecipe(input) {
  const title = String(input.title ?? '').trim();
  if (!title) throw new ValidationError('Oppskriften må ha en tittel.');
  if (title.length > 200) throw new ValidationError('Tittelen er for lang.');
  const sourceKind = input.sourceKind || 'manual';
  if (!SOURCE_KINDS.includes(sourceKind)) throw new ValidationError('Ukjent kilde.');
  const status = input.status || 'ready';
  if (!STATUSES.includes(status)) throw new ValidationError('Ukjent status.');
  const tagList = Array.isArray(input.tags) ? input.tags : String(input.tags ?? '').split(',');
  return {
    title,
    description: String(input.description ?? '').trim().slice(0, 5000),
    servings: intOrNull(input.servings, 1, 100, 'Porsjoner') ?? 4,
    prepMinutes: intOrNull(input.prepMinutes, 0, 10000, 'Tid'),
    ingredients: Array.isArray(input.ingredients) ? input.ingredients : parseIngredientLines(input.ingredientsText),
    steps: parseSteps(input.steps),
    tags: [...new Set(tagList.map(normalizeTag).filter(Boolean))],
    sourceUrl: safeUrl(input.sourceUrl),
    sourceKind,
    status,
    notes: String(input.notes ?? '').trim().slice(0, 10000),
    sourceNote: String(input.sourceNote ?? '').trim().slice(0, 1000),
  };
}

function searchText(r) {
  return lower([r.title, r.description, ...r.ingredients.map((i) => i.name), ...r.tags].join(' '));
}

function writeChildren(db, id, r) {
  db.prepare('DELETE FROM recipe_ingredients WHERE recipe_id = ?').run(id);
  const ins = db.prepare(`INSERT INTO recipe_ingredients (recipe_id, position, raw, quantity, quantity_max, unit, name, section)
                          VALUES (?, ?, ?, ?, ?, ?, ?, ?)`);
  r.ingredients.forEach((i, pos) => ins.run(id, pos, i.raw, i.quantity ?? null, i.quantityMax ?? null, i.unit ?? null, i.name, i.section ?? null));

  db.prepare('DELETE FROM recipe_tags WHERE recipe_id = ?').run(id);
  const addTag = db.prepare('INSERT INTO tags (name) VALUES (?) ON CONFLICT(name) DO NOTHING');
  const tagId = db.prepare('SELECT id FROM tags WHERE name = ?');
  const link = db.prepare('INSERT OR IGNORE INTO recipe_tags (recipe_id, tag_id) VALUES (?, ?)');
  for (const t of r.tags) {
    addTag.run(t);
    link.run(id, tagId.get(t).id);
  }
}

/** @param {{ userId?: number | null, image?: string | null }} [opts] */
export function createRecipe(db, input, opts = {}) {
  const { userId = null, image = null } = opts;
  const r = validateRecipe(input);
  return transaction(db, () => {
    const id = Number(db.prepare(`INSERT INTO recipes
        (title, description, servings, prep_minutes, steps, image, source_url, source_kind, status, search_text, created_by, notes, source_note)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
      .run(r.title, r.description, r.servings, r.prepMinutes, JSON.stringify(r.steps), image,
        r.sourceUrl, r.sourceKind, r.status, searchText(r), userId, r.notes, r.sourceNote).lastInsertRowid);
    writeChildren(db, id, r);
    return id;
  });
}

// image: undefined keeps the current image, null removes it, a string replaces it.
// Returns the previous image filename if it was replaced or removed (caller deletes the file).
/** @param {{ image?: string | null }} [opts] */
export function updateRecipe(db, id, input, opts = {}) {
  const { image } = opts;
  const r = validateRecipe(input);
  return transaction(db, () => {
    const cur = db.prepare('SELECT image FROM recipes WHERE id = ?').get(id);
    if (!cur) throw new ValidationError('Fant ikke oppskriften.');
    const nextImage = image === undefined ? cur.image : image;
    db.prepare(`UPDATE recipes SET title = ?, description = ?, servings = ?, prep_minutes = ?, steps = ?, image = ?,
                source_url = ?, source_kind = ?, status = ?, search_text = ?, notes = ?, source_note = ?, updated_at = datetime('now') WHERE id = ?`)
      .run(r.title, r.description, r.servings, r.prepMinutes, JSON.stringify(r.steps), nextImage,
        r.sourceUrl, r.sourceKind, r.status, searchText(r), r.notes, r.sourceNote, id);
    writeChildren(db, id, r);
    return cur.image && cur.image !== nextImage ? cur.image : null;
  });
}

// Returns the image filenames that belonged to the recipe (caller deletes the files).
export function deleteRecipe(db, id) {
  const row = db.prepare('SELECT image, source_image FROM recipes WHERE id = ?').get(id);
  if (!row) return [];
  db.prepare('DELETE FROM recipes WHERE id = ?').run(id);
  return [row.image, row.source_image].filter(Boolean);
}

function tagsFor(db, ids) {
  const map = new Map(ids.map((id) => [id, []]));
  if (!ids.length) return map;
  const rows = db.prepare(`SELECT rt.recipe_id AS rid, t.name FROM recipe_tags rt JOIN tags t ON t.id = rt.tag_id
                           WHERE rt.recipe_id IN (${ids.map(() => '?').join(',')}) ORDER BY t.name`).all(...ids);
  for (const r of rows) map.get(r.rid).push(r.name);
  return map;
}

export function getRecipe(db, id) {
  const r = db.prepare('SELECT * FROM recipes WHERE id = ?').get(id);
  if (!r) return null;
  const ingredients = db.prepare(`SELECT raw, quantity, quantity_max AS quantityMax, unit, name, section
                                  FROM recipe_ingredients WHERE recipe_id = ? ORDER BY position`).all(id)
    .map((i) => ({ ...i }));
  return {
    id: r.id,
    title: r.title,
    description: r.description,
    servings: r.servings,
    prepMinutes: r.prep_minutes,
    steps: JSON.parse(r.steps),
    image: r.image,
    sourceUrl: r.source_url,
    sourceKind: r.source_kind,
    status: r.status,
    notes: r.notes,
    sourceNote: r.source_note,
    createdBy: r.created_by,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
    ingredients,
    tags: tagsFor(db, [r.id]).get(r.id),
  };
}

const likeEscape = (s) => s.replace(/[\\%_]/g, (c) => '\\' + c);

// q: free text, every word must match title/description/ingredients/tags.
// tags: every listed tag must be on the recipe.
/** @param {{ q?: string, tags?: string[], limit?: number }} [opts] */
export function listRecipes(db, opts = {}) {
  const { q = '', tags = [], limit = 200 } = opts;
  const where = [];
  const args = [];
  for (const word of lower(q).split(/\s+/).filter(Boolean)) {
    where.push(`r.search_text LIKE ? ESCAPE '\\'`);
    args.push(`%${likeEscape(word)}%`);
  }
  for (const t of [...new Set(tags.map(normalizeTag).filter(Boolean))]) {
    where.push('EXISTS (SELECT 1 FROM recipe_tags rt JOIN tags tg ON tg.id = rt.tag_id WHERE rt.recipe_id = r.id AND tg.name = ?)');
    args.push(t);
  }
  const rows = db.prepare(`SELECT r.id, r.title, r.servings, r.prep_minutes AS prepMinutes, r.image, r.status
      FROM recipes r ${where.length ? 'WHERE ' + where.join(' AND ') : ''}
      ORDER BY r.updated_at DESC, r.id DESC LIMIT ?`).all(...args, limit).map((r) => ({ ...r }));
  const tagMap = tagsFor(db, rows.map((r) => r.id));
  return rows.map((r) => ({ ...r, tags: tagMap.get(r.id) }));
}

// Tags that are in use first (by count), then the unused starter tags.
export function listTags(db) {
  return db.prepare(`SELECT t.name, count(rt.recipe_id) AS n FROM tags t LEFT JOIN recipe_tags rt ON rt.tag_id = t.id
                     GROUP BY t.id ORDER BY n DESC, t.name`).all().map((r) => ({ name: r.name, count: r.n }));
}

export function countRecipes(db) {
  return db.prepare('SELECT count(*) AS n FROM recipes').get().n;
}
