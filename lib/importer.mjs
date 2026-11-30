// Imports recipe Markdown files (front matter + "## Ingredienser" / "## Fremgangsmåte" / "## Notater"),
// the format written by the photo-to-recipe step (see the import README in the project files).
import path from 'node:path';
import { createRecipe, updateRecipe, SOURCE_KINDS } from './recipes.mjs';

function unquote(v) {
  v = v.trim();
  if (v.length >= 2 && v.startsWith('"') && v.endsWith('"')) {
    try { return JSON.parse(v); } catch { return v.slice(1, -1); }
  }
  if (v.length >= 2 && v.startsWith("'") && v.endsWith("'")) return v.slice(1, -1).replace(/''/g, "'");
  return v;
}

// Small front-matter reader for the flat keys this format uses: scalars, [a, b] lists and "- item" lists.
export function parseFrontMatter(text) {
  const m = String(text).replace(/^﻿/, '').match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/);
  if (!m) return { data: {}, body: String(text) };
  const data = {};
  let listKey = null;
  for (const line of m[1].split(/\r?\n/)) {
    const item = line.match(/^\s+-\s*(.*)$/);
    if (item && listKey) { data[listKey].push(unquote(item[1])); continue; }
    const kv = line.match(/^([A-Za-z_][\w-]*):\s*(.*)$/);
    if (!kv) continue;
    const [, key, raw] = kv;
    const v = raw.trim();
    if (v === '') { data[key] = []; listKey = key; continue; }
    listKey = null;
    data[key] = v.startsWith('[') && v.endsWith(']')
      ? v.slice(1, -1).split(',').map(unquote).filter(Boolean)
      : unquote(v);
  }
  // An empty key with no list items is an empty value, not an empty list.
  for (const k of Object.keys(data)) if (Array.isArray(data[k]) && data[k].length === 0) data[k] = '';
  return { data, body: m[2] };
}

function sections(body) {
  const out = {};
  let cur = null;
  for (const line of body.split(/\r?\n/)) {
    const h = line.match(/^##\s+(.+?)\s*$/);
    if (h) { cur = h[1].toLocaleLowerCase('nb-NO'); out[cur] = []; continue; }
    if (cur) out[cur].push(line);
  }
  return out;
}

// Numbered lines start steps; other non-empty lines continue the previous step.
function stepsFrom(lines) {
  const steps = [];
  for (const raw of lines) {
    const line = raw.trim();
    if (!line) continue;
    const n = line.match(/^(?:\d+\s*[.)]|[-*•])\s*(.*)$/);
    if (n || !steps.length) steps.push(n ? n[1] : line);
    else steps[steps.length - 1] += ' ' + line;
  }
  return steps;
}

const asList = (v) => (Array.isArray(v) ? v : v ? [v] : []);

