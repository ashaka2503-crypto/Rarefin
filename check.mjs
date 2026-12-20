import { parseFields } from './src/knowledge/fieldRules.ts';
import { fieldIds } from './src/knowledge/fieldQuestions.ts';
import { fields } from './scripts/field-sources.mjs';
import { parseGenres } from './src/knowledge/genreDiscovery.ts';
import { manifest } from './scripts/expand-research.mjs';
import { existsSync, readFileSync } from 'node:fs';
import { parseSubjects } from './src/knowledge/discovery.ts';
import { update } from './scripts/publish-subjects.mjs';
import assert from 'node:assert/strict';
assert.deepEqual(new Set(fields.keys()), new Set(fieldIds.keys()));
if (existsSync('work/feed/fields.json')) {
  const pack = parseFields(readFileSync('work/feed/fields.json', 'utf8'), new Set(fieldIds.values()));
  console.log('Verified fields', pack.size);
}
const raw = readFileSync('work/feed/subjects.json', 'utf8');
parseSubjects(raw);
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
  console.log('Verified automatic genres', genres.length);
}
