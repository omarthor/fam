// Planning rules and the dinner generator.
// The generator only fills empty days from today on, never touches a locked week, and reports
// which rules it could not meet so the family knows which kinds of recipes to add.
import { ValidationError } from './recipes.mjs';
import { transaction } from './db.mjs';
import { addDays, weekStart, isDate, todayOslo, isVotedOut, ensureDay } from './plan.mjs';
import { averageStars } from './ratings.mjs';
import { excludedIds } from './review.mjs';

export const NO_REPEAT_DAYS = 14;   // the same dinner not again within this many days, when there are enough recipes
export const VOTED_OUT_DAYS = 60;   // a dinner voted out this recently is not suggested
export const MAX_WEEKS = 4;

const lower = (s) => String(s ?? '').toLocaleLowerCase('nb-NO').trim();

// --- Rules ----------------------------------------------------------------------

export function listRules(db) {
  return db.prepare(`SELECT id, tag, kind, per_week AS perWeek, valid_from AS validFrom, valid_to AS validTo
                     FROM plan_rules ORDER BY valid_from IS NOT NULL, valid_from, tag`).all()
    .map((r) => ({ ...r, id: Number(r.id), perWeek: Number(r.perWeek) }));
}

/** @param {{ tag: string, kind?: string, perWeek: number | string, validFrom?: string | null, validTo?: string | null }} input */
export function addRule(db, input) {
  const tag = lower(input.tag).replace(/^#/, '');
  if (!tag) throw new ValidationError('Velg en tagg.');
  const kind = input.kind === 'max' ? 'max' : 'min';
  const perWeek = Number(input.perWeek);
  if (!Number.isInteger(perWeek) || perWeek < 0 || perWeek > 7) throw new ValidationError('Antall per uke må være 0–7.');
  const from = input.validFrom || null;
  const to = input.validTo || null;
  if ((from && !isDate(from)) || (to && !isDate(to))) throw new ValidationError('Ugyldig dato.');
  if (from && to && to < from) throw new ValidationError('Til-dato er før fra-dato.');
  return Number(db.prepare('INSERT INTO plan_rules (tag, kind, per_week, valid_from, valid_to) VALUES (?, ?, ?, ?, ?)')
    .run(tag, kind, perWeek, from, to).lastInsertRowid);
}

export function deleteRule(db, id) {
  db.prepare('DELETE FROM plan_rules WHERE id = ?').run(id);
}

// Rules that touch the week starting at start.
export function rulesForWeek(rules, start) {
  const end = addDays(start, 6);
  return rules.filter((r) => (!r.validFrom || r.validFrom <= end) && (!r.validTo || r.validTo >= start));
}

// --- Generator ------------------------------------------------------------------

function candidates(db, today) {
  const tags = new Map();
  for (const r of db.prepare('SELECT rt.recipe_id AS id, t.name FROM recipe_tags rt JOIN tags t ON t.id = rt.tag_id').all()) {
    if (!tags.has(r.id)) tags.set(r.id, new Set());
    tags.get(r.id).add(lower(r.name));
  }
  // Net 👍 minus 👎 over everything planned before; dinners voted out recently are left out.
  const score = new Map();
  const votedOut = new Set();
  const since = addDays(today, -VOTED_OUT_DAYS);
  const tally = db.prepare(`SELECT v.date, v.recipe_id AS id, sum(v.vote > 0) AS up, sum(v.vote < 0) AS down
                            FROM plan_votes v GROUP BY v.date, v.recipe_id`).all();
  for (const t of tally) {
    score.set(t.id, (score.get(t.id) ?? 0) + Number(t.up) - Number(t.down));
    if (String(t.date) >= since && isVotedOut(Number(t.up), Number(t.down))) votedOut.add(t.id);
  }
  // Stars count too: 5 stars adds 4, 1 star takes 4 away (3 is neutral).
  const stars = averageStars(db);
  // Low-rated dinners waiting for review, and hidden ones, are never suggested.
  const excluded = excludedIds(db);
  return db.prepare(`SELECT id, title FROM recipes WHERE status = 'ready' ORDER BY id`).all()
    .map((r) => ({
      id: Number(r.id), title: String(r.title), tags: tags.get(r.id) ?? new Set(),
      score: (score.get(r.id) ?? 0) + (stars.has(Number(r.id)) ? (stars.get(Number(r.id)) - 3) * 2 : 0),
    }))
    .filter((r) => (r.tags.size === 0 || r.tags.has('middag')) && !votedOut.has(r.id) && !excluded.has(r.id));
}

/**
 * Fills empty days from `from` (any date in the first week) for `weeks` weeks.
 * @param {{ weeks?: number, userId?: number | null, today?: string, random?: () => number }} [opts]
 */
export function generate(db, from, opts = {}) {
  const { weeks = 1, userId = null, today = todayOslo(), random = Math.random } = opts;
  if (!isDate(from)) throw new ValidationError('Ugyldig dato.');
  const n = Number(weeks);
  if (!Number.isInteger(n) || n < 1 || n > MAX_WEEKS) throw new ValidationError(`Velg 1–${MAX_WEEKS} uker.`);
  const first = weekStart(from);
  const last = addDays(first, n * 7 - 1);
  const pool = candidates(db, today);
  const byId = new Map(pool.map((r) => [r.id, r]));
  const allRules = listRules(db);

  // Every planned date per recipe, in and around the range, so repeats are spotted both ways.
  const used = new Map();
  const markUsed = (id, date) => { if (!used.has(id)) used.set(id, []); used.get(id).push(date); };
  for (const p of db.prepare('SELECT date, recipe_id AS id FROM plan_days WHERE recipe_id IS NOT NULL AND date BETWEEN ? AND ?')
    .all(addDays(first, -NO_REPEAT_DAYS), addDays(last, NO_REPEAT_DAYS))) markUsed(Number(p.id), String(p.date));
  const gap = (id, date) => {
    const ds = used.get(id) ?? [];
    if (!ds.length) return Infinity;
    const t = new Date(`${date}T00:00:00Z`).getTime();
    return Math.min(...ds.map((d) => Math.abs(new Date(`${d}T00:00:00Z`).getTime() - t) / 864e5));
  };

  const locked = new Set(db.prepare('SELECT week FROM week_locks WHERE week BETWEEN ? AND ?').all(first, last).map((r) => String(r.week)));
  const planned = new Map(db.prepare('SELECT date, recipe_id AS id FROM plan_days WHERE date BETWEEN ? AND ?').all(first, last)
    .map((r) => [String(r.date), r.id == null ? null : Number(r.id)]));
  const tagCount = new Map(); // tag -> number of ready dinners with it, for hints
  for (const r of pool) for (const t of r.tags) tagCount.set(t, (tagCount.get(t) ?? 0) + 1);

  const save = db.prepare(`UPDATE plan_days SET recipe_id = ?, suggested = 1, updated_by = ?, updated_at = datetime('now') WHERE date = ?`);
  const report = [];

  transaction(db, () => {
    for (let w = 0; w < n; w++) {
      const start = addDays(first, w * 7);
      const rules = rulesForWeek(allRules, start);
      const entry = { week: start, locked: locked.has(start), filled: 0, empty: 0, repeats: 0, rules: [] };
      report.push(entry);
      const dates = Array.from({ length: 7 }, (_, i) => addDays(start, i));
      const has = (tag) => dates.filter((d) => planned.get(d) && byId.get(planned.get(d))?.tags.has(tag)).length;

      if (!entry.locked) {
        for (const date of dates) {
          if (date < today || planned.get(date)) continue;
          const mins = rules.filter((r) => r.kind === 'min' && has(r.tag) < r.perWeek);
          const fits = (r) => rules.every((x) => x.kind !== 'max' || !r.tags.has(x.tag) || has(x.tag) < x.perWeek);
          const ok = pool.filter(fits);
          const fresh = ok.filter((r) => gap(r.id, date) > NO_REPEAT_DAYS);
          // Prefer a dinner that meets the most unmet minimums; then liked ones; then a bit of chance.
          const rank = (list) => list
            .map((r) => ({ r, k: mins.filter((m) => r.tags.has(m.tag)).length * 100 + r.score * 10 + random() }))
            .sort((a, b) => b.k - a.k)[0]?.r;
          let pick = rank(fresh);
          if (!pick && ok.length) {
            // Too few recipes: allow a repeat, the one eaten longest ago.
            pick = ok.slice().sort((a, b) => gap(b.id, date) - gap(a.id, date) || b.score - a.score)[0];
            entry.repeats++;
          }
          if (!pick) { entry.empty++; continue; }
          ensureDay(db, date);
          save.run(pick.id, userId, date);
          planned.set(date, pick.id);
          markUsed(pick.id, date);
          entry.filled++;
        }
      }
      entry.rules = rules.map((r) => {
        const got = has(r.tag);
        const met = r.kind === 'min' ? got >= r.perWeek : got <= r.perWeek;
        return { tag: r.tag, kind: r.kind, wanted: r.perWeek, got, met, recipesWithTag: tagCount.get(r.tag) ?? 0 };
      });
    }
  });
  return report;
}

// Removes generator suggestions nobody has changed, in unlocked weeks from today on.
/** @param {{ weeks?: number, today?: string }} [opts] */
export function clearSuggestions(db, from, opts = {}) {
  const { weeks = MAX_WEEKS, today = todayOslo() } = opts;
  const first = weekStart(from);
  const last = addDays(first, weeks * 7 - 1);
  const start = today > first ? today : first;
  return Number(db.prepare(`UPDATE plan_days SET recipe_id = NULL, suggested = 0
      WHERE suggested = 1 AND date BETWEEN ? AND ?
        AND NOT EXISTS (SELECT 1 FROM week_locks l WHERE l.week = date(plan_days.date, 'weekday 0', '-6 days'))`)
    .run(start, last).changes);
}
