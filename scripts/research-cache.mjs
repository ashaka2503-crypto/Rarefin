import { DatabaseSync } from 'node:sqlite';
import { createHash } from 'node:crypto';
import { mkdirSync } from 'node:fs';

// Disposable accelerator. Published answers and progress do not depend on this file.
export function openCache(path = 'work/discover/checks/index.sqlite') {
  mkdirSync('work/discover/checks', { recursive: true });
  const db = new DatabaseSync(path);
  // Never upload raw Wikidata search pages to the shared Actions cache.
  db.prepare('ATTACH DATABASE ? AS scratch').run(
    path === ':memory:' ? path : 'work/discover/pages.sqlite',
  );
  db.exec(`
 CREATE TABLE IF NOT EXISTS checks(scope TEXT, item TEXT, digest TEXT, at INTEGER, accepted INTEGER, PRIMARY KEY(scope,item)) WITHOUT ROWID;
 CREATE INDEX IF NOT EXISTS checked_at ON checks(at);
 DELETE FROM checks WHERE at < unixepoch()*1000-2592000000;
 CREATE TABLE IF NOT EXISTS scratch.pages(scope TEXT PRIMARY KEY, signature TEXT, at INTEGER, data TEXT) WITHOUT ROWID;
 DELETE FROM scratch.pages WHERE at < unixepoch()*1000-86400000;
 `);
  const get = db.prepare('SELECT digest,at,accepted FROM checks WHERE scope=? AND item=?');
  const put = db.prepare('INSERT OR REPLACE INTO checks VALUES(?,?,?,?,?)');
  return {
    read(scope, rows) {
      return Object.fromEntries(rows.map(({ qid }) => [qid, get.get(scope, qid)]));
    },
    save(scope, group, results) {
      db.exec('BEGIN');
      try {
        for (const { qid } of group) {
          const r = results[qid];
          put.run(scope, qid, r.digest, r.at, Number(r.accepted));
        }
        db.exec('COMMIT');
      } catch (e) {
        db.exec('ROLLBACK');
        throw e;
      }
    },
    page(scope, query, fetchPage, now = Date.now()) {
      const signature = createHash('sha256').update(query).digest('hex');
      const hit = db
        .prepare('SELECT data FROM scratch.pages WHERE scope=? AND signature=? AND at>?')
        .get(scope, signature, now - 86400000);
      if (hit) return hit.data;
      const data = fetchPage();
      db.prepare('INSERT OR REPLACE INTO scratch.pages VALUES(?,?,?,?)').run(
        scope,
        signature,
        now,
        data,
      );
      return data;
    },
    close() {
      db.close();
    },
  };
}
