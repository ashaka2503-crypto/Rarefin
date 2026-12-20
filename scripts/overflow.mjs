// Only create a shard when a published casual subject exceeds its primary feed.
import { Buffer } from 'node:buffer';
import { existsSync, readFileSync, writeFileSync, renameSync } from 'node:fs';
import { partition, partitions } from '../src/knowledge/checkResearch.ts';
import { decodePack, maxBytes } from '../src/knowledge/genreFeed.ts';
import { titleKey } from '../src/knowledge/titleKey.ts';

const file = (i) => 'work/feed/extra-' + i + '.json';
const read = (p) => readFileSync(p, 'utf8');
const save = (path, data) => {
  writeFileSync(path + '.tmp', data);
  renameSync(path + '.tmp', path);
};
export function extraCounts(allowed) {
  return Array.from({ length: partitions }, (_, i) => {
    if (!existsSync(file(i))) return 0;
    const pack = decodePack(read(file(i)), 1, allowed, 26);
    let count = 0;
    for (const [id, batch] of pack) {
      if (partition(id) !== i) throw Error('Wrong extra partition');
      count += batch.count;
    }
    return count;
  });
}
export function overflow(id, primary, rows) {
  const main = new Set(primary.map(titleKey));
  if (!main.size) return;
  const additions = rows.filter((r) => !main.has(titleKey(r.name)) && titleKey(r.name).length >= 3);
  if (!additions.length) return;
  const path = file(partition(id));
  const data = existsSync(path) ? new Map(JSON.parse(read(path)).data) : new Map();
  const old = data.get(id)?.join('\t').split('\t') ?? [];
  const labels = new Map(old.map((n) => [titleKey(n), n]));
  for (const { name } of additions) if (!labels.has(titleKey(name))) labels.set(titleKey(name), name);
  if (labels.size === old.length) return;
  const sorted = [...labels.keys()].sort().map((k) => labels.get(k)),
    pages = [];
  for (let i = 0; i < sorted.length; i += 256) pages.push(sorted.slice(i, i + 256).join('\t'));
  data.set(id, pages);
  const raw = JSON.stringify({ release: 26, sequence: 1, data: [...data] });
  if (Buffer.byteLength(raw) > maxBytes) throw Error('Extra partition full');
  decodePack(raw, 1, new Set(data.keys()), 26);
  save(path, raw);
}
