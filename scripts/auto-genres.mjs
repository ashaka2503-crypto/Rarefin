import { recordCheck, failureKind } from './research-health.mjs';
import { overflow } from './overflow.mjs';
import { Buffer } from 'node:buffer';
import { request } from './research-request.mjs';
import { existsSync, readFileSync, writeFileSync, renameSync, mkdirSync } from 'node:fs';
import {
  domains,
  genreId,
  genreName,
  minimumGenre,
  parseGenres,
} from '../src/knowledge/genreDiscovery.ts';
import { titleKey } from '../src/knowledge/titleKey.ts';
import { mediaSource, researchSources } from './research-sources.mjs';
import { verify } from './verify-subjects.mjs';
const known = new Set(
  JSON.parse(readFileSync(new URL('../server/genre-rules.json', import.meta.url))).targets.map(
    ([key]) => key,
  ),
);
const classes = { games: 'Q659563', movies: 'Q201658', bands: 'Q188451', cartoons: 'Q201658' };
const query = `SELECT DISTINCT ?class ?genre ?name ?n WHERE {
 VALUES ?class {wd:Q188451 wd:Q201658 wd:Q659563}
 ?genre wdt:P31 ?class; rdfs:label ?name; wikibase:sitelinks ?n.
 ?article schema:about ?genre; schema:isPartOf <https://en.wikipedia.org/>.
 FILTER(lang(?name)="en" && ?n>=5)
} ORDER BY DESC(?n) ?genre`;
const read = (path) => readFileSync(path, 'utf8');
function save(path, text) {
  writeFileSync(path + '.tmp', text);
  renameSync(path + '.tmp', path);
}
export function discoverGenres(text) {
  const [header, ...lines] = text.trimEnd().split('\n');
  if (header !== '?class\t?genre\t?name\t?n') throw Error('Unexpected genre columns');
  const result = new Map();
  for (const line of lines) {
    const match = line.match(
      /^<http:\/\/www\.wikidata\.org\/entity\/(Q\d+)>\t<http:\/\/www\.wikidata\.org\/entity\/(Q\d+)>\t(".*")@en\t(\d+)$/,
    );
    if (!match) throw Error('Malformed genre evidence');
    const [, type, genre, label, n] = match;
    for (const domain of domains) {
      if (classes[domain] !== type || known.has(domain + '/' + genre) || Number(n) < 5) continue;
      const name = genreName(domain, JSON.parse(label));
      if (!name) continue;
      const g = { domain, genre, name };
      result.set(genreId(g), g);
    }
  }
  return [...result.values()];
}
function candidates() {
  const path = 'work/discover/checks/genres.tsv';
  const stamp = 'work/discover/checks/genres.at';
  if (existsSync(path) && existsSync(stamp) && Date.now() - Number(read(stamp)) < 86400000)
    return discoverGenres(read(path));
  try {
    const text = request(
      [
        '-fsSG',
        '--compressed',
        '--max-time',
        '45',
        '-A',
        'RarefinKnowledge/2.0 (https://github.com/ashaka2503-crypto/Rarefin)',
        'https://query.wikidata.org/sparql',
        '-H',
        'Accept: text/tab-separated-values',
        '--data-urlencode',
        'query=' + query,
      ],
      { encoding: 'utf8' },
    );
    const list = discoverGenres(text);
    if (!domains.every((d) => list.some((g) => g.domain === d))) throw Error('Incomplete catalog');
    save(path, text);
    save(stamp, String(Date.now()));
    recordCheck('catalog/genres', 'ok');
    return list;
  } catch (e) {
    recordCheck('catalog/genres', failureKind(e));
    if (existsSync(path)) return discoverGenres(read(path));
    throw e;
  }
}
export function nextGenre(list, state) {
  const domain = domains[state.turn % domains.length];
  const options = list.filter((g) => g.domain === domain);
  if (!options.length) throw Error('Empty genre domain');
  const last = (g) => state.visits[genreId(g)] ?? 0;
  const choice =
    options.find((g) => genreId(g) === state.retry?.[domain]) ??
    options.sort((a, b) => last(a) - last(b))[0];
  if (state.retry) delete state.retry[domain];
  state.visits[genreId(choice)] = ++state.turn;
  return choice;
}
export function publishGenre(data, g, hits) {
  const old = data.find((x) => genreId(x) === genreId(g));
  const rows = new Map(old?.rows ?? []);
  const names = new Set([...rows.values()].map(titleKey));
  for (const { name, qid } of hits) {
    if (rows.size >= 400) break;
    const key = titleKey(name);
    if (rows.has(qid) || names.has(key) || key.length < 3) continue;
    names.add(key);
    rows.set(qid, name);
  }
  if (rows.size < minimumGenre || rows.size === old?.rows.length) return;
  if (!old)
    for (const item of data) {
      if (item.domain !== g.domain) continue;
      if (
        item.name.toLowerCase() === g.name.toLowerCase() ||
        item.rows.filter(([qid]) => rows.has(qid)).length >= 0.8 * Math.max(item.rows.length, rows.size)
      )
        return;
    }
  const entry = { ...g, name: old?.name ?? g.name, rows: [...rows] };
  const next = old ? data.map((x) => (x === old ? entry : x)) : [...data, entry];
  const raw = JSON.stringify({ version: 1, data: next });
  if (Buffer.byteLength(raw) > 900000) throw Error('Genre catalog full');
  parseGenres(raw);
  return raw;
}
if (import.meta.main) {
  mkdirSync('work/discover/checks', { recursive: true });
  mkdirSync('work/feed', { recursive: true });
  const path = 'work/feed/genres.json',
    cursor = 'work/discover/planner.json';
  const state = existsSync(cursor) ? JSON.parse(read(cursor)) : { turn: 0, visits: {} };
  const list = candidates();
  const retry = state.retry?.[domains[state.turn % domains.length]];
  const genre = nextGenre(list, state);
  save(cursor, JSON.stringify(state));
  const id = genreId(genre);
  const source = mediaSource(genre.domain, genre.genre);
  // Many leads say "survival horror game" without the word "video".
  if (genre.domain === 'games') source.rule = /\bgames?\b/i;
  // Some films carry the genre as their class instead of a genre property.
  if (genre.domain === 'movies') {
    source.constraint = `{ ?item ${source.pattern}. } UNION { ?item wdt:P31 wd:${genre.genre}. }`;
  }
  source.genre = genre.name;
  researchSources.set(id, source);
  let advance;
  const rows = verify(id, true, 8, (fn) => {
    advance = fn;
  });
  const data = existsSync(path) ? parseGenres(read(path)) : [];
  if (!retry && !advance && rows.length >= 12 && rows.length < minimumGenre) {
    state.retry ??= {};
    state.retry[genre.domain] = id;
    save(cursor, JSON.stringify(state));
  }
  let raw;
  try {
    raw = publishGenre(data, genre, rows);
  } catch (error) {
    if (
      (error.message !== 'Genre catalog full' && error.message !== 'Unexpected genre file') ||
      !data.some((g) => genreId(g) === id)
    )
      throw error;
  }
  if (raw) save(path, raw);
  const published = (raw ? parseGenres(raw) : data).find((x) => genreId(x) === id);
  if (published)
    overflow(
      id,
      published.rows.map(([, label]) => label),
      rows,
    );
  if (raw || data.some((g) => genreId(g) === id)) advance?.();
  console.log(
    list.length,
    'candidates',
    id,
    genre.name,
    rows.length,
    'verified',
    raw ? 'published' : 'unchanged',
  );
}
