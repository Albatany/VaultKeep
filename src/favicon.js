// Site icons, fetched from the site itself (never from a third-party icon service, which would learn
// the list of sites you have accounts on). The network call is injected so it can be tested offline.

const MAX_BYTES = 64 * 1024;

// Only ordinary public DNS names are contacted. IPs, single-label names and local suffixes (router
// pages, intranet tools, dev servers) are skipped, so the app does not go looking for devices on your network.
// This is a list of names, not a DNS lookup: a name that your router answers but that is on no list passes. main.js
// adds that every request, redirects included, must be plain https on the default port (allowedNetRequest in guards.js).
const LABEL = '[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?';
const NAME = new RegExp(`^(?:${LABEL}\\.)+${LABEL}$`, 'i'); // no empty label: "router.lan." (a trailing dot is the same name) and "a..b" do not match
const LOCAL_SUFFIX = /\.(local|localhost|localdomain|internal|lan|home|corp|intranet|test|invalid|example|arpa)$/i;

export function isPublicHost(host) {
  if (typeof host !== 'string' || host.length > 253 || !NAME.test(host)) return false;
  if (/^\d+$/.test(host.slice(host.lastIndexOf('.') + 1))) return false; // an IP address, however it is written
  return !LOCAL_SUFFIX.test(host);
}

export function sniff(b) {
  if (b.length < 12) return null;
  if (b[0] === 0x89 && b.toString('latin1', 1, 4) === 'PNG') return 'image/png';
  if (b[0] === 0 && b[1] === 0 && b[2] === 1 && b[3] === 0) return 'image/x-icon';
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg';
  if (b.toString('latin1', 0, 4) === 'GIF8') return 'image/gif';
  if (b.toString('latin1', 0, 4) === 'RIFF' && b.toString('latin1', 8, 12) === 'WEBP') return 'image/webp';
  return null; // HTML error pages, SVG (can carry script) and anything else are refused
}

async function readCapped(res, cap) {
  const reader = res.body?.getReader();
  if (!reader) return null;
  const chunks = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > cap) {
      await reader.cancel();
      return null;
    }
    chunks.push(Buffer.from(value));
  }
  return Buffer.concat(chunks);
}

// Redirects are followed by the platform, so they are checked where they happen: main.js passes every request of the network
// session, each redirect hop included, through allowedNetRequest before it is sent. The final-URL test below is only a second
// look for a fetch that reports one. Electron's session.fetch does not (res.url is empty), so it cannot be the only check.
export async function fetchIcon(host, fetchImpl = fetch, timeoutMs = 5000) {
  if (!isPublicHost(host)) return null;
  for (const url of [`https://${host}/favicon.ico`, `https://${host}/apple-touch-icon.png`]) {
    try {
      const res = await fetchImpl(url, { redirect: 'follow', credentials: 'omit', signal: AbortSignal.timeout(timeoutMs), headers: { accept: 'image/*' } });
      if (!res.ok) continue;
      if (res.url && !isPublicHost(new URL(res.url).hostname)) continue;
      const body = await readCapped(res, MAX_BYTES);
      const mime = body && sniff(body);
      if (mime) return `data:${mime};base64,${body.toString('base64')}`;
    } catch {
      /* try the next candidate */
    }
  }
  return null;
}
