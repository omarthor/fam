// Main-protein tags from ingredients, and "similar recipe" scoring for swapping a dinner.
// Pure functions over a node:sqlite db.

// Order matters: the first protein whose words match wins ties in display only; a recipe can have several.
export const PROTEINS = {
  fisk: ['laks', 'torsk', 'sei', 'fisk', 'reke', 'scampi', 'tunfisk', 'makrell', 'ørret', 'hyse', 'kveite', 'skrei',
    'krabbe', 'blåskjell', 'skjell', 'sjøkreps', 'fiskekake', 'fiskepudding', 'røye', 'breiflabb', 'lyr', 'ansjos', 'sardin'],
  kylling: ['kylling', 'kalkun', 'høne'],
  kjøtt: ['kjøttdeig', 'karbonadedeig', 'biff', 'storfe', 'entrecote', 'okse', 'indrefilet', 'ytrefilet', 'flankstek', 'kjøttboller', 'elg', 'hjort', 'reinsdyr'],
  svin: ['svin', 'bacon', 'skinke', 'pølse', 'ribbe', 'nakkekotelett', 'koteletter', 'chorizo', 'pancetta', 'flesk'],
  lam: ['lam'],
};
export const PROTEIN_TAGS = [...Object.keys(PROTEINS), 'vegetar'];

// Stock, broth and sauces don't make a dish a chicken or fish dish.
const IGNORE = /buljong|kraft|fond|fiskesaus|østerssaus|ansjospasta/;

const lower = (s) => String(s ?? '').toLocaleLowerCase('nb-NO');

// Returns the protein tags the ingredient names point to; ['vegetar'] when none do.
export function detectProteins(names) {
  const found = new Set();
  for (const raw of names) {
    const n = lower(raw);
    if (IGNORE.test(n)) continue;
    for (const [tag, words] of Object.entries(PROTEINS)) {
      if (words.some((w) => n.includes(w))) found.add(tag);
    }
  }
  return found.size ? [...found] : ['vegetar'];
}

function recipeTags(db) {
  const map = new Map();
  for (const r of db.prepare('SELECT rt.recipe_id AS id, t.name FROM recipe_tags rt JOIN tags t ON t.id = rt.tag_id').all()) {
    if (!map.has(r.id)) map.set(r.id, []);
    map.get(r.id).push(String(r.name));
  }
  return map;
}

function ingredientNames(db) {
  const map = new Map();
  for (const r of db.prepare('SELECT recipe_id AS id, name FROM recipe_ingredients').all()) {
    if (!map.has(r.id)) map.set(r.id, []);
    map.get(r.id).push(String(r.name));
  }
  return map;
}

// Recipes (with ingredients) whose detected protein tags are not on them yet.
// A recipe that already has any protein tag is left alone: the person decided.
export function tagSuggestions(db) {
  const tags = recipeTags(db);
  const ings = ingredientNames(db);
  const out = [];
  for (const r of db.prepare('SELECT id, title FROM recipes ORDER BY title COLLATE NOCASE').all()) {
    const have = tags.get(r.id) ?? [];
    const names = ings.get(r.id) ?? [];
    if (!names.length || have.some((t) => PROTEIN_TAGS.includes(t))) continue;
    if (have.length && !have.includes('middag')) continue; // snacks, sauces and the like
    out.push({ id: Number(r.id), title: String(r.title), tags: have, suggested: detectProteins(names) });
  }
  return out;
}

// Adds tags to a recipe without touching its other tags.
export function addTags(db, recipeId, names) {
  const addTag = db.prepare('INSERT INTO tags (name) VALUES (?) ON CONFLICT(name) DO NOTHING');
  const tagId = db.prepare('SELECT id FROM tags WHERE name = ?');
  const link = db.prepare('INSERT OR IGNORE INTO recipe_tags (recipe_id, tag_id) VALUES (?, ?)');
  const search = db.prepare('UPDATE recipes SET search_text = search_text || ? WHERE id = ?');
  for (const n of names.map(lower).filter((t) => PROTEIN_TAGS.includes(t))) {
    addTag.run(n);
    if (link.run(recipeId, tagId.get(n).id).changes) search.run(` ${n}`, recipeId);
  }
}

const GENERIC = new Set(['middag']);

// Recipes most like the given one: same main protein counts most, then shared tags, then similar time.
/** @param {{ exclude?: number[], limit?: number }} [opts] */
export function similarRecipes(db, recipeId, opts = {}) {
  const { exclude = [], limit = 5 } = opts;
  const tags = recipeTags(db);
  const ings = ingredientNames(db);
  const proteins = (id) => {
    const t = (tags.get(id) ?? []).filter((x) => PROTEIN_TAGS.includes(x));
    return t.length ? t : detectProteins(ings.get(id) ?? []);
  };
  const base = db.prepare('SELECT id, prep_minutes AS mins FROM recipes WHERE id = ?').get(recipeId);
  if (!base) return [];
  const baseProteins = proteins(base.id);
  const baseTags = (tags.get(base.id) ?? []).filter((t) => !GENERIC.has(t) && !PROTEIN_TAGS.includes(t));
  const skip = new Set([recipeId, ...exclude]);
  const scored = [];
  for (const r of db.prepare(`SELECT r.id, r.title, r.servings, r.prep_minutes AS prepMinutes, r.image, r.status
                              FROM recipes r WHERE r.status = 'ready'`).all()) {
    if (skip.has(r.id)) continue;
    const t = tags.get(r.id) ?? [];
    if (t.length && !t.includes('middag')) continue;
    let score = 0;
    const reasons = [];
    const sameProtein = proteins(r.id).filter((p) => baseProteins.includes(p));
    if (sameProtein.length) { score += 3; reasons.push(sameProtein[0]); }
    const shared = t.filter((x) => baseTags.includes(x));
    score += shared.length;
    reasons.push(...shared);
    if (base.mins != null && r.prepMinutes != null && Math.abs(Number(base.mins) - Number(r.prepMinutes)) <= 15) score += 1;
    if (score > 0) scored.push({ ...r, tags: t, score, reasons });
  }
  return scored.sort((a, b) => b.score - a.score || String(a.title).localeCompare(String(b.title), 'nb')).slice(0, limit);
}
