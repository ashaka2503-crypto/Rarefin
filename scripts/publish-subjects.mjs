import { overflow } from './overflow.mjs';
import { Buffer } from 'node:buffer';
import { readFileSync, writeFileSync, renameSync, existsSync, mkdirSync } from 'node:fs';
import { proposals, parseSubjects } from '../src/knowledge/discovery.ts';
import { titleKey } from '../src/knowledge/titleKey.ts';
import { maxBytes } from '../src/knowledge/genreFeed.ts';
import { verify } from './verify-subjects.mjs';

function encode(data) {
  const raw = JSON.stringify({ release: 21, sequence: 1, data: [...data] });
  if (Buffer.byteLength(raw) > maxBytes) throw Error('Oversized feed');
  parseSubjects(raw);
  return raw;
}
export function merge(previous, rows) {
  const labels = new Map(rows.map((r) => [titleKey(r.name), r.name]).filter(([k]) => k.length >= 3));
  const prior = previous?.join('\t').split('\t') ?? [];
  for (const label of prior) labels.set(titleKey(label), label);
  if (labels.size <= prior.length) return;
  const keys = [...labels.keys()].sort();
  const pages = [];
  for (let i = 0; i < keys.length; i += 256)
    pages.push(
      keys
        .slice(i, i + 256)
        .map((k) => labels.get(k))
        .join('\t'),
    );
  return pages;
}
export function update(data, id, rows) {
  const pages = merge(data.get(id), rows);
  if (!pages) return false;
  encode(new Map(data).set(id, pages));
  data.set(id, pages);
  return true;
}
function save(path, raw) {
  writeFileSync(path + '.tmp', raw);
  renameSync(path + '.tmp', path);
}
if (import.meta.main) {
  mkdirSync('work/feed', { recursive: true });
  mkdirSync('work/discover', { recursive: true });
  const seed = process.argv.includes('--seed');
  const path = seed ? 'server/subjects-seed.json' : 'work/feed/subjects.json';
  const data = new Map();
  let topics = proposals;
  if (!seed) {
    const raw = readFileSync(existsSync(path) ? path : 'server/subjects-seed.json', 'utf8');
    parseSubjects(raw);
    for (const [id, pages] of JSON.parse(raw).data) data.set(id, pages);
    const cursor = 'work/discover/next.json';
    const i = existsSync(cursor) ? Number(readFileSync(cursor, 'utf8')) % topics.length : 0;
    save(cursor, String(i + 1));
    topics = [topics[i]];
  }
  for (const { id } of topics) {
    const rows = verify(id.slice(9), !seed, seed ? 0 : 5);
    try {
      if (update(data, id, rows)) console.log(id, rows.length);
    } catch (error) {
      if (!seed && error.message === 'Oversized feed' && data.has(id)) {
        overflow(id, data.get(id).join('\t').split('\t'), rows);
        continue;
      }
      if (!error.message.startsWith('Insufficient')) throw error;
      console.log('Held back', id);
    }
  }
  save(path, encode(data));
}
