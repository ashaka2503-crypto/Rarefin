import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs';
// One Wikimedia request at a time across the sequential publisher processes.
const pace = 'work/discover/request-after';
export function request(args, options) {
  mkdirSync('work/discover/checks', { recursive: true });
  const host = new URL(args.find((a) => a.startsWith('https://'))).hostname;
  const cooldown = 'work/discover/pause-' + host;
  const until = (path) => (existsSync(path) ? Number(readFileSync(path)) : 0);
  const wait = Math.max(until(pace), until(cooldown)) - Date.now();
  if (wait > 5000)
    throw Object.assign(Error('Source asked us to pause. Resume on a later run.'), { code: 'BACKOFF' });
  if (wait > 0) Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, wait);
  writeFileSync(pace, String(Date.now() + 1000));
  writeFileSync(pace + '.headers', '');
  try {
    const result = execFileSync('curl', ['--dump-header', pace + '.headers', ...args], {
      ...options,
      stdio: 'pipe',
    });
    if (result.startsWith('{') && ['maxlag', 'ratelimited'].includes(JSON.parse(result).error?.code))
      throw Error('Source busy');
    return result;
  } catch (e) {
    const headers = existsSync(pace + '.headers') ? readFileSync(pace + '.headers', 'utf8') : '';
    const retry = headers.match(/^retry-after:\s*([^\r\n]+)/im)?.[1];
    if (e.message === 'Source busy' || retry || /^HTTP\/\S+ (429|503)/m.test(headers)) {
      const until = retry && /^\d+$/.test(retry) ? Date.now() + Number(retry) * 1000 : Date.parse(retry);
      e.code = 'BACKOFF';
      writeFileSync(cooldown, String(Math.max(Date.now() + 60000, until || 0)));
    }
    throw e;
  }
}
