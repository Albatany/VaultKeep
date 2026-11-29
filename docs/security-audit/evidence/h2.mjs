// C3: cost of estimate() (called by analyzeHealth for every entry, in the main process, on every unlock and every save).
// Entry passwords may be up to 1024 characters (sanitizeEntry) and a CSV import may bring up to 5000 entries.
import { estimate } from '/mnt/target/renderer/shared/strength.js';
import { analyzeHealth } from '/mnt/target/src/entries.js';

const rnd = (alphabet, n, seed = 1) => { let x = seed; let s = ''; for (let i = 0; i < n; i++) { x = (x * 1103515245 + 12345) & 0x7fffffff; s += alphabet[x % alphabet.length]; } return s; };
const L = 'abcdefghijklmnopqrstuvwxyz';
const cases = {
  'normal 16 chars (mixed)': 'q7#Lm2$vXz9!Rt4@',
  'random mixed x1024': rnd(L + L.toUpperCase() + '0123456789!@#$%', 1024),
  'random lowercase x1024': rnd(L, 1024),
  '"a" x1024': 'a'.repeat(1024),
  '"ab" x512': 'ab'.repeat(512),
  '"1" x1024': '1'.repeat(1024),
  'digits 0123456789 x102': '0123456789'.repeat(102),
  '"password" x128': 'password'.repeat(128),
  '"1!" x512 (leet readings)': '1!'.repeat(512),
  'consecutive code points x1024 (U+0400..)': Array.from({ length: 1024 }, (_, i) => String.fromCodePoint(0x400 + i)).join(''),
};
const time = (f) => { const t = process.hrtime.bigint(); const r = f(); return [Number(process.hrtime.bigint() - t) / 1e6, r]; };
console.log('case'.padEnd(44), 'ms/call'.padStart(9), '  bits   x5000 entries');
for (const [name, pw] of Object.entries(cases)) {
  const [ms, r] = time(() => estimate(pw));
  console.log(name.padEnd(44), ms.toFixed(2).padStart(9), String(r.bits).padStart(6), ' ~' + (ms * 5000 / 1000).toFixed(1) + ' s');
}
// the real code path, with a few hostile entries
const entries = Array.from({ length: 10 }, (_, i) => ({ id: 'id' + i, password: 'a'.repeat(1000) + i }));
const [ms] = time(() => analyzeHealth(entries));
console.log(`analyzeHealth(10 entries of "a"x1000) = ${ms.toFixed(1)} ms  -> 5000 entries ~ ${(ms * 500 / 1000).toFixed(0)} s`);
