import { decodePack } from './genreFeed.ts';
import { titleKey } from './titleKey.ts';
export function checkResearch(
  raw: string,
  allowed: ReadonlySet<string>,
  researchChecks: ReadonlyMap<string, ReadonlySet<string>>,
) {
  const pack = decodePack(raw, 1, allowed, 23);
  for (const [id, batch] of pack) {
    const known = researchChecks.get(id);
    if (!known) continue;
    const hits = batch.pages
      .join('\t')
      .split('\t')
      .filter((x) => known.has(titleKey(x)));
    if (batch.count < 24 || hits.length < 3) throw Error('Insufficient evidence for ' + id);
  }
  return pack;
}

export const partitions = 16;
export function partition(id: string) {
  let hash = 0;
  for (const c of id) hash = (Math.imul(hash, 31) + c.charCodeAt(0)) | 0;
  return hash & (partitions - 1);
}
