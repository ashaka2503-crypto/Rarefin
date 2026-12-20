import { overflow } from './overflow.mjs';
import { Buffer } from 'node:buffer';
import { partition, partitions } from '../src/knowledge/checkResearch.ts';
import { existsSync, readFileSync, writeFileSync, renameSync, mkdirSync } from 'node:fs';
import { researchSources } from './research-sources.mjs';
import { verify } from './verify-subjects.mjs';
import { parseResearch } from '../src/knowledge/research.ts';
import { maxBytes } from '../src/knowledge/genreFeed.ts';
import { merge } from './publish-subjects.mjs';

const allowed = new Set(researchSources.keys());
export function researchBatch(round) {
  const groups = Map.groupBy([...researchSources], ([, s]) => s.group);
  return [...groups.values()].map((list) => list[round % list.length][0]);
}
function save(path, raw) {
  writeFileSync(path + '.tmp', raw);
  renameSync(path + '.tmp', path);
}
export function extend(data, id, rows) {
  if (!allowed.has(id)) throw Error('Unapproved research');
  const next = merge(data.get(id), rows);
  if (!next) return 0;
  const candidate = new Map(data);
  candidate.set(id, next);
  const raw = JSON.stringify({ release: 23, sequence: 1, data: [...candidate] });
  if (Buffer.byteLength(raw) > maxBytes) throw Error('Research feed full');
  try {
    parseResearch(raw, allowed);
  } catch (e) {
    if (e.message.startsWith('Insufficient evidence')) return 0;
    throw e;
  }
  const added = next.join('\t').split('\t').length - (data.get(id)?.join('\t').split('\t').length ?? 0);
  data.set(id, next);
  return added;
}
const path = (i) => 'work/feed/research-' + i + '.json';
export function manifest() {
  return Array.from({ length: partitions }, (_, i) => {
    if (!existsSync(path(i))) return 0;
    const pack = parseResearch(readFileSync(path(i), 'utf8'), allowed);
    let total = 0;
    for (const [id, batch] of pack) {
      if (partition(id) !== i) throw Error('Incorrect partition');
      total += batch.count;
    }
    return total;
  });
}
export function publish(id, rows) {
  const file = path(partition(id));
  const data = new Map();
  if (existsSync(file)) {
    const raw = readFileSync(file, 'utf8');
    parseResearch(raw, allowed);
    for (const [key, pages] of JSON.parse(raw).data) data.set(key, pages);
  }
  let added;
  try {
    added = extend(data, id, rows);
  } catch (error) {
    if (error.message !== 'Research feed full' || !data.has(id)) throw error;
    overflow(id, data.get(id).join('\t').split('\t'), rows);
    return { added: 0, published: true };
  }
  if (added) {
    save(file, JSON.stringify({ release: 23, sequence: 1, data: [...data] }));
    save('work/feed/research.json', JSON.stringify(manifest()));
  }
  return { added, published: data.has(id) };
}
if (import.meta.main) {
  mkdirSync('work/feed', { recursive: true });
  mkdirSync('work/discover', { recursive: true });
  const cursor = 'work/discover/round.json';
  const round = existsSync(cursor) ? Number(readFileSync(cursor)) : 0;
  save(cursor, String(round + 1));
  const tasks = researchBatch(round);
  let errors = 0;
  for (const id of tasks) {
    try {
      let advance;
      const rows = verify(id, true, 5, (fn) => {
        advance = fn;
      });
      const { added, published } = publish(id, rows);
      if (published || !id.startsWith('research/')) advance?.();
      console.log(id, rows.length, 'verified,', added, 'added');
    } catch (error) {
      console.error('Held', id, error.message.split('\n')[0].slice(0, 100));
      errors++;
    }
  }
  if (errors === tasks.length) throw Error('All research sources unavailable');
}
