import test from 'node:test';
import assert from 'node:assert/strict';
import { MASTER_MIN_BITS, estimate, isAcceptableMaster } from '../renderer/shared/strength.js';
import { POOL, generatePassphrase, generatePassword, passphraseBits, randomInt } from '../renderer/shared/generator.js';
import { WORDS } from '../renderer/shared/wordlist.js';

test('famous, patterned and "word + digits" passwords are weak and never accepted as a master password', () => {
  const bad = [
    'password', 'Password123!', 'qwerty123', '12345678', 'aaaaaaaaaaaa', 'Sunshine2024!', 'horsebatterystaple', 'correct horse battery staple',
    'mypasswordisbetter', 'P@ssw0rd', 'abcdefgh', 'zaq12wsx', 'iloveyou2026', 'rahasia123', 'Summer2026', 'Admin@12345', 'Abcdefg1!', 'Dragon!1992',
  ];
  for (const p of bad) {
    const { bits, score } = estimate(p);
    assert.ok(score <= 1, `${p} scored ${score} (${bits} bits)`);
    assert.equal(isAcceptableMaster(p), false, p);
  }
});

test('a dictionary word glued to digits and symbols does not look strong', () => {
  assert.ok(estimate('Mi$sKucing2020').bits < 50);
  assert.ok(estimate('ibu-sayang-kamu-2020').bits < 56); // Indonesian words are recognised too
});

test('empty input is zero', () => assert.deepEqual(estimate(''), { bits: 0, score: 0 }));
test('very long input cannot make the estimate slow (an import, or a window that is not ours, can hand it megabytes)', () => {
  const started = Date.now();
  for (const pw of ['a'.repeat(5000), '1'.repeat(5000), 'ab'.repeat(2500), '1!'.repeat(2500)]) estimate(pw);
  const took = Date.now() - started;
  assert.ok(took < 2000, `four long passwords took ${took} ms`); // the time grew with the square of the length: seconds for each of these before the limit
  assert.ok(estimate('a'.repeat(5000)).score <= 1, 'a long run of one character is still weak');
  assert.ok(estimate(generatePassword({ length: 128 }) + 'x'.repeat(5000)).bits >= 100, 'a strong start is not marked down by what follows');
});


test('the estimate of a generated passphrase tracks its true entropy (never higher, rarely much lower)', () => {
  // A few EFF words are also very common passwords, which the estimator prices lower, so it can come in a little under.
  for (const n of [3, 4, 5, 6, 7, 8]) {
    const truth = passphraseBits(n);
    let under = 0;
    for (let i = 0; i < 300; i++) {
      const { bits } = estimate(generatePassphrase({ words: n }));
      assert.ok(bits <= truth + 3, `${n} words: estimate ${bits} > true ${truth.toFixed(1)} + 3`);
      assert.ok(bits >= 0.65 * truth, `${n} words: estimate ${bits} < 65% of true ${truth.toFixed(1)}`);
      under += truth - bits;
    }
    assert.ok(under / 300 <= 6, `${n} words: ${(under / 300).toFixed(1)} bits under the true entropy on average`);
  }
});

test('a name or misspelt word that is on no list is priced as a word, not as random letters', () => {
  // The classic "looks complicated, is easy" shapes: a word, a few look-alike digits, a capital, a symbol, a year.
  const weak = ['Tr0ub4dor&3', 'Albatany#2026', 'Gr4ndm4Ch1ck3n!', 'M4ndiriBank2026', 'Sup3rS3cr3tP4ss', 'sukmawati1987', 'ThisIsMyVeryLongPassword'];
  for (const p of weak) {
    const { bits, score } = estimate(p);
    assert.ok(bits < MASTER_MIN_BITS && score <= 2, `${p} scored ${score} (${bits} bits)`);
    assert.equal(isAcceptableMaster(p), false, p);
  }
  // ...while the same number of letters chosen at random stay near their true cost.
  assert.ok(estimate('qzxkpwbtfhmrlnvd').bits >= 70);
});

test('common words that the EFF list lacks, in English and Indonesian, are recognised', () => {
  assert.ok(estimate('Chicken!').bits < 25); // not in the EFF list, rank ~1,300 in English
  assert.ok(estimate('Sunsh1ne!').bits < 25); // a famous password with look-alike digits
  assert.ok(estimate('kucing-oren-lucu').bits < 45); // three everyday Indonesian words
  assert.ok(estimate('letmein123').bits < 15);
});

test('random strings are never rated above their true entropy and rarely far below it', () => {
  const alphabets = ['abcdefghijklmnopqrstuvwxyz', 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ', 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789'];
  for (const alphabet of alphabets) {
    for (const len of [12, 16]) {
      const ideal = len * Math.log2(alphabet.length);
      const ratios = [];
      for (let i = 0; i < 400; i++) ratios.push(estimate(Array.from({ length: len }, () => alphabet[randomInt(alphabet.length)]).join('')).bits / ideal);
      ratios.sort((a, b) => a - b);
      assert.ok(ratios.at(-1) <= 1.01, `${alphabet.length} symbols, length ${len}: rated ${ratios.at(-1)} times the true entropy`);
      assert.ok(ratios[0] >= 0.45, `${alphabet.length} symbols, length ${len}: lowest ${ratios[0].toFixed(2)} of the true entropy`);
      assert.ok(ratios[200] >= 0.9, `${alphabet.length} symbols, length ${len}: median ${ratios[200].toFixed(2)} of the true entropy`);
    }
  }
});