// Returns { input, image } where input is ready for createRecipe and image is the photo's file name (or null).
export function parseRecipeFile(text) {
  const { data, body } = parseFrontMatter(text);
  const sec = sections(body);
  const pick = (...names) => names.map((n) => sec[n]).find(Boolean) ?? [];
  const ingredientLines = pick('ingredienser', 'ingredients')
    .map((l) => l.trim())
    .filter(Boolean)
    .map((l) => (/^#{3,}\s/.test(l) ? l : l.replace(/^[-*•]\s*/, '')));
  const known = new Set(['ingredienser', 'ingredients', 'fremgangsmåte', 'slik gjør du', 'steps', 'notater', 'notes']);
  const notes = [pick('notater', 'notes').join('\n').trim()];
  for (const [name, lines] of Object.entries(sec)) {
    if (!known.has(name) && lines.join('').trim()) notes.push(`${name[0].toUpperCase()}${name.slice(1)}:\n${lines.join('\n').trim()}`);
  }
  const kind = String(data.source_kind || 'manual');
  const image = String(data.image || '').trim();
  return {
    input: {
      title: data.title,
      description: data.description,
      servings: data.servings,
      prepMinutes: data.prep_minutes,
      ingredientsText: ingredientLines.join('\n'),
      steps: stepsFrom(pick('fremgangsmåte', 'slik gjør du', 'steps')),
      tags: asList(data.tags),
      sourceUrl: data.source_url || '',
      sourceKind: SOURCE_KINDS.includes(kind) ? kind : 'manual',
      sourceNote: data.source_note || '',
      notes: notes.filter(Boolean).join('\n\n'),
      status: data.status === 'draft' || data.status === 'utkast' ? 'draft' : 'ready',
    },
    image: image ? path.posix.basename(image.replace(/\\/g, '/')) : null,
  };
}

const key = (s) => String(s ?? '').trim().toLocaleLowerCase('nb-NO');
export const slugOf = (fileName) => path.posix.basename(String(fileName).replace(/\\/g, '/')).replace(/\.md$/i, '').toLowerCase();

const cells = (line) => line.trim().replace(/^\||\|$/g, '').split('|').map((c) => c.trim());

// Reads a rename list: a Markdown table with "Gammel tittel" and "Ny tittel" columns and optionally a "Fil" column.
// Returns a Map from new slug and from new title (both lower case) to the old title, or null if the text is not one.
export function parseRenameTable(text) {
  const lines = String(text).split(/\r?\n/).filter((l) => l.trim().startsWith('|'));
  if (lines.length < 2) return null;
  const head = cells(lines[0]).map((c) => key(c));
  const oldCol = head.findIndex((c) => c.startsWith('gammel tittel'));
  const newCol = head.findIndex((c) => c.startsWith('ny tittel'));
  const fileCol = head.findIndex((c) => c === 'fil' || c.startsWith('fil '));
  if (oldCol < 0 || newCol < 0) return null;
  const map = new Map();
  for (const line of lines.slice(1)) {
    const c = cells(line);
    if (c.every((x) => /^:?-+:?$/.test(x) || x === '')) continue;
    const oldTitle = c[oldCol];
    if (!oldTitle) continue;
    if (c[newCol]) map.set(`title:${key(c[newCol])}`, oldTitle);
    if (fileCol >= 0 && c[fileCol]) map.set(`slug:${slugOf(c[fileCol])}`, oldTitle);
  }
  return map;
}

function findExisting(db, slug, title, renames) {
  const bySlug = db.prepare('SELECT id, image FROM recipes WHERE import_key = ?').get(slug);
  if (bySlug) return { ...bySlug, via: 'fil' };
  const all = db.prepare('SELECT id, title, image, import_key FROM recipes').all();
  // A title match must not take over a recipe that belongs to another file; the rename list says it was renamed.
  const byTitle = (t, renamed = false) => all.find((r) => key(r.title) === key(t) && (renamed || !r.import_key || r.import_key === slug));
  const oldTitle = renames.get(`slug:${slug}`) ?? renames.get(`title:${key(title)}`);
  const viaRename = oldTitle && byTitle(oldTitle, true);
  if (viaRename) return { id: viaRename.id, image: viaRename.image, via: 'omdøpt', oldTitle: viaRename.title };
  const same = title && byTitle(title);
  return same ? { id: same.id, image: same.image, via: 'tittel' } : null;
}

/**
 * files: [{ name, text }] recipe Markdown files, plus optionally a rename list (see parseRenameTable).
 * images: Map of file name (lower case) -> Buffer, matched against each recipe's `image:` file name.
 * saveImage: (Buffer) -> stored name.
 * A recipe that already exists (same file name as an earlier import, an old title from the rename list,
 * or the same title) is updated in place: same id, so plans and votes stay; an existing photo is kept.
 * @param {{ userId?: number | null, saveImage?: (buf: Buffer) => string }} [opts]
 */
export function importRecipes(db, files, images = new Map(), opts = {}) {
  const { userId = null, saveImage = null } = opts;
  const renames = new Map();
  const recipeFiles = [];
  for (const f of files) {
    const hasTitle = Boolean(parseFrontMatter(f.text).data.title);
    const table = hasTitle ? null : parseRenameTable(f.text);
    if (table) for (const [k, v] of table) renames.set(k, v);
    else recipeFiles.push(f);
  }
  const touched = new Set();
  const setKey = db.prepare('UPDATE recipes SET import_key = ? WHERE id = ?');
  const results = [];
  for (const f of recipeFiles) {
    let parsed;
    try {
      parsed = parseRecipeFile(f.text);
    } catch (err) {
      results.push({ file: f.name, outcome: 'error', message: String(err.message || err) });
      continue;
    }
    const slug = slugOf(f.name);
    const title = String(parsed.input.title ?? '').trim();
    const match = title ? findExisting(db, slug, title, renames) : null;
    if (match && touched.has(match.id)) {
      results.push({ file: f.name, title, outcome: 'error', message: 'To filer peker på samme oppskrift' });
      continue;
    }
    let stored = null;
    let imageNote = '';
    const wantImage = parsed.image && !(match && match.image);
    if (wantImage) {
      const buf = images.get(parsed.image.toLowerCase());
      if (!buf) imageNote = `Fant ikke bildet ${parsed.image}`;
      else if (saveImage) {
        try { stored = saveImage(buf); } catch (err) { imageNote = String(err.message || err); }
      }
    }
    try {
      let id;
      if (match) {
        id = match.id;
        updateRecipe(db, id, parsed.input, stored ? { image: stored } : {});
      } else {
        id = Number(createRecipe(db, parsed.input, { userId, image: stored }));
      }
      setKey.run(slug, id);
      touched.add(id);
      results.push({
        file: f.name, title, id, outcome: match ? 'updated' : 'imported', status: parsed.input.status,
        image: Boolean(stored || match?.image), message: [match?.oldTitle && match.oldTitle !== title ? `Het før «${match.oldTitle}»` : '', imageNote].filter(Boolean).join('. '),
      });
    } catch (err) {
      results.push({ file: f.name, title, outcome: 'error', message: String(err.message || err), orphanImage: stored });
    }
  }
  return results;
}
