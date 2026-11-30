// Shopping list and staples ("basisvarer").
// The list has two parts:
//  - plan items: computed live from the week's dinners, scaled to who is home. Their checked /
//    "har hjemme" state is stored per week and item key, so they follow the plan when it changes.
//  - own items: added by hand or from a staple, on one week's list: this week's, or the next open
//    week's once this week is locked. Unbought items from earlier weeks carry over to this week.
//    Checked items stay visible for a while and are then hidden (rows kept for spend tracking).
import { ValidationError } from './recipes.mjs';
import { getWeek, weekStart, addDays, todayOslo } from './plan.mjs';
import { roundForUnit, formatNumber, parseIngredient } from './ingredients.mjs';

export const CATEGORIES = { mat: 'Mat', hygiene: 'Hygiene', vask: 'Vask og rengjøring', annet: 'Annet' };
const CHECKED_VISIBLE_HOURS = 12;

const lower = (s) => String(s ?? '').toLocaleLowerCase('nb-NO');

// "Løk, finhakket" and "løk (gul)" are both "løk" on a shopping list.
export function cleanName(name) {
  const s = String(name ?? '').replace(/\([^)]*\)/g, ' ').split(',')[0].replace(/\s+/g, ' ').trim();
  return s || String(name ?? '').trim();
}

// --- Name normalisation -------------------------------------------------------------
// Recipes say the same thing many ways: "finhakket hvitløk", "fersk ingefær", "gul løk",
// "kyllingfileter", "røde chili". The shopping list cares about what you buy, so prep words,
// size words and plural forms go. Things that are different products stay apart
// ("tørket persille", "malt ingefær", "ristet løk", "sitronsaft").
const PREFIXES = ['hel', 'hele', 'finhakket', 'grovhakket', 'hakket', 'finrevet', 'revet', 'presset', 'knust', 'fersk', 'ferske', 'frisk',
  'friske', 'stor', 'store', 'stort', 'liten', 'lite', 'små', 'middels', 'moden', 'modne', 'varm', 'varmt', 'kald', 'kaldt',
  'kokt', 'kokte'];
const SUFFIXES = [' i terninger', ' i skiver', ' i strimler', ' i biter', ' uten skinn', ' uten bein', ' uten stein',
  ' med blader', ' til pynt', ' til servering', ' til steking'];
const ADJECTIVES = { røde: 'rød', grønne: 'grønn', gule: 'gul', hele: 'hel', søte: 'søt' };
const SYNONYMS = {
  'gul løk': 'løk', 'fetaost': 'feta', 'basilikumblader': 'basilikum', 'gulrøtter': 'gulrot', 'kyllingfileter': 'kyllingfilet',
  'torskefileter': 'torskefilet', 'laksefileter': 'laksefilet', 'avokadoer': 'avokado', 'sitroner': 'sitron',
  'poteter': 'potet', 'søtpoteter': 'søtpotet', 'tomater': 'tomat', 'naanbrød': 'naan', 'mozzarellakule': 'mozzarella',
  'vårløker': 'vårløk', 'paprikaer': 'paprika', 'eggeplommer': 'eggeplomme', 'agurker': 'agurk',
  'løker': 'løk', 'chilier': 'chili', 'egget': 'egg',
};
// Never shopped for.
const SKIP = new Set(['vann', 'nudelvann', 'pastavann', 'kokevann', 'kraft fra kjelen', 'isbiter', 'is til servering']);

export function normName(name) {
  let n = lower(cleanName(name)).replace(/\s+/g, ' ').trim();
  for (const suf of SUFFIXES) if (n.endsWith(suf)) n = n.slice(0, -suf.length).trim();
  let changed = true;
  while (changed) {
    changed = false;
    for (const p of PREFIXES) {
      if (n.startsWith(`${p} `) && n.length > p.length + 1) { n = n.slice(p.length + 1); changed = true; }
    }
  }
  n = n.split(' ').map((w) => ADJECTIVES[w] ?? w).join(' ');
  return SYNONYMS[n] ?? n;
}

