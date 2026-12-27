/** DEV-ONLY: the readiness board and the kids' Ready Keepers mission, held in memory. */
type Json = Record<string, unknown>;
type Level = 'good' | 'low' | 'out';
const ago = (d: number) => new Date(Date.now() - d * 864e5).toISOString();
const L = (good: string, low: string, out: string) => ({ good, low, out });
const item = (key: string, name: string, o: Json) => ({ key, name, group: 'core', kind: 'level', tone: 'gray', reason: 'Not checked', words: null, unit: null, asksWorking: false, takesNote: true, level: null, amount: null, working: null, target: null, note: null, checkedAt: null, by: null, photo: false, ...o }) as Json & { key: string; name: string; tone: string };
const supply = (key: string, name: string, unit: string[], target: number, o: Json = {}) => item(key, name, { group: 'supply', kind: 'count', unit, target, ...o });
let items = [
  item('medicine', 'Medicine', { kind: 'medicine', takesNote: false, tone: 'yellow', reason: 'Children’s fever medicine expires soon' }),
  item('co', 'Carbon monoxide alarms', { words: L('All tested and working', 'Some not tested', 'One failed, is missing or is too old'), tone: 'yellow', reason: 'Not tested in 5 weeks', level: 'good', checkedAt: ago(36), by: 'Ross' }),
  item('gas', 'Gas', { words: L('Half a tank or more', 'A quarter to half', 'Under a quarter'), tone: 'orange', reason: 'BMW X5 is at 18%', checkedAt: ago(0), by: 'the car' }),
  item('heat', 'Backup heat', { words: L('Works, fuel for 3 days or more', 'Works, fuel for 1 or 2 days', 'None, or doesn’t work'), tone: 'yellow', reason: 'Heater ready, but test the alarms first', level: 'good', checkedAt: ago(3), by: 'Ross' }),
  item('cash', 'Cash at home', { words: L('Enough', 'Some', 'None'), takesNote: false }),
  item('batteries', 'Batteries', { words: L('Plenty', 'A few', 'None') }),
  supply('water', 'Drinking water', ['gallon', 'gallons'], 12), supply('flashlights', 'Flashlights', ['flashlight', 'flashlights'], 4, { asksWorking: true }),
  supply('first_aid', 'First aid kits', ['kit', 'kits'], 1, { tone: 'green', reason: '1 kit', amount: 1, checkedAt: ago(2), by: 'Thomas', photo: true }),
  supply('shelf_food', 'Shelf food', ['can or box', 'cans and boxes'], 24), supply('blankets', 'Warm blankets', ['blanket', 'blankets'], 4),
];
let hidden: { key: string; name: string }[] = [];
let medicines: Json[] = [{ uuid: 'med-1', label: 'Children’s fever medicine', runsOutOn: null, expiresOn: new Date(Date.now() + 13 * 864e5).toISOString().slice(0, 10) }];
const RANK: Record<string, number> = { orange: 0, yellow: 1, gray: 2, green: 3 };
const board = () => {
  const shown = items.filter(i => !hidden.some(h => h.key === i.key)).sort((a, b) => RANK[a.tone] - RANK[b.tone]);
  return { tone: shown[0].tone, attention: shown.filter(i => RANK[i.tone] < 2).length, unchecked: shown.filter(i => i.tone === 'gray').length, items: shown, hidden, medicines };
};
function check(key: string, b: Json, by: string) {
  items = items.map(i => {
    if (i.key !== key) return i;
    if (b.same) return { ...i, checkedAt: ago(0), by };
    const usable = Number(b.working ?? b.amount), target = Number(i.target);
    const tone = b.level ? { good: 'green', low: 'yellow', out: 'orange' }[b.level as Level] : usable >= target ? 'green' : usable ? 'yellow' : 'orange';
    const reason = b.level ? (i.words as Record<string, string>)[b.level as string] : `${usable} ${(i.unit as string[])[usable === 1 ? 0 : 1]}${usable < target ? `, goal is ${target}` : ''}`;
    return { ...i, level: b.level ?? null, amount: b.amount ?? null, working: b.working ?? null, note: b.note ?? i.note, tone, reason, checkedAt: ago(0), by, photo: !!b.image };
  });
}

const ASK = [
  { key: 'water', name: 'Drinking water', kind: 'count', emoji: '💧', ask: 'How many gallons of drinking water do we have?', tip: 'One big jug is 1 gallon. Count, don’t lift the heavy ones.' },
  { key: 'flashlights', name: 'Flashlights', kind: 'count', emoji: '🔦', ask: 'How many flashlights can you find?', tip: 'Click each one on. Point it at the wall, not at anyone’s eyes.', working: 'How many light up?' },
  { key: 'batteries', name: 'Batteries', kind: 'level', emoji: '🔋', ask: 'How many spare batteries do we have?', tip: 'Look, but don’t open the packs.', words: L('Lots', 'A few', 'None') },
];
const reports: Record<string, Json> = {};
const quest = (say: string[]) => {
  const list = ASK.map(a => ({ ...a, report: reports[a.key] || null }));
  const done = list.filter(i => i.report).length;
  return { readiness: { title: 'The Ready Keepers', locked: false, opensAt: null, live: true, total: list.length, done, finished: done === list.length, items: list, say } };
};

/** undefined = not one of ours. */
export function mockReadiness(method: string, p: string, body: Json = {}): unknown {
  const kid = '/api/v1/guardian-missions/kid/readiness';
  if (p === kid) return quest(["I can't open a cupboard, Thomas. If the lights went out tonight, would we be ready? Help me find out."]);
  if (p.startsWith(`${kid}/items/`)) {
    const key = p.split('/').pop()!;
    reports[key] = { level: body.level ?? null, amount: body.amount ?? null, working: body.working ?? null, photo: !!body.image };
    check(key, body, 'Thomas');
    return quest(Object.keys(reports).length === ASK.length ? ["That's everything, Thomas! Our family knows exactly what we have, because you counted it.", "I don't get cold, you know. But I like knowing where the blankets are."] : ['Got it. One less thing to wonder about!']);
  }
  const base = '/api/v1/dashboard/readiness';
  if (!p.startsWith(base)) return undefined;
  const [, kind, id, verb] = p.slice(base.length).split('/');
  if (kind === 'items' && !id) items.push(item(`own-${items.length}`, String(body.label), { group: 'own', words: L('Ready', 'Low', 'Out') }));
  else if (kind === 'items' && verb === 'check') check(id, body, 'Ross');
  else if (kind === 'items' && method === 'DELETE') items = items.filter(i => i.key !== id);
  else if (kind === 'items' && method === 'PATCH') {
    if (body.target) items = items.map(i => (i.key === id ? { ...i, target: body.target } : i));
    if (body.hidden === true) hidden.push({ key: id, name: items.find(i => i.key === id)!.name });
    if (body.hidden === false) hidden = hidden.filter(h => h.key !== id);
  } else if (kind === 'medicines' && method === 'DELETE') medicines = medicines.filter(m => m.uuid !== id);
  else if (kind === 'medicines') medicines = [...medicines.filter(m => m.uuid !== id), { uuid: id || crypto.randomUUID(), ...body }];
  return board();
}
