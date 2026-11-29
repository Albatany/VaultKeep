// Optional "has this password appeared in a known breach?" check using the Pwned Passwords range API.
// k-anonymity: only the first 5 hex characters of the SHA-1 hash leave the device, never the password or the full hash.
// SHA-1 is used here because the service is keyed by it; it protects nothing in this app.
import crypto from 'node:crypto';

// Returns Map(password -> number of times seen in breaches). Throws if the service cannot be reached.
export async function pwnedCounts(passwords, fetchImpl = fetch) {
  const byPrefix = new Map();
  for (const pw of new Set(passwords)) {
    const hash = crypto.createHash('sha1').update(pw, 'utf8').digest('hex').toUpperCase();
    const prefix = hash.slice(0, 5);
    if (!byPrefix.has(prefix)) byPrefix.set(prefix, []);
    byPrefix.get(prefix).push([pw, hash.slice(5)]);
  }
  const out = new Map();
  for (const [prefix, items] of byPrefix) {
    const res = await fetchImpl(`https://api.pwnedpasswords.com/range/${prefix}`, {
      credentials: 'omit',
      headers: { 'Add-Padding': 'true' }, // pads the reply with fake rows (count 0) so its size reveals nothing
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) throw new Error(`pwned passwords: HTTP ${res.status}`);
    const seen = new Map();
    for (const line of (await res.text()).split('\n')) {
      const [suffix, count] = line.trim().split(':');
      if (suffix && count) seen.set(suffix.toUpperCase(), parseInt(count, 10) || 0);
    }
    for (const [pw, suffix] of items) out.set(pw, seen.get(suffix) ?? 0);
  }
  return out;
}