export const isSkipped = (name) => SKIP.has(normName(name));

// Kept for callers that marked items by name and unit; the unit no longer splits an item.
export function itemKey(name, _unit = null) {
  return normName(name);
}

// --- Amounts ---------------------------------------------------------------------------
// Each unit family adds up on its own: mass (g), volume (ml, spoons included), pieces (stk or
// no unit); everything else (boks, pk, fedd, neve …) per unit. A row then shows each family,
// e.g. "Hakkede tomater · 2 boks + 400 g".
const FAMILY = {
  g: ['g', 1], kg: ['g', 1000], mg: ['g', 0.001],
  ml: ['ml', 1], cl: ['ml', 10], dl: ['ml', 100], l: ['ml', 1000], ss: ['ml', 15], ts: ['ml', 5], krm: ['ml', 1],
  stk: ['', 1],
};
const WHOLE_UNITS = new Set(['', 'boks', 'pk', 'pose', 'glass', 'beger', 'bunt', 'potte']);

function formatPart(lo, hi, unit, spoonsOnly) {
  if (!(lo > 0)) return '';
  let u = unit;
  let f = 1;
  if (unit === 'g' && lo >= 1000) { u = 'kg'; f = 1000; }
  if (unit === 'ml') {
    if (spoonsOnly) { if (lo >= 15) { u = 'ss'; f = 15; } else { u = 'ts'; f = 5; } }
    else if (lo >= 1000) { u = 'l'; f = 1000; } else if (lo >= 100) { u = 'dl'; f = 100; }
  }
  // You can't buy ¾ onion or 2¼ cans: round packages and pieces up to whole ones.
  const round = (v) => (WHOLE_UNITS.has(u) ? Math.max(1, Math.ceil(v - 0.1)) : roundForUnit(v, u));
  const a = round(lo / f);
  let s = formatNumber(a, u || null);
  if (hi > lo) {
    const b = round(hi / f);
    if (b > a) s += `–${formatNumber(b, u || null)}`;
  }
  return u ? `${s} ${u}` : s;
}

// Parts are shown in the order the recipes first mention them.
function formatAmounts(parts, unknown) {
  const out = [...parts].map(([k, p]) => formatPart(p.lo, p.hi, k, p.spoonsOnly)).filter(Boolean);
  return out.join(' + ') + (unknown && out.length ? ' +' : '');
}

const cap = (s) => s.charAt(0).toLocaleUpperCase('nb-NO') + s.slice(1);

// "kyllingfileter" and "kyllingfilet" in the same week are one item; only merges into a
// form that is actually there, so a guess never invents a word.
function singularOf(key, keys) {
  for (const cut of ['er', 'r', 'e']) {
    if (key.endsWith(cut) && keys.has(key.slice(0, -cut.length))) return key.slice(0, -cut.length);
  }
  return null;
}

