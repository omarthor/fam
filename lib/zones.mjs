// Store zones ("avdelinger") in the order you walk a typical Norwegian grocery store,
// and a keyword map that puts an item in a zone. The longest matching keyword wins, so
// "kokosmelk" goes to tørrvarer (not meieri) and "hakkede tomater" to hermetikk (not grønt).
// A person can move an item once; that choice is remembered per item name (item_zones).
import { cleanName } from './shopping.mjs';

export const ZONES = [
  ['frukt', 'Frukt og grønt'],
  ['brod', 'Brød og bakeri'],
  ['kjott', 'Kjøtt, kylling og fisk'],
  ['palegg', 'Pålegg'],
  ['meieri', 'Meieri, ost og egg'],
  ['torr', 'Tørrvarer, hermetikk og krydder'],
  ['frys', 'Frysedisk'],
  ['drikke', 'Drikke'],
  ['snacks', 'Snacks og godteri'],
  ['husholdning', 'Vask og husholdning'],
  ['hygiene', 'Hygiene'],
  ['annet', 'Annet'],
];
export const ZONE_KEYS = ZONES.map(([k]) => k);
export const ZONE_LABELS = Object.fromEntries(ZONES);

const WORDS = {
  frukt: ['eple', 'banan', 'appelsin', 'sitron', 'lime', 'pære', 'drue', 'bær', 'jordbær', 'blåbær', 'bringebær', 'mango',
    'ananas', 'melon', 'avokado', 'kiwi', 'klementin', 'granateple', 'tomat', 'cherrytomat', 'agurk', 'paprika', 'løk', 'rødløk',
    'vårløk', 'sjalottløk', 'purre', 'hvitløk', 'ingefær', 'chili', 'gulrot', 'gulrøtter', 'potet', 'søtpotet', 'brokkoli',
    'blomkål', 'kål', 'rosenkål', 'spinat', 'salat', 'ruccola', 'isberg', 'squash', 'aubergine', 'sopp', 'sjampinjong',
    'mais', 'erter', 'sukkererter', 'asparges', 'selleri', 'stangselleri', 'pastinakk', 'rødbet', 'reddik', 'fennikel',
    'koriander', 'persille', 'basilikum', 'dill', 'gressløk', 'mynte', 'timian', 'rosmarin', 'urter', 'bønnespirer', 'edamame',
    'grønnsak'],
  brod: ['brød', 'rundstykke', 'baguette', 'ciabatta', 'tortilla', 'lefse', 'pita', 'naan', 'knekkebrød', 'polarbrød',
    'hamburgerbrød', 'pølsebrød', 'boller', 'croissant', 'wraps', 'loff'],
  kjott: ['kjøtt', 'kjøttdeig', 'karbonadedeig', 'biff', 'entrecote', 'indrefilet', 'ytrefilet', 'okse', 'storfe', 'svin',
    'nakkekotelett', 'kotelett', 'ribbe', 'bacon', 'pølse', 'chorizo', 'lam', 'lammecarre', 'kylling', 'kyllingfilet',
    'kyllinglår', 'kalkun', 'and', 'fisk', 'laks', 'torsk', 'sei', 'ørret', 'makrell', 'reker', 'scampi', 'skrei', 'hyse',
    'kveite', 'fiskekaker', 'kjøttboller', 'kjøttkaker'],
  palegg: ['skinke', 'spekeskinke', 'salami', 'leverpostei', 'postei', 'pålegg', 'kaviar', 'makrell i tomat', 'syltetøy',
    'nugatti', 'peanøttsmør', 'hummus'],
  meieri: ['melk', 'lettmelk', 'helmelk', 'fløte', 'matfløte', 'kremfløte', 'rømme', 'lettrømme', 'crème fraîche', 'creme fraiche',
    'yoghurt', 'skyr', 'kesam', 'cottage cheese', 'kremost', 'smør', 'margarin', 'egg', 'ost', 'norvegia', 'jarlsberg',
    'parmesan', 'mozzarella', 'burrata', 'feta', 'cheddar', 'brunost', 'revet ost', 'halloumi', 'mascarpone', 'ricotta',
    'gresk yoghurt', 'kulturmelk', 'juice'],
  torr: ['pasta', 'spaghetti', 'penne', 'rigatoni', 'nudler', 'ris', 'jasminris', 'basmatiris', 'couscous', 'bulgur', 'quinoa',
    'mel', 'hvetemel', 'maizena', 'sukker', 'brunt sukker', 'honning', 'sirup', 'gjær', 'bakepulver', 'natron', 'havregryn',
    'müsli', 'cornflakes', 'salt', 'pepper', 'krydder', 'paprikapulver', 'karri', 'karripasta', 'spisskummen', 'kanel',
    'oregano', 'chiliflak', 'buljong', 'kraft', 'fond', 'soyasaus', 'fiskesaus', 'østerssaus', 'sesamolje', 'olivenolje',
    'olje', 'rapsolje', 'eddik', 'balsamico', 'sennep', 'ketchup', 'majones', 'aioli', 'pesto', 'tacokrydder', 'tacosaus',
    'salsa', 'tomatpuré', 'hakkede tomater', 'knuste tomater', 'passata', 'tomatsaus', 'kokosmelk', 'kokoskrem', 'bønner',
    'kikerter', 'linser', 'mais på boks', 'tunfisk', 'hermetikk', 'nøtter', 'peanøtter', 'cashew', 'mandler', 'sesamfrø',
    'pinjekjerner', 'rosiner', 'sjokolade til baking', 'kakao', 'vaniljesukker', 'panko', 'griljermel', 'sriracha',
    'gochujang', 'sambal', 'chiliolje', 'kaffe', 'te'],
  frys: ['frossen', 'frosne', 'fryst', 'is', 'iskrem', 'pizza', 'pommes frites', 'frosne bær', 'erter frosne', 'wok-grønnsaker'],
  drikke: ['brus', 'mineralvann', 'farris', 'imsdal', 'saft', 'øl', 'vin', 'cola', 'energidrikk', 'kaffe på boks'],
  snacks: ['chips', 'potetgull', 'popcorn', 'godteri', 'sjokolade', 'kjeks', 'smågodt', 'nøttemiks', 'dip'],
  husholdning: ['oppvaskmiddel', 'oppvask', 'oppvasktabletter', 'tøyvask', 'vaskemiddel', 'skyllemiddel', 'tørkerull',
    'kjøkkenrull', 'søppelposer', 'bæreposer', 'plastfolie', 'aluminiumsfolie', 'bakepapir', 'fryseposer', 'zip',
    'rengjøring', 'rengjøringsspray', 'klut', 'svamp', 'oppvaskbørste', 'batterier', 'lyspærer', 'stearinlys', 'servietter'],
  hygiene: ['sjampo', 'shampoo', 'balsam', 'såpe', 'håndsåpe', 'dusjsåpe', 'dusjgel', 'tannkrem', 'tannbørste', 'deodorant',
    'deo', 'toalettpapir', 'dopapir', 'bind', 'tamponger', 'bleier', 'våtservietter', 'bomullspads', 'barberhøvel',
    'barbergel', 'krem', 'solkrem', 'plaster', 'paracet', 'ibux', 'hundemat', 'dyrefor', 'godbiter'],
};

