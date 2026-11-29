// Heuristic password strength estimate, in bits of guessing work.
//
// Method (the same idea as zxcvbn, much smaller): find the cheapest way to "explain" the password as a
// sequence of guessable pieces (a dictionary word, a year, a digit run, a repeat, a keyboard/alphabet run)
// with any unexplained character costing log2(size of the alphabet the whole password uses).
//
// It is a helper, not a guarantee. Words and passwords are priced by how common they are (the ranked lists in
// dictionary.js: 20k leaked passwords and 30k English and Indonesian words). A word that is on no list is priced by how word-like
// it looks (see wordlike.js) instead of as random letters, but an odd choice can still be overrated. A generated
// passphrase is the safe path.
import { ENGLISH, INDONESIAN, PASSWORDS } from './dictionary.js';
import { WORDS } from './wordlist.js';
import { makeWordModel } from './wordlike.js';

const COMMON = new Set(
  (
    'password passw0rd p@ssw0rd pass pass123 password1 password12 password123 123456 1234567 12345678 123456789 1234567890 12345 1234 ' +
    '111111 000000 123123 654321 666666 121212 112233 7777777 987654321 1q2w3e4r 1q2w3e 1qaz2wsx zaq12wsx qazwsx qwerty qwerty123 qwertyuiop ' +
    'asdfgh asdfghjkl zxcvbn zxcvbnm abc123 abcd1234 abcdef letmein welcome welcome1 admin admin123 administrator root toor login master hello ' +
    'hello123 monkey dragon baseball football soccer hockey basketball superman batman spiderman starwars pokemon naruto iloveyou iloveu ' +
    'loveyou lovely princess sunshine shadow michael jennifer jordan ashley bailey charlie daniel thomas hunter tigger joshua matthew andrew ' +
    'buster ginger summer winter freedom whatever trustno1 secret mustang access flower cheese computer internet google facebook changeme ' +
    'default guest test test123 testing qwe123 azerty sayang rahasia bismillah indonesia jakarta bandung surabaya kucing cantik ganteng sandi ' +
    'katasandi kunci cinta sayangku admin1 rahasia123 password2024 password2025 password2026'
  ).split(' '),
);

// Phrases that circulate as "clever" passphrases. Matched on letters only, spaces ignored.
const PHRASES = ['correct horse battery staple', 'horse battery staple', 'let me in', 'i love you', 'my password', 'open sesame'].map((p) => p.replace(/ /g, ''));

// Very short words, so "mypasswordisbetter" is read as words and not as random letters.
const SHORT = ['a', 'i', 'my', 'is', 'me', 'we', 'it', 'in', 'on', 'at', 'to', 'of', 'be', 'by', 'do', 'go', 'he', 'if', 'no', 'or', 'so', 'up', 'us', 'am', 'an', 'as', 'oh', 'ok'];

// Everyday Indonesian words. The EFF list is English, so without these an Indonesian phrase would look random.
// Words only (no frequency data): this is a hand-written starter list, not a real Indonesian dictionary.
const ID_WORDS = (
  'sayang cinta rahasia selamat pagi malam siang sore bahagia keluarga semarang medan makassar jogja yogyakarta bali garuda merdeka pancasila ' +
  'bangsa negara ibu bapak mama papa adik kakak teman sahabat kekasih pacar sukses juara mantap keren jaya abadi selamanya kamu aku saya kita ' +
  'mereka bunga mawar melati harimau naga elang macan singa kucing anjing ikan burung nasi goreng ayam sate bakso mie soto rendang sambal ' +
  'kopi teh susu rumah sekolah kampus kerja uang emas perak hitam putih merah biru hijau kuning oren abu lucu manis cantik ganteng pintar ' +
  'baik jahat besar kecil panjang pendek tinggi rendah cepat lambat dingin panas hujan angin api air tanah langit bumi matahari bulan bintang ' +
  'laut gunung hutan sungai pantai kota desa jalan pasar toko motor mobil sepeda kereta pesawat kapal ' +
  'budi siti agus dewi putri putra wahyu hendra hendri rizky rizki fitri fitria rina dian andi andika ahmad muhammad abdul rahman rahmat hasan ' +
  'husein ali umar usman fatimah aisyah khadijah yusuf ibrahim ismail zainal nurul nugroho wijaya kusuma saputra pratama pratiwi lestari ' +
  'wulandari utami handayani purnama santoso setiawan susanto hidayat hakim firman fajar galih bayu bagus bambang joko widodo suharto sukarno ' +
  'megawati susilo prabowo subianto ridwan kamil ganjar ratna indah intan mutiara permata cahaya anggun citra dinda farah gita jihan kirana ' +
  'laila maya nadia olivia puspita rani salsa tiara ulfa vina winda yuni zahra aditya arif bima candra dimas farhan gilang haris imam kevin ' +
  'lukman maulana naufal panji raka satria teguh wawan yoga sebuah karena tetapi bahwa sudah belum bisa harus lagi sangat banyak semua orang ' +
  'tahun waktu kehidupan kebahagiaan kesehatan pekerjaan perusahaan pemerintah nusantara jawa sunda batak minang bugis aceh papua sumatera ' +
  'kalimantan sulawesi lombok surabaya jakarta bandung palembang pontianak denpasar tangerang bekasi depok bogor mandiri tokopedia shopee gojek'
).split(' ');

