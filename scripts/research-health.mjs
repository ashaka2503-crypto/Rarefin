import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';

// Sequential workers share a small report. Never store response bodies, URLs or error text.
export function recordCheck(key, status, at = Date.now(), file = 'work/discover/health.json') {
  const report = new Map(existsSync(file) ? Object.entries(JSON.parse(readFileSync(file))) : []);
  const previous = report.get(key);
  const success = status === 'ok';
  report.set(key, {
    status,
    checkedAt: new Date(at).toISOString(),
    lastSuccess: success ? new Date(at).toISOString() : (previous?.lastSuccess ?? null),
    failures: success ? 0 : (previous?.failures ?? 0) + 1,
  });
  mkdirSync('work/discover', { recursive: true });
  writeFileSync(file + '.tmp', JSON.stringify(Object.fromEntries(report), null, 2) + '\n');
  renameSync(file + '.tmp', file);
  if (!success) console.warn('::warning::Held research source', key, status);
}
export function failureKind(e) {
  if (e.status === 28 || e.code === 'ETIMEDOUT') return 'timeout';
  if (e.code === 'BACKOFF') return 'paused';
  return e.status ? 'request-failed' : 'check-failed';
}