const KEYS = Object.entries(WORDS).flatMap(([zone, ws]) => ws.map((w) => [w, zone]));
const lower = (s) => String(s ?? '').toLocaleLowerCase('nb-NO');

// Norwegian compounds put the key word last ("kyllingbuljong", "rødløk"), so keywords match
// anywhere in the name. Short ones (3 letters or less) must start a word, so "is" doesn't
// match "ris" or "pris".
// Returns where the keyword matches (-1 if not).
function matchAt(name, word) {
  let i = name.indexOf(word);
  if (word.length > 3) return name.lastIndexOf(word);
  while (i !== -1) {
    if (i === 0 || !/[a-zæøå]/.test(name[i - 1])) return i;
    i = name.indexOf(word, i + 1);
  }
  return -1;
}

export function zoneKey(name) {
  return lower(cleanName(name)).trim();
}

// Guess from the name; a staple's own category decides for hygiene and cleaning items.
/** @param {string | null} [stapleCategory] */
export function guessZone(name, stapleCategory = null) {
  if (stapleCategory === 'hygiene') return 'hygiene';
  if (stapleCategory === 'vask') return 'husholdning';
  const n = zoneKey(name);
  // Longest keyword wins; on a tie the one further right, since that is the compound's head
  // ("kyllingbuljong" is buljong).
  let best = null;
  for (const [w, zone] of KEYS) {
    const at = matchAt(n, w);
    if (at === -1) continue;
    if (!best || w.length > best.len || (w.length === best.len && at > best.at)) best = { len: w.length, at, zone };
  }
  return best ? best.zone : 'annet';
}

export function zoneOverrides(db) {
  return new Map(db.prepare('SELECT name_key AS k, zone FROM item_zones').all().map((r) => [String(r.k), String(r.zone)]));
}

/** @param {Map<string, string>} overrides @param {string | null} [stapleCategory] */
export function zoneFor(name, overrides, stapleCategory = null) {
  return overrides.get(zoneKey(name)) ?? guessZone(name, stapleCategory);
}

// Remembers the zone for this item name from now on, for everyone.
export function setZone(db, name, zone) {
  if (!ZONE_KEYS.includes(zone)) throw new Error('unknown zone');
  const k = zoneKey(name);
  if (!k) return;
  db.prepare(`INSERT INTO item_zones (name_key, zone) VALUES (?, ?)
              ON CONFLICT(name_key) DO UPDATE SET zone = excluded.zone`).run(k, zone);
}
