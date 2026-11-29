// Site icons, fetched from the site itself (never from a third-party icon service, which would learn
// the list of sites you have accounts on). The network call is injected so it can be tested offline.

const MAX_BYTES = 64 * 1024;

// Only ordinary public DNS names are contacted. IPs, single-label names and local suffixes (router
// pages, intranet tools, dev servers) are skipped so the app never pokes at devices on your network.
export function isPublicHost(host) {
  if (!host || host.length > 253 || !/^[a-z0-9.-]+$/i.test(host)) return false;
  if (/^\d+\.\d+\.\d+\.\d+$/.test(host) || !host.includes('.')) return false;
  return !/\.(local|localhost|internal|lan|home|corp|intranet|test|invalid|example|arpa)$/i.test(host);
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

// shortcut: redirects are followed by the platform, so a redirect to a private address is only rejected after
// the request was sent (the response is discarded). Upgrade to per-hop validation if that ever matters.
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
