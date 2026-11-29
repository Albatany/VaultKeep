// Small pure checks used at trust boundaries (renderer -> main, user text -> OS).
import path from 'node:path';
import { isPublicHost } from './favicon.js';

// Map a request path from the app:// protocol to a file inside `root`; throw for anything that escapes it.
export function resolveAppPath(root, pathname) {
  let p;
  try {
    p = decodeURIComponent(pathname);
  } catch {
    throw new Error('bad path');
  }
  if (p.includes('\0') || p.includes('\\')) throw new Error('bad path');
  if (p === '' || p === '/') p = '/index.html';
  const full = path.resolve(root, '.' + p);
  const rel = path.relative(root, full);
  if (rel === '' || rel.startsWith('..') || path.isAbsolute(rel)) throw new Error('outside root');
  return full;
}

// Only plain http(s) links without credentials may be handed to the OS. Everything else
// (file:, javascript:, custom protocol handlers) can run code or reveal files.
export function safeOpenUrl(input) {
  let s = String(input ?? '').trim();
  if (!s || s.length > 2048) return null;
  // "scheme:something" that is not http(s):// is another protocol (mailto:, ms-msdt:, C:\...): refuse it. "host:8080" is a port, so digits are allowed.
  if (!/^https?:\/\//i.test(s) && /^[a-z][a-z0-9+.-]*:(?!\d)/i.test(s)) return null;
  if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(s)) s = 'https://' + s;
  let u;
  try {
    u = new URL(s);
  } catch {
    return null;
  }
  if ((u.protocol !== 'https:' && u.protocol !== 'http:') || u.username || u.password) return null;
  return u.href;
}

// The only requests the main process itself makes (site icons and the breach check): https on the default port to a
// public-looking name, with no credentials in the URL. main.js applies this to every request of its network session,
// redirect hops included, so a site cannot bounce the app to http:, to an IP address or to a name on your network.
export function allowedNetRequest(url) {
  try {
    const u = new URL(url);
    return u.protocol === 'https:' && u.port === '' && !u.username && !u.password && isPublicHost(u.hostname);
  } catch {
    return false;
  }
}

// Delay before the next unlock attempt is allowed. Friction against someone at the keyboard,
// not a defence against offline guessing (the KDF cost is that defence).
export const backoffMs = (fails) => (fails < 3 ? 0 : Math.min(300_000, 1000 * 2 ** (fails - 3)));

export function isTrustedSender(url) {
  try {
    const u = new URL(url);
    return u.protocol === 'app:' && u.host === 'vault';
  } catch {
    return false;
  }
}