// Ingredients for the week's dinners, merged by item and scaled to portions.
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
      const key = normName(i.name);
      if (!key || SKIP.has(key)) continue;
      let it = items.get(key);
      if (!it) { it = { key, parts: new Map(), unknown: false, recipes: [] }; items.set(key, it); }
      if (i.quantity == null) it.unknown = true;
      else {
        const [fam, mult] = i.unit && FAMILY[i.unit] ? FAMILY[i.unit] : [i.unit ?? '', 1];
        const part = it.parts.get(fam) ?? { lo: 0, hi: 0, spoonsOnly: true };
        part.lo += i.quantity * mult * factor;
        part.hi += (i.qmax ?? i.quantity) * mult * factor;
        if (fam === 'ml' && !['ss', 'ts', 'krm'].includes(i.unit)) part.spoonsOnly = false;
        it.parts.set(fam, part);
      }
      if (!it.recipes.includes(d.recipe.title)) it.recipes.push(d.recipe.title);
    }
  }
  // Plural into singular when both are on the list.
  const keys = new Set(items.keys());
  for (const k of [...items.keys()]) {
    const one = singularOf(k, keys);
    if (!one) continue;
    const from = items.get(k);
    const to = items.get(one);
    for (const [fam, p] of from.parts) {
      const q = to.parts.get(fam) ?? { lo: 0, hi: 0, spoonsOnly: true };
      q.lo += p.lo; q.hi += p.hi; q.spoonsOnly = q.spoonsOnly && p.spoonsOnly;
      to.parts.set(fam, q);
    }
    to.unknown ||= from.unknown;
    for (const r of from.recipes) if (!to.recipes.includes(r)) to.recipes.push(r);
    items.delete(k);
  }
  return [...items.values()]
    .map((it) => ({
      key: it.key,
      name: cap(it.key),
      amount: formatAmounts(it.parts, it.unknown),
      recipes: it.recipes,
      state: marks.get(it.key) ?? null,
    }))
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

// Which week's list a new item goes on: the asked week (never one before this week), or the
// first week after it that is not locked, since a locked week is already shopped.
/** @param {string | null} [week] */
export function targetWeek(db, week = null, today = todayOslo()) {
  const now = weekStart(today);
  let w = week ? weekStart(week) : now;
  if (w < now) w = now;
  const locked = db.prepare('SELECT 1 FROM week_locks WHERE week = ?');
  for (let i = 0; i < 52 && locked.get(w); i++) w = addDays(w, 7);
  return w;
}

// Own items on a week's list. This week's list also has what was not bought in earlier weeks.
/** @param {string | null} [week] */
export function listOwnItems(db, week = null, today = todayOslo()) {
  const now = weekStart(today);
  const w = week ? weekStart(week) : now;
  return db.prepare(`SELECT i.id, i.name, i.amount, i.week, i.staple_id AS stapleId, i.checked_at AS checkedAt,
        coalesce((SELECT group_concat(name, ', ') FROM (SELECT u.name FROM shopping_item_people p JOIN users u ON u.id = p.user_id
                  WHERE p.item_id = i.id ORDER BY p.at, p.rowid)), u.name) AS addedBy
      FROM shopping_items i LEFT JOIN users u ON u.id = i.added_by
      WHERE (i.week = ? OR (? = ? AND i.week < ? AND i.checked_at IS NULL))
        AND (i.checked_at IS NULL OR i.checked_at > datetime('now', '-${CHECKED_VISIBLE_HOURS} hours'))
      ORDER BY i.checked_at IS NOT NULL, i.checked_at, i.added_at, i.id`).all(w, w, now, now)
    .map((r) => ({ ...r, checked: !!r.checkedAt }));
}

// An amount as unit families; no amount counts as 1 (one kiwi). Unknown units ("klase") keep
// their own word, and text that isn't an amount at all is kept as it is.
function amountParts(text) {
  const parts = new Map();
  const other = [];
  const s = String(text ?? '').trim();
  if (!s) { parts.set('', { lo: 1, hi: 1, spoonsOnly: false }); return { parts, other }; }
  for (const piece of s.split(/\s*\+\s*/).filter(Boolean)) {
    const p = parseIngredient(`${piece} x`);
    const word = p.name.replace(/\s*x$/, '').trim().toLocaleLowerCase('nb-NO');
    if (p.quantity == null || word.includes(' ')) { other.push(piece); continue; }
    const [fam, mult] = p.unit && FAMILY[p.unit] ? FAMILY[p.unit] : [p.unit ?? word, 1];
    const cur = parts.get(fam) ?? { lo: 0, hi: 0, spoonsOnly: true };
    cur.lo += p.quantity * mult;
    cur.hi += (p.quantityMax ?? p.quantity) * mult;
    if (fam !== 'ml' || !['ss', 'ts', 'krm'].includes(p.unit)) cur.spoonsOnly = false;
    parts.set(fam, cur);
  }
  return { parts, other };
}