// Price of a word, in bits. People favour common words roughly in proportion to how common they are (Zipf's law), which
// costs about log2(rank) + 3 bits: "this" is cheap, a word 15,000 places down is not. The EFF list is what the
// generator draws from uniformly, so every one of its words costs the same, close to its true 12.9 bits.
const WORD_BITS = 11; // a person picking "a normal word" is closer to 2^11 than to the EFF list's 2^12.9
const log2 = Math.log2;
const BITS = new Map();
const cheaper = (w, bits) => BITS.set(w, Math.min(BITS.get(w) ?? Infinity, bits));
for (const list of [ENGLISH, INDONESIAN]) list.forEach((w, rank) => cheaper(w, log2(rank + 1) + 3));
for (const w of [...[...COMMON].filter((w) => /^[a-z]{3,}$/.test(w)), ...ID_WORDS, ...SHORT]) cheaper(w, WORD_BITS);
for (const w of WORDS) if (/^[a-z]+$/.test(w)) BITS.set(w, WORD_BITS);

// Leaked passwords are priced by rank alone: the 100th most common costs under 8 bits.
const LEAKED = new Map(PASSWORDS.map((w, rank) => [w, log2(rank + 1) + 1]));

// What a word looks like, learned from the same lists. Indonesian counts twice, since there is less of it.
const ID_SET = new Set([...ID_WORDS, ...INDONESIAN]);
const MODEL = makeWordModel([...BITS.keys()].filter((w) => w.length >= 3).map((w) => [w, ID_SET.has(w) ? 2 : 1]));
const LOOKS_LIKE_A_WORD = 5.0; // bits per letter at most. Words and names that are on no list pass it 86-95% of the time (measured on held-out lists); random letters 2% at 5 letters and under 0.5% from 8
const MIN_WORDLIKE = 5; // letters
const MAX_PIECE = 24; // longest dictionary word or leaked password looked for
const pricedAsUnknown = (letters) => 14 + 2 * letters; // as if drawn from a dictionary of about a billion words and names

const LEET = { 0: 'o', 1: 'l', 3: 'e', 4: 'a', 5: 's', 7: 't', '@': 'a', $: 's', '!': 'i' };
const ROWS = ['qwertyuiop', 'asdfghjkl', 'zxcvbnm', '1234567890', 'qwertzuiop', 'azertyuiop'];
const RUNS = [...ROWS, ...ROWS.map((r) => [...r].reverse().join(''))];

const SYMBOL = /[\x20-\x2f\x3a-\x40\x5b-\x60\x7b-\x7e]/;

function poolSize(s) {
  let n = 0;
  if (/[a-z]/.test(s)) n += 26;
  if (/[A-Z]/.test(s)) n += 26;
  if (/[0-9]/.test(s)) n += 10;
  if (SYMBOL.test(s)) n += 33;
  if (/[^\x00-\x7f]/.test(s)) n += 100;
  return n || 1;
}

export const LABELS = ['veryWeak', 'weak', 'fair', 'good', 'strong'];
export const MASTER_MIN_BITS = 56;
export const MASTER_MIN_LENGTH = 12;

// Only the first 256 characters are rated. The work grows with the square of the length, and main.js rates whatever the window
// sends it, so without a limit one long string takes seconds to minutes. A longer password is rated by its start alone, which errs
// toward "weaker"; anything this long that is not repetitive already reaches the 128-bit ceiling within its first 256 characters.
const MAX_RATED = 256;

