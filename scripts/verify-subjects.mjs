import { recordCheck, failureKind } from './research-health.mjs';
import { openCache } from './research-cache.mjs';
import { createHash } from 'node:crypto';
import { request } from './research-request.mjs';
import { mkdirSync, existsSync, readFileSync, writeFileSync, renameSync } from 'node:fs';
import { clean } from './clean-label.mjs';
import { titleKey } from '../src/knowledge/titleKey.ts';
import { researchSources } from './research-sources.mjs';
import { discover, fileKey } from './find-subjects.mjs';

// Check the linked article's subject, not just an incidental keyword in its title.
const rules = {
  soup: /\b(?:soups?|broth|chowder|bisque)\b/i,

  hats: /\b(?:hats?|cap|headwear|headdress|headgear)\b/i,
  falls: /\b(?:waterfalls?|cascade|falls)\b/i,
  chocolate: /\b(?:chocolate|candy bar|wafer bar)\b/i,
  pirates: /\bpirat(?:e|es|ing|ical|cy)\b/i,
  magic: /\b(?:magician|illusionist|escapologist|magic performer)\b/i,
  parks: /\b(?:theme|amusement|water) parks?\b/i,
  deserts: /\bdeserts?\b/i,

  comedy: /\b(?:comedian|stand-up comic|comedienne)\b/i,
  wrestling: /\b(?:professional wrestler|pro wrestler|wrestling)\b/i,
  guitar: /\bguitar(?:ist| player)\b/i,
  cookies: /\b(?:biscuit|cookies?|wafer)\b/i,
};
export function candidates(text) {
  const rows = text.trimEnd().split('\n');
  if (rows.shift() !== '?item\t?name\t?n\t?article') throw Error('Missing columns');
  const unique = new Map();
  for (const line of rows) {
    const [item, raw, count, article] = line.split('\t');
    const qid = item.match(/^<http:\/\/www\.wikidata\.org\/entity\/(Q\d+)>$/)?.[1];
    const url = article?.match(/^<https:\/\/en\.wikipedia\.org\/wiki\/([^>]+)>$/)?.[1];
    if (qid && url && raw === '') continue;
    if (!qid || !url || !/^\d+$/.test(count) || !/"@(en|mul)$/.test(raw))
      throw Error('Malformed evidence');
    const name = JSON.parse(raw.replace(/@(en|mul)$/, ''));
    const title = decodeURIComponent(url).replaceAll('_', ' ');
    if (
      Number(count) < 2 ||
      !clean(name) ||
      name.length < 3 ||
      /[|\u2028\u2029]/.test(name + title) ||
      /^(?:list of|unknown|unnamed|fictional|untitled)\b/i.test(name)
    )
      continue;
    if (!unique.has(qid) || raw.endsWith('@en')) unique.set(qid, { qid, title, name });
  }
  return [...unique.values()];
}
export function eligible(name) {
  return (
    clean(name) &&
    !/^(?:erg|dolphinarium|bouillon cube|kit kats in japan|milo|water park|theme park|amusement park|hot pot|onsen|goulash|sand dune|hat|cookie|soup|desert|waterfall|biscuit|chocolate bar|stand-up comedy|wrestling|pussyhat)$/i.test(
      name,
    )
  );
}
export function corroborates(key, row, page) {
  if (!eligible(row.name)) return false;
  if (
    !page?.extract ||
    page.ns !== 0 ||
    page.title !== row.title ||
    page.pageprops?.wikibase_item !== row.qid ||
    'disambiguation' in page.pageprops
  )
    return false;
  const intro = page.extract.split('\n')[0].slice(0, 430);
  if (/\b(?:fictional|son of a|daughter of a|may refer to|disambiguation)\b/i.test(intro)) return false;
  const genre = researchSources.get(key)?.genre;
  if (genre) {
    // Ignore the title itself. An incidental shared word in the title is not evidence.
    const description = titleKey(intro).replace(titleKey(row.name), ' ');
    if (!(' ' + description.replace(/[^a-z0-9]+/g, ' ') + ' ').includes(' ' + titleKey(genre) + ' '))
      return false;
  }
  const name = titleKey(row.name);
  return (
    (titleKey(page.title).includes(name) || titleKey(intro).includes(name)) &&
    (researchSources.get(key)?.rule ?? rules[key]).test(intro)
  );
}
function articles(rows) {
  const raw = request(
    [
      '-fsSG',
      '--compressed',
      '--max-time',
      '18',
      '-A',
      'RarefinKnowledge/2.0 (https://github.com/ashaka2503-crypto/Rarefin)',
      'https://en.wikipedia.org/w/api.php',
      '--data-urlencode',
      'action=query',
      '--data-urlencode',
      'prop=extracts|pageprops',
      '--data-urlencode',
      'exintro=1',
      '--data-urlencode',
      'explaintext=1',
      '--data-urlencode',
      'exlimit=20',
      '--data-urlencode',
      'exchars=500',
      '--data-urlencode',
      'maxlag=5',
      '--data-urlencode',
      'format=json',
      '--data-urlencode',
      'titles=' + rows.map((r) => r.title).join('|'),
    ],
    { encoding: 'utf8' },
  );
  const result = JSON.parse(raw);
  if (!result.query?.pages || result.error) throw Error('Missing article checks');
  return Object.values(result.query.pages);
}
// Keep rejected labels and article titles out of the public research cache.
const fingerprint = (row) =>
  createHash('sha256')
    .update(JSON.stringify([row.name, row.title]))
    .digest('hex');
const matches = (entry, row) =>
  entry?.digest
    ? entry.digest === fingerprint(row)
    : entry?.name === row.name && entry?.title === row.title;

export function verify(key, refresh = false, batches = 4, afterPage = () => {}) {
  if (!researchSources.has(key) && !Object.hasOwn(rules, key)) throw Error('Unapproved subject');
  const path = 'work/discover/' + fileKey(key);
  const state = refresh ? 'work/discover/checks/' + fileKey(key) : path;
  if (refresh) mkdirSync('work/discover/checks', { recursive: true });
  const cursor = state + '.offset.json';
  const offset =
    refresh && researchSources.has(key) && existsSync(cursor) ? Number(readFileSync(cursor)) : 0;
  const cache = refresh ? openCache() : undefined;
  try {
    let fetched = false;
    const text = refresh
      ? discover(key, offset, cache, () => {
          fetched = true;
        })
      : readFileSync(path + '.tsv', 'utf8');
    const rows = candidates(text);
    const file = state + '.json';
    const scope = JSON.stringify([
      key,
      String(researchSources.get(key)?.rule ?? rules[key]),
      researchSources.get(key)?.genre,
    ]);
    const old = cache
      ? cache.read(scope, rows)
      : existsSync(file)
        ? JSON.parse(readFileSync(file, 'utf8'))
        : {};
    const due = rows
      .filter((r) => !matches(old[r.qid], r) || Date.now() - old[r.qid].at > 30 * 86400000)
      .sort((a, b) => (old[a.qid]?.at ?? 0) - (old[b.qid]?.at ?? 0));
    for (let k = 0; k < Math.min(due.length, 20 * batches); k += 20) {
      const group = due.slice(k, k + 20),
        pages = articles(group);
      for (const row of group) {
        const page = pages.find((p) => p.title === row.title);
        const accepted = Boolean(page?.extract && corroborates(key, row, page));
        old[row.qid] = { digest: fingerprint(row), at: Date.now(), accepted };
      }
      if (cache) cache.save(scope, group, old);
      else {
        writeFileSync(file + '.tmp', JSON.stringify(old));
        renameSync(file + '.tmp', file);
      }
    }
    const checkedPage = key.startsWith('auto/') && rows.every((r) => matches(old[r.qid], r));
    if (refresh && researchSources.has(key) && (checkedPage || due.length <= 20 * batches)) {
      afterPage(() => {
        writeFileSync(
          cursor + '.tmp',
          String(text.trimEnd().split('\n').length === 201 ? offset + 200 : 0),
        );
        renameSync(cursor + '.tmp', cursor);
      });
    }
    if (fetched) recordCheck(key, 'ok');
    return rows.filter((r) => eligible(r.name) && old[r.qid]?.accepted && matches(old[r.qid], r));
  } catch (error) {
    if (refresh) recordCheck(key, failureKind(error));
    throw error;
  } finally {
    cache?.close();
  }
}
if (import.meta.main)
  for (const key of process.argv.slice(2)) {
    try {
      const hits = verify(key, false, 4);
      console.log(
        key,
        hits.length,
        hits
          .slice(0, 8)
          .map((r) => r.name)
          .join(', '),
      );
    } catch (e) {
      console.error(key, e.message.slice(0, 80));
      process.exitCode = 1;
      break;
    }
  }
