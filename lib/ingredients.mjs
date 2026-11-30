// Parses free-text ingredient lines ("400 g kjøttdeig", "½ ts salt", "2-3 fedd hvitløk")
// into { raw, quantity, quantityMax, unit, name }, and scales/formats quantities for display.
// The raw line is always kept, so a bad parse never loses what the person wrote.

const FRACTIONS = { '½': 0.5, '¼': 0.25, '¾': 0.75, '⅓': 1 / 3, '⅔': 2 / 3, '⅛': 0.125 };

// alias -> canonical unit. Longest aliases are matched first.
const UNIT_ALIASES = {
  g: 'g', gr: 'g', gram: 'g',
  kg: 'kg', kilo: 'kg',
  mg: 'mg',
  ml: 'ml', cl: 'cl', dl: 'dl', l: 'l', liter: 'l',
  ss: 'ss', spiseskje: 'ss', spiseskjeer: 'ss', ts: 'ts', teskje: 'ts', teskjeer: 'ts',
  krm: 'krm', klype: 'klype', klyper: 'klype',
  stk: 'stk', 'stk.': 'stk', stykk: 'stk', stykker: 'stk',
  pk: 'pk', 'pk.': 'pk', pakke: 'pk', pakker: 'pk',
  boks: 'boks', bokser: 'boks', glass: 'glass', beger: 'beger', pose: 'pose', poser: 'pose',
  fedd: 'fedd', neve: 'neve', never: 'neve', bunt: 'bunt', bunter: 'bunt',
  skive: 'skive', skiver: 'skive', kopp: 'kopp', kopper: 'kopp', potte: 'potte', potter: 'potte',
  // English, common in Instagram recipes
  tbsp: 'ss', tsp: 'ts', cup: 'kopp', cups: 'kopp',
};
const UNIT_KEYS = Object.keys(UNIT_ALIASES).sort((a, b) => b.length - a.length);
export const UNITS = [...new Set(Object.values(UNIT_ALIASES))];

const NUM = String.raw`\d+\s+\d+/\d+|\d+/\d+|\d+(?:[.,]\d+)?`;
const QTY_RE = new RegExp(String.raw`^(${NUM})(?:\s*[-–]\s*(${NUM}))?`);

function toNumber(s) {
  s = s.trim();
  const mixed = s.match(/^(\d+)\s+(\d+)\/(\d+)$/);
  if (mixed) return Number(mixed[1]) + Number(mixed[2]) / Number(mixed[3]);
  const frac = s.match(/^(\d+)\/(\d+)$/);
  if (frac) return Number(frac[2]) === 0 ? NaN : Number(frac[1]) / Number(frac[2]);
  return Number(s.replace(',', '.'));
}

export function parseIngredient(line) {
  const raw = String(line ?? '').trim().replace(/\s+/g, ' ');
  // Turn unicode fractions into " n/d" so "1½" reads as "1 1/2".
  let rest = raw
    .replace(/^[-*•·]\s*/, '')
    .replace(/(\d?)([½¼¾⅓⅔⅛])/g, (_, d, f) => {
      const v = FRACTIONS[f];
      const n = v === 1 / 3 ? '1/3' : v === 2 / 3 ? '2/3' : `${v * 8}/8`;
      return d ? `${d} ${n}` : n;
    })
    .replace(/^ca\.?\s+/i, '');

  let quantity = null;
  let quantityMax = null;
  let unit = null;

  const q = rest.match(QTY_RE);
  if (q) {
    const a = toNumber(q[1]);
    const b = q[2] ? toNumber(q[2]) : null;
    if (Number.isFinite(a) && a > 0) {
      quantity = a;
      quantityMax = b && Number.isFinite(b) && b > a ? b : null;
      rest = rest.slice(q[0].length).trim();
      const lower = rest.toLowerCase();
      for (const key of UNIT_KEYS) {
        if (lower.startsWith(key)) {
          const after = rest.charAt(key.length);
          if (after === '' || /[\s.,)]/.test(after)) {
            unit = UNIT_ALIASES[key];
            rest = rest.slice(key.length).replace(/^\.\s*|^\s+/, '').trim();
            break;
          }
        }
      }
    }
  }

  const name = rest.replace(/^av\s+/i, '').trim() || raw;
  return { raw, quantity, quantityMax, unit, name };
}

// A heading line ("### Saus", "Saus:") starts a section; it is not an ingredient.
export function sectionHeading(line) {
  const md = line.match(/^#+\s*(.+?)\s*$/);
  if (md) return md[1];
  const colon = line.match(/^([^\d\-*•·½¼¾⅓⅔⅛].{0,50}):$/);
  return colon ? colon[1].trim() : null;
}

export function parseIngredientLines(text) {
  let section = null;
  const out = [];
  for (const line of String(text ?? '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean)) {
    const h = sectionHeading(line);
    if (h) { section = h; continue; }
    out.push({ ...parseIngredient(line), section });
  }
  return out;
}

// Turns parsed ingredients back into the text the form edits ("Saus:" headings + raw lines).
export function ingredientsToText(ingredients) {
  const lines = [];
  let section = null;
  for (const i of ingredients) {
    if ((i.section ?? null) !== section) {
      section = i.section ?? null;
      if (section) lines.push(`${section}:`);
    }
    lines.push(i.raw);
  }
  return lines.join('\n');
}

// --- Scaling and formatting -------------------------------------------------

const FRACTION_UNITS = new Set(['ss', 'ts', 'krm', 'kopp', 'stk', 'boks', 'glass', 'beger', 'pose',
  'pk', 'fedd', 'neve', 'bunt', 'skive', 'klype', 'potte', null]);
const QUARTER_GLYPH = { 0.25: '¼', 0.5: '½', 0.75: '¾' };

const comma = (n) => String(n).replace('.', ',');

// Rounds a scaled amount to something you can actually measure in a kitchen.
export function roundForUnit(value, unit) {
  if (!(value > 0)) return 0;
  if (unit === 'g' || unit === 'ml' || unit === 'mg') {
    if (value < 10) return Math.max(1, Math.round(value));
    if (value < 100) return Math.round(value / 5) * 5;
    if (value < 1000) return Math.round(value / 10) * 10;
    return Math.round(value / 50) * 50;
  }
  if (unit === 'fedd') return Math.max(1, Math.ceil(value - 0.25)); // nobody uses half a garlic clove
  if (FRACTION_UNITS.has(unit)) {
    const step = value < 3 ? 0.25 : value < 10 ? 0.5 : 1;
    return Math.max(0.25, Math.round(value / step) * step);
  }
  // kg, l, dl, cl and anything else: one decimal
  return Math.max(0.1, Math.round(value * 10) / 10);
}

export function formatNumber(value, unit) {
  if (FRACTION_UNITS.has(unit)) {
    const whole = Math.floor(value);
    const frac = Math.round((value - whole) * 100) / 100;
    const glyph = QUARTER_GLYPH[frac];
    if (glyph) return whole ? `${whole}${glyph}` : glyph;
  }
  return comma(Math.round(value * 100) / 100);
}

export function formatIngredient(ing, factor = 1) {
  if (ing.quantity == null) return { amount: '', name: ing.name };
  const lo = roundForUnit(ing.quantity * factor, ing.unit);
  let amount = formatNumber(lo, ing.unit);
  if (ing.quantityMax != null) {
    const hi = roundForUnit(ing.quantityMax * factor, ing.unit);
    if (hi > lo) amount += `–${formatNumber(hi, ing.unit)}`;
  }
  if (ing.unit) amount += ` ${ing.unit}`;
  return { amount, name: ing.name };
}