test('master password gate: 5+ random words pass, 4 do not (fixed examples, so the test is deterministic)', () => {
  assert.equal(isAcceptableMaster('abacus-abdomen-abide-ablaze'), false); // 4 words ~ 52 bits
  assert.equal(isAcceptableMaster('abacus-abdomen-abide-ablaze-able'), true); // 5 words ~ 64 bits
  assert.equal(isAcceptableMaster(generatePassphrase({ words: 6 })), true);
  assert.ok(MASTER_MIN_BITS >= 50);
});

test('long random passwords are not underestimated by more than ~40%', () => {
  for (const len of [12, 16, 20, 24]) {
    const ideal = len * Math.log2(75); // the generator draws from 26+26+10+13 symbols
    for (let i = 0; i < 400; i++) {
      const { bits } = estimate(generatePassword({ length: len }));
      assert.ok(bits >= 0.6 * ideal, `len ${len}: ${bits} < 60% of ${ideal.toFixed(1)}`);
    }
  }
});

test('the master gate also enforces a minimum length', () => {
  assert.equal(isAcceptableMaster('Zk8$mQ2@vL'), false); // strong-looking but only 10 characters
  assert.equal(isAcceptableMaster('Zk8$mQ2@vL9#xR4!'), true);
});

// ---- generator ---------------------------------------------------------------------------------

test('the word list is the EFF large list: 7,776 unique words; the pool drops the 4 hyphenated ones', () => {
  assert.equal(WORDS.length, 7776);
  assert.equal(new Set(WORDS).size, 7776);
  assert.equal(POOL.length, 7772);
  assert.ok(POOL.every((w) => /^[a-z]{3,9}$/.test(w)));
});

test('randomInt is uniform (no modulo bias) and validates its input', () => {
  const n = 70_000;
  const counts = new Array(7).fill(0);
  for (let i = 0; i < n; i++) counts[randomInt(7)]++;
  const sigma = Math.sqrt(n * (1 / 7) * (6 / 7));
  for (const c of counts) assert.ok(Math.abs(c - n / 7) < 6 * sigma, `bucket ${c} outside 6 sigma of ${n / 7}`);
  assert.equal(randomInt(1), 0);
  for (const bad of [0, -1, 1.5, NaN, 2 ** 40]) assert.throws(() => randomInt(bad), RangeError);
});

test('passwords have the requested length and contain every selected character class', () => {
  for (let i = 0; i < 500; i++) {
    const pw = generatePassword({ length: 16 });
    assert.equal(pw.length, 16);
    assert.ok(/[a-z]/.test(pw) && /[A-Z]/.test(pw) && /[0-9]/.test(pw) && /[!@#$%^&*\-_=+?]/.test(pw), pw);
  }
  assert.equal(generatePassword({ length: 3, lower: true, upper: true, digits: true, symbols: true }).length, 4, 'length is raised to fit one of each class');
  assert.equal(generatePassword({ length: 500 }).length, 128);
  assert.match(generatePassword({ length: 30, upper: false, digits: false, symbols: false }), /^[a-z]{30}$/);
  assert.match(generatePassword({ lower: false, upper: false, digits: false, symbols: false }), /^[a-z]+$/, 'no class selected falls back to lowercase');
});

test('"readable" drops look-alike characters', () => {
  for (let i = 0; i < 300; i++) assert.doesNotMatch(generatePassword({ length: 40, readable: true }), /[O0Il1o]/);
});

test('required characters are not stuck at the start (regression: v1 always put them first)', () => {
  // length 4 with four classes = exactly one character per class, so each class must land in position 0 about 25% of the time
  const n = 20_000;
  const first = { lower: 0, upper: 0, digit: 0, symbol: 0 };
  for (let i = 0; i < n; i++) {
    const c = generatePassword({ length: 4 })[0];
    first[/[a-z]/.test(c) ? 'lower' : /[A-Z]/.test(c) ? 'upper' : /[0-9]/.test(c) ? 'digit' : 'symbol']++;
  }
  const sigma = Math.sqrt(n * 0.25 * 0.75);
  for (const [k, c] of Object.entries(first)) assert.ok(Math.abs(c - n / 4) < 6 * sigma, `${k} appears first ${c} times`);
});

test('passphrases: word count, separator, capitalisation, bounds', () => {
  assert.equal(generatePassphrase().split('-').length, 6);
  assert.equal(generatePassphrase({ words: 4, separator: ' ' }).split(' ').length, 4);
  assert.match(generatePassphrase({ words: 3, capitalize: true }), /^[A-Z][a-z]+-[A-Z][a-z]+-[A-Z][a-z]+$/);
  assert.equal(generatePassphrase({ words: 1 }).split('-').length, 3);
  assert.equal(generatePassphrase({ words: 99 }).split('-').length, 12);
  for (let i = 0; i < 200; i++) assert.ok(generatePassphrase().split('-').every((w) => POOL.includes(w)));
  assert.ok(Math.abs(passphraseBits(6) - 77.5) < 0.1);
});
