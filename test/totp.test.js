import test from 'node:test';
import assert from 'node:assert/strict';
import { base32Decode, hotp, normalizeTotp, parseTotp, totpNow } from '../src/totp.js';

const S1 = Buffer.from('12345678901234567890');
const S256 = Buffer.from('12345678901234567890123456789012');
const S512 = Buffer.from('1234567890123456789012345678901234567890123456789012345678901234');

test('HOTP matches RFC 4226 appendix D', () => {
  const expected = ['755224', '287082', '359152', '969429', '338314', '254676', '287922', '162583', '399871', '520489'];
  expected.forEach((code, counter) => assert.equal(hotp(S1, counter), code));
});

test('TOTP matches RFC 6238 appendix B for SHA-1, SHA-256 and SHA-512 (8 digits)', () => {
  const table = [
    [59, '94287082', '46119246', '90693936'],
    [1111111109, '07081804', '68084774', '25091201'],
    [1111111111, '14050471', '67062674', '99943326'],
    [1234567890, '89005924', '91819424', '93441116'],
    [2000000000, '69279037', '90698825', '38618901'],
    [20000000000, '65353130', '77737706', '47863826'],
  ];
  for (const [t, a, b, c] of table) {
    const counter = Math.floor(t / 30);
    assert.equal(hotp(S1, counter, { digits: 8, algorithm: 'sha1' }), a, `sha1 @${t}`);
    assert.equal(hotp(S256, counter, { digits: 8, algorithm: 'sha256' }), b, `sha256 @${t}`);
    assert.equal(hotp(S512, counter, { digits: 8, algorithm: 'sha512' }), c, `sha512 @${t}`);
  }
});

test('base32 decoding: case, spaces, dashes and padding are ignored; bad characters throw', () => {
  const b32 = 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ'; // "12345678901234567890"
  assert.deepEqual(base32Decode(b32), S1);
  assert.deepEqual(base32Decode(b32.toLowerCase().replace(/(.{4})/g, '$1 ')), S1);
  assert.deepEqual(base32Decode('MZXW6===').toString(), 'foo');
  assert.throws(() => base32Decode('GEZD1GNB'), /base32/); // 1 is not in the alphabet
});

test('totpNow reports a code, the seconds left and the period', () => {
  const r = totpNow('GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ', 59_000);
  assert.deepEqual(r, { code: '287082', remaining: 1, period: 30 }); // 94287082 -> last 6 digits
  assert.equal(totpNow('GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ', 60_000).remaining, 30);
});

test('otpauth:// URIs carry digits, period and algorithm', () => {
  const uri = 'otpauth://totp/Example:alba@example.com?secret=GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ&issuer=Example&digits=8&period=30&algorithm=SHA1';
  assert.equal(totpNow(uri, 59_000).code, '94287082');
  const p = parseTotp('otpauth://totp/x?secret=GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ&period=60&algorithm=sha256');
  assert.equal(p.period, 60);
  assert.equal(p.algorithm, 'sha256');
});

test('unusable input is rejected', () => {
  for (const bad of ['', 'abc', 'NOT BASE32 !!', 'otpauth://hotp/x?secret=GEZDGNBVGY3TQOJQ', 'otpauth://totp/x?secret=GEZDGNBVGY3TQOJQ&digits=9', 'otpauth://totp/x?secret=GEZDGNBVGY3TQOJQ&period=5', 'otpauth://totp/x?secret=GEZDGNBVGY3TQOJQ&algorithm=MD5', 'otpauth://totp/x']) {
    assert.throws(() => parseTotp(bad), undefined, JSON.stringify(bad));
  }
});

test('normalizeTotp stores a tidy secret and leaves URIs alone', () => {
  assert.equal(normalizeTotp(' gezd gnbv-gy3t qojq '), 'GEZDGNBVGY3TQOJQ');
  const uri = 'otpauth://totp/x?secret=GEZDGNBVGY3TQOJQ&digits=8';
  assert.equal(normalizeTotp(uri), uri);
});
