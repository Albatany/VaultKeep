// How word-like is a run of letters?
//
// A letter-trigram model, trained on the app's own word list, that prices a string by how likely its letters are
// to follow each other the way they do in words ("albatany" is cheap, "xkqpzwvt" is not). Smoothing is
// Witten-Bell, so every probability is positive and each context's probabilities add up to one.
//
// Why that is a fair price: an attacker who tries strings from most likely to least likely reaches a string of
// probability p after at most 1/p guesses (the more likely ones add up to at most 1). So -log2(p) never
// understates the work of such an attacker, and random letters cost at least as much as uniform ones on
// average (Gibbs' inequality). test/strength.test.js checks both on held-out data.
const END = 26; // "the word ends here", one more symbol after a-z
const SMALL = 1e-9;

export function makeWordModel(words) {
  const tables = [new Map(), new Map(), new Map()]; // what follows 0, 1 or 2 letters: Map context -> counts
  for (const [word, weight = 1] of words) {
    const seq = `^^${word}$`; // ^ pads the start, $ marks the end
    for (let p = 2; p < seq.length; p++) {
      const next = seq[p] === '$' ? END : seq.charCodeAt(p) - 97;
      for (let k = 0; k <= 2; k++) {
        const ctx = seq.slice(p - k, p);
        let row = tables[k].get(ctx);
        if (!row) tables[k].set(ctx, (row = Object.assign(new Float64Array(END + 1), { total: 0, kinds: 0 })));
        if (!row[next]) row.kinds++;
        row[next] += weight;
        row.total += weight;
      }
    }
  }

  // P(next | two letters before it), lower orders feeding the higher ones
  const prob = (ctx, next) => {
    let p = 1 / (END + 1);
    for (let k = 0; k <= 2; k++) {
      const row = tables[k].get(k ? ctx.slice(-k) : '');
      if (row) p = (row[next] + row.kinds * p) / (row.total + row.kinds);
    }
    return Math.max(p, SMALL);
  };

  return {
    // Cost in bits of every prefix of `letters` (a-z only) read as a whole word, so cost[len-1] is the price of
    // the first len letters including the end of the word.
    costs(letters) {
      const out = [];
      let ctx = '^^';
      let sum = 0;
      for (const ch of letters) {
        sum -= Math.log2(prob(ctx, ch.charCodeAt(0) - 97));
        ctx = ctx.slice(-1) + ch;
        out.push(sum - Math.log2(prob(ctx, END)));
      }
      return out;
    },
    // P(next symbol | the two before it) for a-z and then the end of the word. `context` is two characters,
    // with ^ standing for "before the start". The probabilities add up to 1.
    distribution: (context) => Array.from({ length: END + 1 }, (_, next) => prob(context, next)),
  };
}
