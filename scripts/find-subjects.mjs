import { execFileSync } from 'node:child_process';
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
export function discover(key) {
  if (!Object.hasOwn(ids, key)) throw Error('Unknown source');
  const type = ids[key];
  const relationship = people.has(key)
    ? 'wdt:P31 wd:Q5; wdt:P106'
    : ['deserts', 'parks', 'falls'].includes(key)
      ? 'wdt:P31/wdt:P279*'
      : '(wdt:P31|wdt:P279)/wdt:P279*';
  const query = `SELECT DISTINCT ?item ?name ?n ?article WHERE {
  ?item ${relationship} wd:${type}; wikibase:sitelinks ?n; rdfs:label ?name.
  ?article schema:about ?item; schema:isPartOf <https://en.wikipedia.org/>.
  FILTER(lang(?name) IN ("en","mul") && ?n>=2 && ?item!=wd:${type})
} ORDER BY DESC(?n) LIMIT 5000`;
  const data = execFileSync(
    'curl',
    [
      '-fsSG',
      '--compressed',
      '--max-time',
      '48',
      '-A',
      'RarefinKnowledge/1.0 (offline trivia research)',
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
    !data.endsWith('>\n') ||
    data.includes('Exception\n')
  )
    throw Error('Incomplete response');
  mkdirSync('work/discover', { recursive: true });
  writeFileSync('work/discover/' + key + '.tsv', data);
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
