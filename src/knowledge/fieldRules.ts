import { decodePack } from './genreFeed.ts';

// Build noun phrases only from locally approved vocabulary. Never display a remote prompt.
const vocabulary = {
  Science: 'astronomer naturalist ecologist scientist',
  Sports: 'mountaineer judoka goalkeeper',
  Culture:
    'novelist musician playwright essayist author illustrator artist sculptor photographer dancer journalist painter editor',
  Engineering: 'engineer',
  Food: 'salad candy pastry dessert omelette dumpling sandwich noodle sausage pizza stew curry pie pudding bread pancake beverage snack',
  Geography: 'peninsula strait hill estuary cliff plateau wetland canal',
  Landmarks: 'pyramid dam tower monastery monument fountain windmill mosque garden',
  Technology: 'app engine browser database aircraft rocket boat vehicle',
  Music: 'drum instrument guitar flute',
  Fashion: 'hat shoe skirt shirt',
};
const nouns = new Map(
  Object.entries(vocabulary).flatMap(([group, list]) => list.split(' ').map((n) => [n, group] as const)),
);
const allowedPairs = new Set(
  'computer scientist|civil engineer|electrical engineer|mechanical engineer|chemical engineer|audio engineer|mobile app|search engine|web browser|keyboard instrument|string instrument|wind instrument|percussion instrument|opera house|short story|ice cream'.split(
    '|',
  ),
);
export function fieldType(name: string) {
  if (!/^[a-z]+( [a-z]+)?$/.test(name)) return;
  if (allowedPairs.has(name))
    return name === 'opera house'
      ? 'Landmarks'
      : name === 'short story'
        ? 'Culture'
        : name === 'ice cream'
          ? 'Food'
          : nouns.get(name.split(' ')[1]!);
  if (['engineer', 'scientist', 'instrument', 'app', 'engine', 'browser'].includes(name)) return;
  return nouns.get(name);
}
export function typeName(id: string) {
  const m = /^auto\/types\/Q[1-9]\d{0,10}\/([a-z]+(?:-[a-z]+)?)$/.exec(id);
  const name = m?.[1]?.replace('-', ' ');
  return name && fieldType(name) ? name : undefined;
}
export function parseFields(raw: string, known: ReadonlySet<string>) {
  if (raw.length > 900000) throw Error('Oversized field feed');
  const data = JSON.parse(raw)?.data;
  if (!Array.isArray(data) || data.length > 200) throw Error('Invalid fields');
  const allowed = new Set(known);
  const seen = new Set<string>();
  for (const [id] of data) {
    if (typeof id !== 'string') throw Error('Invalid field');
    const name = typeName(id);
    if (!name) continue;
    if (seen.has(name)) throw Error('Repeated subject');
    seen.add(name);
    allowed.add(id);
  }
  const pack = decodePack(raw, 1, allowed, 25);
  for (const batch of pack.values()) if (batch.count < 24) throw Error('Too few verified members');
  return pack;
}
