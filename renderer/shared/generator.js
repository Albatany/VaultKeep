// Random password / passphrase generation.
// Uses Web Crypto only, so the same file runs in the Electron renderer and in Node tests.
import { WORDS } from './wordlist.js';

// Uniform integer in [0, max) by rejection sampling. `x % max` alone would favour small values.
export function randomInt(max) {
  if (!Number.isInteger(max) || max < 1 || max > 2 ** 32) throw new RangeError('max must be an integer in [1, 2^32]');
  const limit = Math.floor(2 ** 32 / max) * max;
  const buf = new Uint32Array(1);
  do crypto.getRandomValues(buf);
  while (buf[0] >= limit);
  return buf[0] % max;
}

const LOWER = 'abcdefghijklmnopqrstuvwxyz';
const UPPER = LOWER.toUpperCase();
const DIGITS = '0123456789';
const SYMBOLS = '!@#$%^&*-_=+?'; // accepted by almost every site; no quotes, backslash or space

export function generatePassword({ length = 20, lower = true, upper = true, digits = true, symbols = true, readable = false } = {}) {
  const strip = (s) => (readable ? s.replace(/[O0Il1o]/g, '') : s); // drop look-alike characters
  const sets = [lower && LOWER, upper && UPPER, digits && DIGITS, symbols && SYMBOLS].filter(Boolean).map(strip);
  if (!sets.length) sets.push(strip(LOWER));
  const n = Math.min(128, Math.max(Math.floor(length), sets.length));
  const all = sets.join('');
  const out = sets.map((s) => s[randomInt(s.length)]); // at least one character from every chosen set
  while (out.length < n) out.push(all[randomInt(all.length)]);
  for (let i = out.length - 1; i > 0; i--) {
    const j = randomInt(i + 1); // Fisher-Yates, so the guaranteed characters do not sit at fixed positions
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out.join('');
}

// The 4 hyphenated EFF words (yo-yo, t-shirt, ...) are left out: a hyphen inside a word is ambiguous next to a "-" separator.
// 7,772 words instead of 7,776 changes the entropy per word by 0.002 bits.
export const POOL = WORDS.filter((w) => !w.includes('-'));

export function generatePassphrase({ words = 6, separator = '-', capitalize = false } = {}) {
  const n = Math.min(12, Math.max(3, Math.floor(words)));
  const picked = Array.from({ length: n }, () => POOL[randomInt(POOL.length)]);
  return (capitalize ? picked.map((w) => w[0].toUpperCase() + w.slice(1)) : picked).join(separator);
}

// True entropy of a passphrase made of `words` uniformly chosen words.
export const passphraseBits = (words) => words * Math.log2(POOL.length);
