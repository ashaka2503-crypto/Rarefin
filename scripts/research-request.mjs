import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs';
// One Wikimedia request at a time across the sequential publisher processes.
const cooldown = 'work/discover/request-after';
export function request(args, options) {
  mkdirSync('work/discover', { recursive: true });
  const wait = existsSync(cooldown) ? Number(readFileSync(cooldown)) - Date.now() : 0;
  if (wait > 5000) throw Error('Source asked us to pause. Resume on a later run.');
  if (wait > 0) Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, wait);
  writeFileSync(cooldown, String(Date.now() + 1000));
  try {
    const result = execFileSync('curl', ['--dump-header', cooldown + '.headers', ...args], {
      ...options,
      stdio: 'pipe',
    });
    if (result.startsWith('{') && ['maxlag', 'ratelimited'].includes(JSON.parse(result).error?.code))
      throw Error('Source busy');
    return result;
  } catch (e) {
    const headers = existsSync(cooldown + '.headers') ? readFileSync(cooldown + '.headers', 'utf8') : '';
    const retry = headers.match(/^retry-after:\s*([^\r\n]+)/im)?.[1];
    if (e.message === 'Source busy' || retry || /^HTTP\/\S+ (429|503)/m.test(headers)) {
      const until = retry && /^\d+$/.test(retry) ? Date.now() + Number(retry) * 1000 : Date.parse(retry);
      writeFileSync(cooldown, String(Math.max(Date.now() + 60000, until || 0)));
    }
    throw e;
  }
}
