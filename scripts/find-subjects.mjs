import { researchSources } from './research-sources.mjs';
import { request } from './research-request.mjs';
import { mkdirSync, writeFileSync } from 'node:fs';

export const ids = {
  soup: 'Q41415',
  hats: 'Q80151',
  falls: 'Q34038',
  cookies: 'Q13266',
  deserts: 'Q8514',
  parks: 'Q194195',
  chocolate: 'Q1361086',
  magic: 'Q15855449',
  pirates: 'Q10729326',
  comedy: 'Q245068',
  wrestling: 'Q13474373',
  guitar: 'Q855091',
};
const people = new Set(['magic', 'pirates', 'comedy', 'wrestling', 'guitar']);
export const fileKey = (key) => key.replaceAll('/', '-');
export function discover(key, offset = 0, cache, onFetch = () => {}) {
  const source = researchSources.get(key);
  if (!Number.isSafeInteger(offset) || offset < 0) throw Error('Bad offset');
  if (!source && !Object.hasOwn(ids, key)) throw Error('Unknown source');
  const type = ids[key];
  const relationship = people.has(key)
    ? 'wdt:P31 wd:Q5; wdt:P106'
    : ['deserts', 'parks', 'falls'].includes(key)
      ? 'wdt:P31/wdt:P279*'
      : '(wdt:P31|wdt:P279)/wdt:P279*';
  // Page entities before expanding multilingual labels. Large film genres otherwise
  // sort millions of rows and can exceed the public endpoint's time budget.
  const query = source
    ? `SELECT DISTINCT ?item ?name ?n ?article WHERE {
  { SELECT DISTINCT ?item ?n ?article WHERE {
      ${source.constraint ?? `?item ${source.pattern}.`}
      ?item wikibase:sitelinks ?n.
      ${source.filter ?? ''}
      ?article schema:about ?item; schema:isPartOf <https://en.wikipedia.org/>.
      FILTER(?n>=2)
    } ORDER BY ${key.startsWith('research/') || key.startsWith('auto/') ? 'DESC' : 'ASC'}(?n) ?item LIMIT 200 OFFSET ${offset}
  }
  OPTIONAL { ?item rdfs:label ?en. FILTER(lang(?en)="en") }
  OPTIONAL { ?item rdfs:label ?mul. FILTER(lang(?mul)="mul") }
  BIND(COALESCE(?en,?mul) AS ?name)
} ORDER BY ${key.startsWith('research/') || key.startsWith('auto/') ? 'DESC' : 'ASC'}(?n) ?item`
    : `SELECT DISTINCT ?item ?name ?n ?article WHERE {
  ?item ${relationship} wd:${type}; wikibase:sitelinks ?n; rdfs:label ?name.
  ?article schema:about ?item; schema:isPartOf <https://en.wikipedia.org/>.
  FILTER(lang(?name) IN ("en","mul") && ?n>=2 && ?item!=wd:${type})
} ORDER BY DESC(?n) LIMIT 5000`;
  const load = () => {
    const data = request(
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
      { encoding: 'utf8', maxBuffer: 4000000 },
    );
    if (
      !data.startsWith('?item\t?name\t?n\t?article\n') ||
      (!data.endsWith('>\n') && data.split('\n').length !== 2) ||
      data.includes('Exception\n')
    )
      throw Error('Incomplete response');
    onFetch();
    return data;
  };
  if (cache) return cache.page(key, query, load);
  const data = load();
  mkdirSync('work/discover', { recursive: true });
  writeFileSync('work/discover/' + fileKey(key) + '.tsv', data);
  return data;
}
if (import.meta.main)
  for (const k of process.argv.slice(2)) {
    try {
      const data = discover(k);
      console.log(
        k,
        data.split('\n').length - 2,
        data
          .split('\n')
          .slice(1, 8)
          .map((r) => r.split('\t')[1].split('"')[1])
          .join(', '),
      );
    } catch (e) {
      console.log(k, e.message.slice(0, 70));
    }
  }
