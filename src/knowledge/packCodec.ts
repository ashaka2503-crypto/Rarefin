import { titleKey } from './titleKey.ts';

export const subjects = [
  'world/rivers',
  'mountains',
  'world/lakes',
  'discover/falls',
  'world/islands',
  'auto/fields/airports',
  'lex/bird',
  'lex/insect',
  'lex/fish',
  'lex/amphibian',
  'lex/reptile',
  'lex/snake',
  'lex/raptor',
  'lex/mammal',
  'lex/rodent',
  'lex/ocean',
] as const;
export const packLimit = 850000;
export function partition(key: string) {
  let h = 0;
  for (let i = 0; i < key.length; i++) h = (31 * h + key.charCodeAt(i)) | 0;
  return h & 3;
}
export function validName(s: string) {
  return (
    s.length >= 2 &&
    s.length <= 80 &&
    s.trim() === s &&
    /[\p{L}]/u.test(s) &&
    !/[\p{C}<>_|]/u.test(s) &&
    !/^(unknown|unnamed|unidentified|test|private|airfield|airport|lake|river|island|bird|mammal|fish|snake|reptile|insect)$/i.test(
      s,
    )
  );
}
// Each target is stored once. Sorted aliases share a prefix with the preceding row.
export function encode(rows: Map<string, string>) {
  const dictionary = [...new Set(rows.values())];
  const offsets = new Map(dictionary.map((label, i) => [label, i.toString(36)]));
  let last = '';
  const lines = [...rows.keys()].sort().map((key) => {
    let n = 0;
    while (n < key.length && key[n] === last[n] && n < 35) n++;
    if (n && /[\uD800-\uDBFF]/.test(key[n - 1]!)) n--;
    last = key;
    return n.toString(36) + key.slice(n) + '|' + offsets.get(rows.get(key)!);
  });
  return JSON.stringify([dictionary.join('\t'), lines.join('\t')]);
}
export function decode(raw: string, part: number) {
  if (!raw || raw.length > packLimit) throw Error('Invalid size');
  const data = JSON.parse(raw);
  if (!Array.isArray(data) || data.length !== 2 || !data.every((x) => typeof x === 'string'))
    throw Error('Invalid header');
  if (data[0] === '' && data[1] === '') return new Map<string, string>();
  const labels: string[] = data[0]!.split('\t');
  if (!labels.every(validName)) throw Error('Invalid names');
  const entries = new Map<string, string>();
  let last = '';
  for (const row of data[1]!.split('\t')) {
    const prefix = parseInt(row[0]!, 36);
    const [tail, offset, ...extra] = row.slice(1).split('|');
    const key = last.slice(0, prefix) + tail;
    const label = labels[parseInt(offset??"", 36)];
    if (
      !Number.isInteger(prefix) ||
      prefix > last.length ||
      !tail ||
      extra.length ||
      !offset ||
      !/^[a-z0-9]+$/.test(offset) ||
      !label ||
      key <= last ||
      key !== titleKey(key) ||
      !validName(key) ||
      partition(key) !== part ||
      entries.size >= 25000
    )
      throw Error('Invalid entry');
    entries.set(key, label);
    last = key;
  }
  return entries;
}

// Detect mixed CDN revisions and storage corruption. HTTPS supplies origin trust.
export function fingerprint(raw: string) {
  let h = 2166136261;
  for (let i = 0; i < raw.length; i++) h = Math.imul(h ^ raw.charCodeAt(i), 16777619);
  return (h >>> 0).toString(16).padStart(8, '0');
}
