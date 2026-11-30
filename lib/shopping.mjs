// Shopping list and staples ("basisvarer").
// The list has two parts:
//  - plan items: computed live from the week's dinners, scaled to who is home. Their checked /
//    "har hjemme" state is stored per week and item key, so they follow the plan when it changes.
//  - own items: added by hand or from a staple. A running list, not tied to a week; checked items
//    stay visible for a while and are then hidden (the rows are kept for later spend tracking).
import { ValidationError } from './recipes.mjs';
import { getWeek } from './plan.mjs';
import { roundForUnit, formatNumber } from './ingredients.mjs';

export const CATEGORIES = { mat: 'Mat', hygiene: 'Hygiene', vask: 'Vask og rengjøring', annet: 'Annet' };
const CHECKED_VISIBLE_HOURS = 12;

const lower = (s) => String(s ?? '').toLocaleLowerCase('nb-NO');

// Units that are converted to a base so 400 g and 1 kg add up.
const BASE = { g: ['g', 1], kg: ['g', 1000], mg: ['g', 0.001], ml: ['ml', 1], cl: ['ml', 10], dl: ['ml', 100], l: ['ml', 1000], stk: [null, 1] };

// "Løk, finhakket" and "løk (gul)" are both "løk" on a shopping list.
export function cleanName(name) {
  const s = String(name ?? '').replace(/\([^)]*\)/g, ' ').split(',')[0].replace(/\s+/g, ' ').trim();
  return s || String(name ?? '').trim();
}

export function itemKey(name, unit) {
  const base = unit && BASE[unit] ? BASE[unit][0] : unit;
  return `${lower(cleanName(name))}|${base ?? ''}`;
}

function formatAmount(lo, hi, unit) {
  if (!(lo > 0)) return '';
  let u = unit;
  let f = 1;
  if (unit === 'g' && lo >= 1000) { u = 'kg'; f = 1000; }
  if (unit === 'ml') {
    if (lo >= 1000) { u = 'l'; f = 1000; } else if (lo >= 100) { u = 'dl'; f = 100; }
  }
  // You can't buy ¾ onion or 2¼ cans: round packages and pieces up to whole ones.
  const round = (v) => (WHOLE_UNITS.has(u) ? Math.max(1, Math.ceil(v - 0.1)) : roundForUnit(v, u));
  const a = round(lo / f);
  let s = formatNumber(a, u);
  if (hi > lo) {
    const b = round(hi / f);
    if (b > a) s += `–${formatNumber(b, u)}`;
  }
  return u ? `${s} ${u}` : s;
}

const WHOLE_UNITS = new Set([null, 'boks', 'pk', 'pose', 'glass', 'beger', 'bunt', 'potte']);

const cap = (s) => s.charAt(0).toLocaleUpperCase('nb-NO') + s.slice(1);

// Ingredients for the week's dinners, merged by name and unit and scaled to portions.
export function planItems(db, week) {
  const days = getWeek(db, week).filter((d) => d.recipe && d.servings > 0 && !d.votedOut);
  if (!days.length) return [];
  const ids = [...new Set(days.map((d) => d.recipe.id))];
  const ings = new Map(ids.map((id) => [id, []]));
  for (const i of db.prepare(`SELECT recipe_id AS rid, quantity, quantity_max AS qmax, unit, name FROM recipe_ingredients
                              WHERE recipe_id IN (${ids.map(() => '?').join(',')}) ORDER BY recipe_id, position`).all(...ids)) {
    ings.get(i.rid).push(i);
  }
  const marks = new Map(db.prepare('SELECT item_key AS k, state FROM shopping_plan_marks WHERE week = ?').all(week).map((m) => [m.k, m.state]));
  const items = new Map();
  for (const d of days) {
    const factor = d.servings / d.recipe.servings;
    for (const i of ings.get(d.recipe.id)) {
      const key = itemKey(i.name, i.unit);
      const [baseUnit, mult] = i.unit && BASE[i.unit] ? BASE[i.unit] : [i.unit, 1];
      let it = items.get(key);
      if (!it) {
        it = { key, name: cap(cleanName(i.name)), unit: baseUnit, lo: 0, hi: 0, unknown: false, recipes: [], state: marks.get(key) ?? null };
        items.set(key, it);
      }
      if (i.quantity == null) it.unknown = true;
      else {
        it.lo += i.quantity * mult * factor;
        it.hi += (i.qmax ?? i.quantity) * mult * factor;
      }
      if (!it.recipes.includes(d.recipe.title)) it.recipes.push(d.recipe.title);
    }
  }
  return [...items.values()]
    .map(({ lo, hi, unit, unknown, ...it }) => ({ ...it, amount: formatAmount(lo, hi, unit) + (unknown && lo > 0 ? ' +' : '') }))
    .sort((a, b) => a.name.localeCompare(b.name, 'nb'));
}

