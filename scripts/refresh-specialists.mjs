import { execFileSync } from 'node:child_process';
import { cpSync, closeSync, mkdirSync, openSync, rmSync, writeFileSync } from 'node:fs';
import { recordCheck, failureKind } from './research-health.mjs';

export function refreshSpecialists(run, record = recordCheck) {
  let failed = 0;
  for (const source of ['birds.zip', 'airports.csv', 'gnis.zip', 'itis.zip']) {
    const key = 'specialist/' + source;
    try {
      run(source);
    } catch (error) {
      // Filesystem errors are fatal. Never publish a partially written shard.
      if (error.code !== 'ETIMEDOUT' && !error.status) throw error;
      record(key, error.validation && !error.code ? 'check-failed' : failureKind(error));
      failed++;
      continue;
    }
    record(key, 'ok');
  }
  return failed;
}

if (import.meta.main) {
  mkdirSync('work/special', { recursive: true });
  const marker = 'work/special/incomplete';
  rmSync(marker, { force: true });
  const failures = refreshSpecialists((source) => {
    const fd = openSync('work/special/fresh', 'w');
    try {
      execFileSync(
        'python3',
        ['scripts/specialist-sources.py', '--refresh', '--download', '--source', source],
        { stdio: ['ignore', fd, 'inherit'], timeout: 240000 },
      );
    } finally {
      closeSync(fd);
    }
    const stage = 'work/special/stage';
    rmSync(stage, { recursive: true, force: true });
    cpSync('work/special-feed', stage, { recursive: true });
    try {
      execFileSync(process.execPath, ['scripts/specialist-feed.mjs', '--source', source], {
        stdio: 'inherit',
        timeout: 60000,
      });
    } catch (error) {
      error.validation = true;
      throw error;
    }
    cpSync(stage, 'work/special-feed', { recursive: true });
  });
  if (failures) writeFileSync(marker, String(failures));
}
