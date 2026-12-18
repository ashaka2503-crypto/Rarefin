import type { Question } from '../daily/questions.ts';
import { titleKey } from './titleKey.ts';

export type Pages = { count: number; starts: string[]; pages: string[] };
export type Pack = Map<string, Pages>;
export const maxPacks = 32;
export const maxBytes = 900000;

export function decodePack(
  raw: string,
  sequence: number,
  allowed: ReadonlySet<string>,
  release = 19,
): Pack {
  if (raw.length > maxBytes) throw Error('Oversized pack');
  const payload = JSON.parse(raw);
  if (
    payload.release !== release ||
    payload.sequence !== sequence ||
    !Array.isArray(payload.data) ||
    !payload.data.length
  )
    throw Error('Unexpected knowledge release');
  const result: Pack = new Map();
  for (const entry of payload.data) {
    if (!Array.isArray(entry) || entry.length !== 2) throw Error('Invalid question');
    const [id, pages] = entry;
    if (!allowed.has(id) || result.has(id) || !Array.isArray(pages) || !pages.length)
      throw Error('Unexpected topic');
    const starts: string[] = [];
    let count = 0,
      last = '';
    for (const page of pages) {
      if (typeof page !== 'string') throw Error('Invalid page');
      const labels = page.split('\t');
      if (labels.length > 256) throw Error('Invalid page size');
      starts.push(titleKey(labels[0]!));
      for (const name of labels) {
        const key = titleKey(name);
        if (
          name.length > 80 ||
          key.length < 3 ||
          key <= last ||
          /[\p{Cc}\p{Cf}<>_\u2028\u2029]/u.test(name)
        )
          throw Error('Invalid label');
        last = key;
        count++;
      }
    }
    result.set(id, { pages, starts, count });
  }
  return result;
}

const pinned = new WeakMap<Question, readonly Pages[]>();
export function livePages(q: Question) {
  return pinned.get(q);
}
export function createFeed() {
  const index = new Map<string, readonly Pages[]>();
  let sequence = 0;
  return {
    get next() {
      return sequence + 1;
    },
    append(pack: Pack, n: number) {
      if (n !== sequence + 1 || n > maxPacks) throw Error('Out of order pack');
      for (const [id, data] of pack) index.set(id, [...(index.get(id) ?? []), data]);
      sequence = n;
    },
    count(id: string) {
      return index.get(id)?.reduce((sum, p) => sum + p.count, 0) ?? 0;
    },
    pin<T extends Question>(q: T): T {
      const pages = index.get(q.id);
      if (!pages || q.prompt.includes(' other than “')) return q;
      const copy = { ...q };
      pinned.set(copy, [...(pinned.get(q) ?? []), ...pages]);
      return copy;
    },
  };
}
export const feed = createFeed();
