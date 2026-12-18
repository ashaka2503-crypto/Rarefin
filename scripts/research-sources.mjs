import { readFileSync } from 'node:fs';

// [scope, Wikidata class or occupation, required description in the linked article]
const people = [
  ['research/rap', 'Q2252262', /\brapper\b/i],
  ['research/vocals', 'Q177220', /\b(singer|vocalist)\b/i],
  ['research/scores', 'Q36834', /\bcomposer\b/i],
  ['research/directors', 'Q2526255', /\b(director|filmmaker)\b/i],
  ['research/animation', 'Q266569', /\banimator\b/i],
  ['research/chess', 'Q10873124', /\bchess\b/i],
  ['research/cycling', 'Q2309784', /\b(cyclist|bicycle racer)\b/i],
  ['research/gridiron', 'Q19204627', /\b(American football|NFL)\b/i],
  ['research/sculptors', 'Q1281618', /\bsculptor\b/i],
  ['world/actors', 'Q10800557', /\b(actor|actress)\b/i],
  ['world/scientists', 'Q169470', /\bphysicist\b/i],
  ['world/painters', 'Q1028181', /\bpainter\b/i],
  ['topic/poetry', 'Q49757', /\bpoet\b/i],
  ['topic/astronauts', 'Q11631', /\b(astronaut|cosmonaut)\b/i],
];
const places = [
  ['research/museums', 'Q33506', /\bmuseum\b/i],
  ['research/palaces', 'Q16560', /\bpalace\b/i],
  ['world/lakes', 'Q23397', /\blake\b/i],
  ['world/rivers', 'Q4022', /\briver\b/i],
  ['mountains', 'Q8502', /\b(mountain|peak)\b/i],
  ['topic/bridges', 'Q12280', /\bbridge\b/i],
  ['topic/castles', 'Q23413', /\bcastle\b/i],
  ['topic/volcanoes', 'Q8072', /\bvolcano\b/i],
  ['topic/airlines', 'Q46970', /\bairline\b/i],
  ['topic/stadiums', 'Q483110', /\bstadium\b/i],
  ['topic/skyscrapers', 'Q11303', /\bskyscraper\b/i],
  ['expand/caves', 'Q35509', /\b(cave|cavern)\b/i],
  ['expand/lighthouses', 'Q39715', /\blighthouse\b/i],
];
const media = {
  movies: ['wdt:P31 wd:Q11424', /\bfilm\b/i],
  games: ['wdt:P31 wd:Q7889', /\b(video game|computer game|arcade game)\b/i],
  cartoons: ['wdt:P31/wdt:P279* wd:Q581714', /\b(animat\w+|anime)\b/i],
  bands: [
    'wdt:P31 ?kind',
    /\b(band|musical group|music group|duo|trio|ensemble|singer|musician|rapper|recording artist|record producer|composer|DJ)\b/i,
  ],
};
const targets = JSON.parse(readFileSync(new URL('../server/genre-rules.json', import.meta.url))).targets;
export const researchSources = new Map();
for (const [id, qid, rule] of people)
  researchSources.set(id, { group: 'people', rule, pattern: 'wdt:P31 wd:Q5; wdt:P106 wd:' + qid });
for (const [id, qid, rule] of places)
  researchSources.set(id, { group: 'places', rule, pattern: 'wdt:P31 wd:' + qid });
for (const [scope, id] of targets) {
  const [group, genre] = scope.split('/');
  if (!/^Q\d+$/.test(genre) || !id.startsWith('gen/' + group + '/'))
    throw Error('Invalid genre mapping');
  researchSources.set(id, mediaSource(group, genre));
}
export function mediaSource(group, genre) {
  if (!Object.hasOwn(media, group) || !/^Q[1-9]\d{0,10}$/.test(genre))
    throw Error('Invalid media source');
  const [kind, rule] = media[group];
  const pattern = 'wdt:P136 wd:' + genre + '; ' + kind;
  const filter = group === 'bands' ? 'FILTER(?kind IN (wd:Q215380,wd:Q5))' : '';
  return { group, rule, pattern, filter };
}
