import { extraCounts } from './scripts/overflow.mjs';
import { researchSources } from './scripts/research-sources.mjs';
import { parseFields } from './src/knowledge/fieldRules.ts';
import { fieldIds } from './src/knowledge/fieldQuestions.ts';
import { fields } from './scripts/field-sources.mjs';
import { genreId, parseGenres } from './src/knowledge/genreDiscovery.ts';
import { manifest } from './scripts/expand-research.mjs';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { parseSubjects } from './src/knowledge/discovery.ts';
import { update } from './scripts/publish-subjects.mjs';
import assert from 'node:assert/strict';
const allowed = new Set(researchSources.keys());
assert.deepEqual(new Set(fields.keys()), new Set(fieldIds.keys()));
if (existsSync('work/feed/fields.json')) {
  const pack = parseFields(readFileSync('work/feed/fields.json', 'utf8'), new Set(fieldIds.values()));
  for (const id of pack.keys()) allowed.add(id);
  console.log('Verified fields', pack.size);
}
const raw = readFileSync('work/feed/subjects.json', 'utf8');
for (const id of parseSubjects(raw).keys()) allowed.add(id);
const entries = new Map(JSON.parse(raw).data);
assert.equal(update(entries, entries.keys().next().value, []), false);
assert.throws(() => parseSubjects('{"release":21,"sequence":1,"data":[]}'));
console.log('Validated', entries.size, 'casual subjects');

if (existsSync('work/feed/research.json')) {
  const sizes = manifest();
  assert.deepEqual(JSON.parse(readFileSync('work/feed/research.json')), sizes);
  console.log(
    'Verified research labels',
    sizes.reduce((a, b) => a + b, 0),
  );
}

if (existsSync('work/feed/genres.json')) {
  const genres = parseGenres(readFileSync('work/feed/genres.json', 'utf8'));
  for (const g of genres) allowed.add(genreId(g));
  console.log('Verified automatic genres', genres.length);
}

const counts = extraCounts(allowed);
const index = 'work/feed/extra.json';
if (process.argv.includes('--index')) writeFileSync(index, JSON.stringify(counts));
if (counts.some(Boolean) || existsSync(index)) assert.deepEqual(JSON.parse(readFileSync(index)), counts);
