// The letter model behind "does this look like a word?" (renderer/shared/wordlike.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeWordModel } from '../renderer/shared/wordlike.js';
import { WORDS } from '../renderer/shared/wordlist.js';
import { randomInt } from '../renderer/shared/generator.js';

const words = WORDS.filter((w) => /^[a-z]+$/.test(w));
const total = (model, letters) => model.costs(letters).at(-1); // bits, including the end of the word
const perLetter = (model, list) => list.reduce((sum, w) => sum + total(model, w), 0) / list.reduce((sum, w) => sum + w.length, 0);
const alphabet = 'abcdefghijklmnopqrstuvwxyz';

test('every context gives probabilities that add up to 1, including contexts it has never seen', () => {
  const model = makeWordModel(words.map((w) => [w, 1]));
  const contexts = ['^^', ...[...alphabet].map((c) => `^${c}`)];
  for (const a of alphabet) for (const b of alphabet) contexts.push(a + b); // all 676, many unseen ("qx", "zz")
  for (const ctx of contexts) {
    const p = model.distribution(ctx);
    assert.equal(p.length, 27);
    assert.ok(p.every((x) => x > 0), `${ctx}: a zero probability`);
    assert.ok(Math.abs(p.reduce((a, b) => a + b, 0) - 1) < 1e-9, `${ctx}: adds up to ${p.reduce((a, b) => a + b, 0)}`);
  }
});

test('and all the short strings together hold at most probability 1', () => {
  const model = makeWordModel(words.map((w) => [w, 1]));
  let mass = 0;
  const visit = (prefix, depth) => {
    for (const c of alphabet) {
      const s = prefix + c;
      mass += 2 ** -total(model, s);
      if (depth < 3) visit(s, depth + 1);
    }
  };
  visit('', 1);
  assert.ok(mass <= 1 + 1e-9, `mass ${mass}`);
  assert.ok(mass > 0.01, `mass ${mass}`); // and it is not empty either
});

test('held-out words cost far less than uniform letters, and random letters cost at least the uniform 4.70 bits each', () => {
  // Train on nine words in ten, judge on the tenth (the model never saw them).
  const train = words.filter((_, i) => i % 10 !== 0);
  const heldOut = words.filter((_, i) => i % 10 === 0);
  const model = makeWordModel(train.map((w) => [w, 1]));
  assert.ok(perLetter(model, heldOut) < 4.0, `held-out words cost ${perLetter(model, heldOut).toFixed(2)} bits per letter`);

  const random = Array.from({ length: 2000 }, () => Array.from({ length: 8 }, () => alphabet[randomInt(26)]).join(''));
  assert.ok(perLetter(model, random) >= Math.log2(26), `random letters cost ${perLetter(model, random).toFixed(2)} bits per letter`);
});

test('a real word costs less than the same letters scrambled, almost always', () => {
  const heldOut = words.filter((_, i) => i % 10 === 0 && _.length >= 6);
  const model = makeWordModel(words.filter((_, i) => i % 10 !== 0).map((w) => [w, 1]));
  let cheaper = 0;
  for (const w of heldOut) {
    const letters = [...w];
    for (let i = letters.length - 1; i > 0; i--) {
      const j = randomInt(i + 1);
      [letters[i], letters[j]] = [letters[j], letters[i]];
    }
    if (total(model, w) < total(model, letters.join(''))) cheaper++;
  }
  assert.ok(cheaper / heldOut.length > 0.9, `${((100 * cheaper) / heldOut.length).toFixed(0)}% cheaper`);
});

test('costs() gives the price of every prefix, and weights count', () => {
  const model = makeWordModel([['aaa', 1]]);
  const c = model.costs('aaaa');
  assert.equal(c.length, 4);
  assert.ok(c.every((x) => Number.isFinite(x) && x > 0));
  const heavy = makeWordModel([['abc', 50], ['abd', 1]]);
  assert.ok(total(heavy, 'abc') < total(heavy, 'abd'));
});
