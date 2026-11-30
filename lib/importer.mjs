// Imports recipe Markdown files (front matter + "## Ingredienser" / "## Fremgangsmåte" / "## Notater"),
// the format written by the photo-to-recipe step (see the import README in the project files).
import path from 'node:path';
import { createRecipe, SOURCE_KINDS } from './recipes.mjs';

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

/**
 * files: [{ name, text }] recipe Markdown files.
 * images: Map of file name (lower case) -> Buffer, matched against each recipe's `image:` file name.
 * saveImage: (Buffer) -> stored name. Recipes whose title already exists are skipped.
 * @param {{ userId?: number | null, saveImage?: (buf: Buffer) => string }} [opts]
 */
export function importRecipes(db, files, images = new Map(), opts = {}) {
  const { userId = null, saveImage = null } = opts;
  const existing = new Set(db.prepare('SELECT title FROM recipes').all().map((r) => key(r.title)));
  const results = [];
  for (const f of files) {
    let parsed;
    try {
      parsed = parseRecipeFile(f.text);
    } catch (err) {
      results.push({ file: f.name, outcome: 'error', message: String(err.message || err) });
      continue;
    }
    const title = String(parsed.input.title ?? '').trim();
    if (title && existing.has(key(title))) {
      results.push({ file: f.name, title, outcome: 'skipped', message: 'Finnes allerede' });
      continue;
    }
    let stored = null;
    let imageNote = '';
    if (parsed.image) {
      const buf = images.get(parsed.image.toLowerCase());
      if (!buf) imageNote = `Fant ikke bildet ${parsed.image}`;
      else if (saveImage) {
        try { stored = saveImage(buf); } catch (err) { imageNote = String(err.message || err); }
      }
    }
    try {
      const id = Number(createRecipe(db, parsed.input, { userId, image: stored }));
      existing.add(key(title));
      results.push({ file: f.name, title, id, outcome: 'imported', status: parsed.input.status, image: Boolean(stored), message: imageNote });
    } catch (err) {
      results.push({ file: f.name, title, outcome: 'error', message: String(err.message || err), orphanImage: stored });
    }
  }
  return results;
}