/** @param {string | null} state @param {number | null} [userId] */
export function setPlanMark(db, week, key, state, userId = null) {
  if (state === null) {
    db.prepare('DELETE FROM shopping_plan_marks WHERE week = ? AND item_key = ?').run(week, key);
    return;
  }
  if (!['checked', 'have'].includes(state)) throw new ValidationError('Ukjent status.');
  db.prepare(`INSERT INTO shopping_plan_marks (week, item_key, state, by_user) VALUES (?, ?, ?, ?)
              ON CONFLICT(week, item_key) DO UPDATE SET state = excluded.state, by_user = excluded.by_user, at = datetime('now')`)
    .run(week, key, state, userId);
}

// --- Own items ------------------------------------------------------------------

export function listOwnItems(db) {
  return db.prepare(`SELECT i.id, i.name, i.amount, i.staple_id AS stapleId, i.checked_at AS checkedAt, u.name AS addedBy
      FROM shopping_items i LEFT JOIN users u ON u.id = i.added_by
      WHERE i.checked_at IS NULL OR i.checked_at > datetime('now', '-${CHECKED_VISIBLE_HOURS} hours')
      ORDER BY i.checked_at IS NOT NULL, i.checked_at, i.added_at, i.id`).all().map((r) => ({ ...r, checked: !!r.checkedAt }));
}

// Adding something that is already on the list (not checked) returns the existing row.
/** @param {{ name: string, amount?: string, stapleId?: number | null, userId?: number | null }} input */
export function addItem(db, input) {
  const { name, amount = '', stapleId = null, userId = null } = input;
  const n = String(name ?? '').trim().replace(/\s+/g, ' ');
  if (!n) throw new ValidationError('Skriv inn en vare.');
  if (n.length > 100) throw new ValidationError('Varenavnet er for langt.');
  const a = String(amount ?? '').trim().slice(0, 40);
  const dup = db.prepare('SELECT id FROM shopping_items WHERE checked_at IS NULL AND lower(name) = ?').get(lower(n));
  if (dup) return dup.id;
  return Number(db.prepare('INSERT INTO shopping_items (name, amount, staple_id, added_by) VALUES (?, ?, ?, ?)')
    .run(cap(n), a, stapleId, userId).lastInsertRowid);
}

/** @param {number | null} [userId] */
export function toggleItem(db, id, userId = null) {
  const row = db.prepare('SELECT checked_at FROM shopping_items WHERE id = ?').get(id);
  if (!row) return;
  if (row.checked_at) db.prepare('UPDATE shopping_items SET checked_at = NULL, checked_by = NULL WHERE id = ?').run(id);
  else db.prepare(`UPDATE shopping_items SET checked_at = datetime('now'), checked_by = ? WHERE id = ?`).run(userId, id);
}

export function deleteItem(db, id) {
  db.prepare('DELETE FROM shopping_items WHERE id = ? AND checked_at IS NULL').run(id);
}

// --- Staples --------------------------------------------------------------------

export function listStaples(db) {
  return db.prepare(`SELECT s.id, s.name, s.category, s.essential, s.buy_on_sale AS buyOnSale,
        EXISTS (SELECT 1 FROM shopping_items i WHERE i.checked_at IS NULL AND (i.staple_id = s.id OR lower(i.name) = lower(s.name))) AS onList
      FROM staples s ORDER BY s.essential DESC, s.name COLLATE NOCASE`).all()
    .map((s) => ({ ...s, essential: !!s.essential, buyOnSale: !!s.buyOnSale, onList: !!s.onList }));
}

/** @param {{ name: string, category?: string, essential?: boolean, buyOnSale?: boolean }} input */
export function addStaple(db, input) {
  const { name, category = 'mat', essential = false, buyOnSale = false } = input;
  const n = cap(String(name ?? '').trim().replace(/\s+/g, ' '));
  if (!n) throw new ValidationError('Skriv inn en vare.');
  if (n.length > 60) throw new ValidationError('Varenavnet er for langt.');
  if (!(category in CATEGORIES)) throw new ValidationError('Ukjent kategori.');
  if (db.prepare('SELECT 1 FROM staples WHERE name = ?').get(n)) throw new ValidationError(`${n} finnes allerede.`);
  return Number(db.prepare('INSERT INTO staples (name, category, essential, buy_on_sale) VALUES (?, ?, ?, ?)')
    .run(n, category, essential ? 1 : 0, buyOnSale ? 1 : 0).lastInsertRowid);
}

export function toggleStapleFlag(db, id, flag) {
  const col = { essential: 'essential', buyOnSale: 'buy_on_sale' }[flag];
  if (!col) throw new ValidationError('Ukjent valg.');
  db.prepare(`UPDATE staples SET ${col} = 1 - ${col} WHERE id = ?`).run(id);
}

export function deleteStaple(db, id) {
  db.prepare('DELETE FROM staples WHERE id = ?').run(id);
}

/** @param {number | null} [userId] */
export function addStapleToList(db, id, userId = null) {
  const s = db.prepare('SELECT id, name FROM staples WHERE id = ?').get(id);
  if (!s) throw new ValidationError('Fant ikke varen.');
  return addItem(db, { name: s.name, stapleId: s.id, userId });
}