export function estimate(pw) {
  const s = String(pw ?? '').slice(0, MAX_RATED);
  if (!s) return { bits: 0, score: 0 };
  const chars = [...s];
  const n = chars.length;
  const lower = chars.map((c) => c.toLowerCase());
  const plain = lower.map((c) => LEET[c] ?? c); // what the password says if you read 4 as a, 0 as o ...
  const plains = [plain];
  if (lower.some((c) => c === '1' || c === '!')) plains.push(lower.map((c) => (c === '1' ? 'i' : c === '!' ? 'l' : (LEET[c] ?? c)))); // 1 and ! can stand for i or l
  const readings = [lower, ...plains]; // the password as typed, then read with look-alike digits and symbols as letters
  const brute = log2(poolSize(s));

  const cost = new Array(n + 1).fill(Infinity);
  cost[0] = 0;
  const relax = (i, len, c) => {
    if (cost[i] + c < cost[i + len]) cost[i + len] = cost[i] + c;
  };

  // Letters that read like a word the list does not know ("Albatany", "Tr0ub4dor"): a person picked a name or a
  // misspelt word, which is cheaper to guess than random letters. Capitals and look-alike digits cost extra.
  const unknownWord = (i, reading) => {
    let end = i;
    while (end < n && end - i < 40 && /[a-z]/.test(reading[end])) end++;
    const costs = MODEL.costs(reading.slice(i, end).join(''));
    let swaps = 0;
    let flips = 0;
    let upper = 0;
    let lastCase = null;
    for (let k = 0; k < costs.length; k++) {
      const c = chars[i + k];
      const isUpper = c !== lower[i + k];
      if (isUpper) upper++;
      if (isUpper || c !== c.toUpperCase()) {
        // a letter, so it has a case; digits and symbols standing in for letters have none
        if (lastCase !== null && isUpper !== lastCase) flips++;
        lastCase = isUpper;
      }
      if (lower[i + k] !== reading[i + k]) swaps++;
      const len = k + 1;
      if (len < MIN_WORDLIKE || costs[k] > LOOKS_LIKE_A_WORD * len) continue;
      relax(i, len, Math.min(costs[k], pricedAsUnknown(len)) + 2 + (upper ? 1 + 2 * flips : 0) + 2 * swaps);
    }
  };

  for (let i = 0; i < n; i++) {
    // An unexplained character. Reusing a symbol already seen (a separator) is nearly free.
    relax(i, 1, SYMBOL.test(chars[i]) && chars.indexOf(chars[i]) < i ? 1 : brute);

    // Words and leaked passwords, priced by rank. A capital letter or look-alike digits cost a little extra.
    const texts = readings.map(() => '');
    const swaps = readings.map(() => 0);
    let caps = 0;
    for (let len = 1; len <= Math.min(MAX_PIECE, n - i); len++) {
      const at = i + len - 1;
      if (chars[at] !== lower[at]) caps = 1;
      readings.forEach((reading, r) => {
        texts[r] += reading[at];
        if (reading[at] !== lower[at]) swaps[r]++;
        if (r && texts[r] === texts[0]) return; // nothing was swapped, so the first reading already covered it
        const price = Math.min(len >= 4 ? (LEAKED.get(texts[r]) ?? Infinity) : Infinity, len <= 12 ? (BITS.get(texts[r]) ?? Infinity) : Infinity);
        if (price < Infinity) relax(i, len, price + caps + 2 * swaps[r]);
      });
    }

    for (const reading of plains) if (/[a-z]/.test(reading[i])) unknownWord(i, reading);

    // Digit runs are cheaper than random characters; a plausible year is cheaper still.
    if (/\d/.test(chars[i])) {
      let run = 1;
      while (i + run < n && /\d/.test(chars[i + run])) run++;
      for (let len = 3; len <= run; len++) relax(i, len, len * log2(10));
    }
    if (/^(19|20)\d\d$/.test(chars.slice(i, i + 4).join(''))) relax(i, 4, 7);

    // A short unit repeated: aaaa, abab, xyzxyz.
    for (let u = 1; u <= 4 && i + 2 * u <= n; u++) {
      const unit = chars.slice(i, i + u).join('');
      let k = 1;
      while (i + (k + 1) * u <= n && chars.slice(i + k * u, i + (k + 1) * u).join('') === unit) k++;
      if (k >= 2) relax(i, k * u, u * brute + log2(k));
    }

    // Alphabet or number runs (abc, 987) and keyboard rows (qwerty).
    for (const dir of [1, -1]) {
      let len = 1;
      while (i + len < n && lower[i + len].codePointAt(0) - lower[i + len - 1].codePointAt(0) === dir) len++;
      for (let l = 3; l <= len; l++) relax(i, l, 5 + log2(l));
    }
    for (const row of RUNS) {
      const at = row.indexOf(lower[i]);
      if (at < 0) continue;
      let len = 1;
      while (i + len < n && at + len < row.length && row[at + len] === lower[i + len]) len++;
      for (let l = 3; l <= len; l++) relax(i, l, 5 + log2(l));
    }
  }

  let bits = cost[n];
  const edge = (x) => x.replace(/^[^a-z]+|[^a-z]+$/g, '');
  const text = lower.join('');
  const squashed = text.replace(/[^a-z]/g, '');
  if (COMMON.has(text) || COMMON.has(edge(text)) || COMMON.has(edge(plain.join(''))) || PHRASES.some((p) => squashed.includes(p))) bits = Math.min(bits, 14);
  bits = Math.min(Math.round(bits * 10) / 10, 128);
  // The bands line up with the master password gate: "good" starts where a password is first accepted.
  return { bits, score: bits < 28 ? 0 : bits < 40 ? 1 : bits < MASTER_MIN_BITS ? 2 : bits < 72 ? 3 : 4 };
}

export const isAcceptableMaster = (pw) => pw.length >= MASTER_MIN_LENGTH && estimate(pw).bits >= MASTER_MIN_BITS;
