// One-time codes: HOTP (RFC 4226) and TOTP (RFC 6238), plus otpauth:// URI parsing.
import crypto from 'node:crypto';

const B32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

export function base32Decode(str) {
  const out = [];
  let bits = 0;
  let value = 0;
  for (const ch of str.replace(/[\s=-]/g, '').toUpperCase()) {
    const i = B32.indexOf(ch);
    if (i < 0) throw new Error('invalid base32');
    value = ((value << 5) | i) & 0xffff;
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }
  return Buffer.from(out);
}

export function hotp(secret, counter, { digits = 6, algorithm = 'sha1' } = {}) {
  const msg = Buffer.alloc(8);
  msg.writeBigUInt64BE(BigInt(counter));
  const h = crypto.createHmac(algorithm, secret).update(msg).digest();
  const o = h[h.length - 1] & 15;
  const bin = ((h[o] & 0x7f) << 24) | (h[o + 1] << 16) | (h[o + 2] << 8) | h[o + 3];
  return String(bin % 10 ** digits).padStart(digits, '0');
}

const ALGS = { SHA1: 'sha1', SHA256: 'sha256', SHA512: 'sha512' };

// Accepts a bare base32 secret or an otpauth://totp/... URI. Throws on anything unusable.
export function parseTotp(input) {
  const text = String(input).trim();
  let secretText = text;
  let digits = 6;
  let period = 30;
  let algorithm = 'sha1';
  if (/^otpauth:\/\//i.test(text)) {
    const u = new URL(text);
    if (u.hostname.toLowerCase() !== 'totp') throw new Error('only totp is supported');
    secretText = u.searchParams.get('secret') ?? '';
    digits = Number(u.searchParams.get('digits') ?? 6);
    period = Number(u.searchParams.get('period') ?? 30);
    algorithm = ALGS[(u.searchParams.get('algorithm') ?? 'SHA1').toUpperCase()];
  }
  const secret = base32Decode(secretText);
  if (secret.length < 5) throw new Error('secret too short');
  if (![6, 7, 8].includes(digits) || !Number.isInteger(period) || period < 15 || period > 120 || !algorithm) throw new Error('unsupported parameters');
  return { secret, digits, period, algorithm };
}

// Canonical form kept in the vault: a URI stays a URI (it carries digits/period/algorithm), a bare secret is upper-cased.
export function normalizeTotp(input) {
  parseTotp(input);
  const text = String(input).trim();
  return /^otpauth:\/\//i.test(text) ? text : text.replace(/[\s-]/g, '').toUpperCase();
}

export function totpNow(stored, nowMs = Date.now()) {
  const { secret, digits, period, algorithm } = parseTotp(stored);
  const seconds = Math.floor(nowMs / 1000);
  return { code: hotp(secret, Math.floor(seconds / period), { digits, algorithm }), remaining: period - (seconds % period), period };
}
