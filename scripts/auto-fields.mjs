import { recordCheck, failureKind } from './research-health.mjs';
import { overflow } from './overflow.mjs';
import { request } from './research-request.mjs';
import { existsSync, readFileSync, writeFileSync, renameSync, mkdirSync } from 'node:fs';
import { Buffer } from 'node:buffer';
import { fields } from './field-sources.mjs';
import { researchSources } from './research-sources.mjs';
import { verify } from './verify-subjects.mjs';
import { merge } from './publish-subjects.mjs';
import { fieldType, parseFields } from '../src/knowledge/fieldRules.ts';
import { fieldIds } from '../src/knowledge/fieldQuestions.ts';
const known = new Set(fieldIds.values());
const roots = new Set(
  'Q2066131 Q901 Q483501 Q36180 Q81096 Q28640 Q2095 Q746549 Q41176 Q271669 Q15324 Q42889 Q34379 Q349 Q11460 Q386724 Q7397 Q1190554 Q811979 Q16521'.split(
    ' ',
  ),
);
const query = `SELECT DISTINCT ?root ?type ?name ?n WHERE {
 VALUES ?root {${[...roots].map((q) => 'wd:' + q).join(' ')}}
 ?type wdt:P279 ?root; rdfs:label ?name; wikibase:sitelinks ?n.
 ?article schema:about ?type; schema:isPartOf <https://en.wikipedia.org/>.
 FILTER(lang(?name)="en" && ?n>=10)
} ORDER BY DESC(?n) ?type`;
const people = new Set(['Q2066131', 'Q901', 'Q483501', 'Q36180', 'Q81096', 'Q28640']);
export function discoverFields(text) {
  const [head, ...lines] = text.trimEnd().split('\n');
  if (head !== '?root\t?type\t?name\t?n') throw Error('Bad field columns');
  const types = new Map();
  for (const row of lines) {
    const m =
      /^<http:\/\/www\.wikidata\.org\/entity\/(Q\d+)>\t<http:\/\/www\.wikidata\.org\/entity\/(Q[1-9]\d{0,10})>\t(".*")@en\t(\d+)$/.exec(
        row,
      );
    if (!m) throw Error('Bad field record');
    const [, root, qid, label, count] = m,
      name = JSON.parse(label);
    const group = fieldType(name);
    if (!group || Number(count) < 10 || types.has(name) || !roots.has(root)) continue;
    const person = people.has(root);
    if (
      person !== ['Science', 'Sports', 'Engineering', 'Culture'].includes(group) &&
      name !== 'short story'
    )
      continue;
    const kind = person
      ? 'wdt:P31 wd:Q5; wdt:P106'
      : group === 'Food' || group === 'Fashion' || group === 'Music'
        ? '(wdt:P31|wdt:P279)'
        : 'wdt:P31';
    types.set(name, {
      id: 'auto/types/' + qid + '/' + name.replace(' ', '-'),
      group,
      pattern: kind + ' wd:' + qid,
      rule: new RegExp('\\b' + name + 's?\\b', 'i'),
      genre: name,
    });
  }
  return [...types.values()];
}
function save(path, raw) {
  writeFileSync(path + '.tmp', raw);
  renameSync(path + '.tmp', path);
}
const read = (p) => readFileSync(p, 'utf8');
function candidates() {
  const path = 'work/discover/checks/types.tsv',
    stamp = path + '.at';
  if (existsSync(path) && existsSync(stamp) && Date.now() - Number(read(stamp)) < 86400000)
    return discoverFields(read(path));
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
    const list = discoverFields(text);
    if (list.length < 10) throw Error('Incomplete type catalog');
    save(path, text);
    save(stamp, String(Date.now()));
    recordCheck('catalog/fields', 'ok');
    return list;
  } catch (e) {
    recordCheck('catalog/fields', failureKind(e));
    if (existsSync(path)) return discoverFields(read(path));
    throw e;
  }
}
export function fieldBatch(turn) {
  const groups = [...Map.groupBy([...fields.keys()], (k) => fields.get(k).group).values()];
  return [turn * 2, turn * 2 + 1].map((i) => {
    const group = groups[i % groups.length];
    return group[Math.floor(i / groups.length) % group.length];
  });
}
export function addField(data, id, rows) {
  // Reserve room for later subjects as deep searches revisit popular classes.
  const old = data.get(id);
  const previous = new Set(old?.join('\t').split('\t'));
  const limit = id.startsWith('auto/types/') ? 400 : 1200;
  const pages = merge(
    old,
    rows.filter((r) => !previous.has(r.name)).slice(0, Math.max(0, limit - previous.size)),
  );
  if (!pages || pages.join('\t').split('\t').length < 24) return;
  const next = new Map(data);
  next.set(id, pages);
  const raw = JSON.stringify({ release: 25, sequence: 1, data: [...next] });
  if (Buffer.byteLength(raw) > 900000) throw Error('Field feed full');
  parseFields(raw, known);
  return raw;
}
if (import.meta.main) {
  mkdirSync('work/discover/checks', { recursive: true });
  mkdirSync('work/feed', { recursive: true });
  const cursor = 'work/discover/fields.json',
    file = 'work/feed/fields.json';
  const state = existsSync(cursor) ? JSON.parse(read(cursor)) : { turn: 0, visits: {} };
  const tasks = fieldBatch(state.turn++).map((k) => ({ id: fieldIds.get(k), ...fields.get(k) }));
  save(cursor, JSON.stringify(state));
  try {
    const options = candidates().sort((a, b) => (state.visits[a.id] ?? 0) - (state.visits[b.id] ?? 0));
    const next = options.find((x) => x.id === state.retry) ?? options[0];
    const retry = state.retry === next.id;
    delete state.retry;
    state.visits[next.id] = state.turn;
    tasks.push({ ...next, retry });
    save(cursor, JSON.stringify(state));
  } catch (e) {
    if (!e.status && e.code !== 'BACKOFF') process.exitCode = 1;
    console.error('Held type discovery', e.message.slice(0, 100));
  }
  let completed = 0;
  for (const source of tasks) {
    const { id } = source;
    try {
      researchSources.set(id, source);
      let advance;
      const rows = verify(id, true, 8, (fn) => {
        advance = fn;
      });
      if (id.startsWith('auto/types/')) {
        state.retry =
          !advance && rows.length >= 12 && rows.length < 24 && !source.retry ? id : undefined;
        save(cursor, JSON.stringify(state));
      }
      const data = existsSync(file) ? new Map(JSON.parse(read(file)).data) : new Map();
      let raw;
      try {
        raw = addField(data, id, rows);
      } catch (error) {
        if (error.message !== 'Field feed full' || !data.has(id)) throw error;
      }
      if (raw) save(file, raw);
      const published = (raw ? new Map(JSON.parse(raw).data) : data).get(id);
      if (published) overflow(id, published.join('\t').split('\t'), rows);
      advance?.();
      completed++;
      console.log(id, rows.length, raw ? 'published' : 'unchanged');
    } catch (e) {
      console.error('Held field', id, e.message.slice(0, 100));
      if (!e.status && e.code !== 'BACKOFF') process.exitCode = 1;
    }
  }
  if (!completed) throw Error('All field checks failed');
}