// "" + "3" = "4"; "500 g" + "1 kg" = "1,5 kg"; "1 klase" + "" = "1 klase + 1".
export function mergeAmounts(a, b) {
  const A = amountParts(a);
  const B = amountParts(b);
  for (const [k, v] of B.parts) {
    const c = A.parts.get(k);
    if (c) { c.lo += v.lo; c.hi += v.hi; c.spoonsOnly = c.spoonsOnly && v.spoonsOnly; } else A.parts.set(k, { ...v });
  }
  return [formatAmounts(A.parts, false), ...A.other, ...B.other.filter((o) => !A.other.includes(o))].filter(Boolean).join(' + ');
}

// "3 kiwi" typed in the name field means 3 of "kiwi".
function splitLeadingAmount(name) {
  if (!/^\d+(?:[.,]\d+)?(?:\s*[-–]\s*\d+)?\s/.test(name)) return { name, amount: '' };
  const p = parseIngredient(name);
  if (p.quantity == null || !p.name || p.name === p.raw) return { name, amount: '' };
  return { name: p.name, amount: name.slice(0, name.length - p.name.length).trim() };
}

// Adding something already on that week's list adds the amounts together and remembers who
// added it; it returns the existing row.
/** @param {{ name: string, amount?: string, stapleId?: number | null, userId?: number | null, week?: string | null, today?: string }} input */
export function addItem(db, input) {
  const { stapleId = null, userId = null, today = todayOslo() } = input;
  let n = String(input.name ?? '').trim().replace(/\s+/g, ' ');
  if (!n) throw new ValidationError('Skriv inn en vare.');
  if (n.length > 100) throw new ValidationError('Varenavnet er for langt.');
  let a = String(input.amount ?? '').trim().slice(0, 40);
  if (!a) ({ name: n, amount: a } = splitLeadingAmount(n));
  const week = targetWeek(db, input.week ?? null, today);
  const now = weekStart(today);
  const key = normName(n);
  const dup = db.prepare(`SELECT id, name, amount FROM shopping_items
                          WHERE checked_at IS NULL AND (week = ? OR (? = ? AND week < ?)) ORDER BY id`)
    .all(week, week, now, now).find((r) => normName(r.name) === key);
  let id;
  if (dup) {
    id = Number(dup.id);
    db.prepare('UPDATE shopping_items SET amount = ?, week = ? WHERE id = ?').run(mergeAmounts(dup.amount, a).slice(0, 80), week, id);
  } else {
    id = Number(db.prepare('INSERT INTO shopping_items (name, amount, staple_id, added_by, week) VALUES (?, ?, ?, ?, ?)')
      .run(cap(n), a, stapleId, userId, week).lastInsertRowid);
  }
  if (userId != null) db.prepare('INSERT OR IGNORE INTO shopping_item_people (item_id, user_id) VALUES (?, ?)').run(id, userId);
  return id;
}

/** @param {number | null} [userId] */
export function toggleItem(db, id, userId = null) {
  const row = db.prepare('SELECT checked_at FROM shopping_items WHERE id = ?').get(id);
  if (!row) return;
  if (row.checked_at) db.prepare('UPDATE shopping_items SET checked_at = NULL, checked_by = NULL WHERE id = ?').run(id);
  else db.prepare(`UPDATE shopping_items SET checked_at = datetime('now'), checked_by = ? WHERE id = ?`).run(userId, id);
}

/** @param {number | null} [userId] */
export function setItemChecked(db, id, checked, userId = null) {
  if (checked) db.prepare(`UPDATE shopping_items SET checked_at = datetime('now'), checked_by = ? WHERE id = ? AND checked_at IS NULL`).run(userId, id);
  else db.prepare('UPDATE shopping_items SET checked_at = NULL, checked_by = NULL WHERE id = ?').run(id);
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
