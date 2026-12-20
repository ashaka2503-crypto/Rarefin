import { Buffer } from 'node:buffer';
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { gzipSync, gunzipSync } from 'node:zlib';
import { clean } from './clean-label.mjs';
import { titleKey } from '../src/knowledge/titleKey.ts';
import {
  subjects,
  partition,
  encode,
  decode,
  fingerprint,
  validName,
  packLimit,
} from '../src/knowledge/packCodec.ts';

const source = process.argv.includes('--source')
  ? process.argv[process.argv.indexOf('--source') + 1]
  : null;
function owner(id) {
  if (id === 'auto/fields/airports') return 'airports.csv';
  if (id === 'lex/bird') return 'birds.zip';
  return id.startsWith('lex/') ? 'itis.zip' : 'gnis.zip';
}
if (
  source !== null &&
  (!subjects.some((id) => owner(id) === source) || process.argv.includes('--baseline'))
)
  throw Error('Invalid refresh source');
const initial = process.argv.includes('--baseline');
const out = source ? 'work/special/stage' : 'work/special-feed';
mkdirSync(out, { recursive: true });
const base = out + '/baseline.gz';
const hash = (s) => createHash('sha256').update(s).digest('hex').slice(0, 24);
const records = readFileSync('work/special/' + (initial ? 'raw' : 'fresh'), 'utf8')
  .trimEnd()
  .split('\n')
  .map((line) => JSON.parse(line));
const ids = new Map(subjects.map((id, i) => [id, i]));
const counts = subjects.map(() => 0);
const tables = subjects.map(() => new Map());
const safe = (n) => clean(n) && validName(n) && titleKey(n).length >= 3;
for (const [id, label, ...aliases] of records) {
  const i = ids.get(id);
  if (i === undefined || (source && owner(id) !== source)) throw Error('Unexpected scope');
  counts[i]++;
  if (!safe(label) || label === 'dolphin') continue;
  const table = tables[i];
  for (const name of [label, ...aliases]) {
    if (!safe(name)) continue;
    const key = titleKey(name);
    if (!validName(key)) continue;
    if (table.has(key) && table.get(key) !== label) table.set(key, null);
    else table.set(key, label);
  }
}
if (initial) {
  const keys = tables.flatMap((table, i) => [...table.keys()].map((k) => hash(i + '|' + k)));
  writeFileSync(base, gzipSync(JSON.stringify([counts, keys])));
} else {
  const [expected, keys] = JSON.parse(gunzipSync(readFileSync(base)));
  const known = new Set(keys);
  const manifest = out + '/index.json';
  const previous = existsSync(manifest)
    ? JSON.parse(readFileSync(manifest))
    : { revision: 0, packs: {} };
  const packs = { ...previous.packs };
  const staged = [];
  for (const [i, table] of tables.entries()) {
    if (source && owner(subjects[i]) !== source) continue;
    if (counts[i] < expected[i] * 0.95 || counts[i] > expected[i] * 1.25)
      throw Error('Unexpected source size ' + subjects[i]);
    const parts = [new Map(), new Map(), new Map(), new Map()];
    for (const [key, label] of table)
      if (label && !known.has(hash(i + '|' + key))) parts[partition(key)].set(key, label);
    for (const [j, part] of parts.entries()) {
      if (!part.size && !previous.packs[i + '-' + j]) continue;
      const body = encode(part);
      const id = i + '-' + j;
      if (Buffer.byteLength(body) > packLimit || decode(body, j).size !== part.size)
        throw Error('Invalid shard ' + id);
      packs[id] = [fingerprint(body), part.size];
      staged.push([out + '/' + id + '.json', body]);
    }
  }
  for (const [id, [, n]] of Object.entries(previous.packs))
    if ((packs[id]?.[1] ?? 0) < Math.min(n - 3, n * 0.9)) throw Error('Unexpected loss ' + id);
  if (JSON.stringify(previous.packs) !== JSON.stringify(packs)) {
    for (const [path, data] of staged) writeFileSync(path, data);
    writeFileSync(manifest, JSON.stringify({ revision: previous.revision + 1, packs }));
  }
  console.log(
    'Published forms',
    Object.values(packs).reduce((a, b) => a + b[1], 0),
  );
}
