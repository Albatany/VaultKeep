import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { DEFAULT_KDF, VaultError, create, erase, exportBackup, exists, files, findV1, migrateV1, open, readBackup, readFails, restore, writeFails } from '../src/vault.js';
import { FAST, rm, tmpDir } from './helpers.js';

const PW = 'correct-horse-battery-staple-42';
const opts = { kdf: FAST };
const openFast = (dir, pw) => open(dir, pw, { minKdf: FAST });
const rejects = (p, code) => assert.rejects(p, (e) => e instanceof VaultError && e.code === code);

async function withDir(fn) {
  const dir = tmpDir();
  try {
    await fn(dir);
  } finally {
    rm(dir);
  }
}

test('create, lock, unlock: entries survive the round trip', () =>
  withDir(async (dir) => {
    const s = await create(dir, PW, opts);
    s.data.entries.push({ id: '1', title: 'GitHub', password: 'hunter2' });
    s.save();
    s.close();
    assert.equal(s.data, null, 'close() drops decrypted data');
    const again = await openFast(dir, PW);
    assert.deepEqual(again.data.entries, [{ id: '1', title: 'GitHub', password: 'hunter2' }]);
    again.close();
  }));

test('the default KDF is scrypt N=2^17 r=8 p=1 and is what a new vault uses', () =>
  withDir(async (dir) => {
    assert.deepEqual({ ...DEFAULT_KDF }, { alg: 'scrypt', N: 131072, r: 8, p: 1 });
    const s = await create(dir, PW);
    const header = JSON.parse(fs.readFileSync(files(dir).vault, 'utf8'));
    assert.deepEqual({ N: header.kdf.N, r: header.kdf.r, p: header.kdf.p }, { N: 131072, r: 8, p: 1 });
    assert.equal(Buffer.from(header.kdf.salt, 'base64').length, 32);
    s.close();
  }));

test('a wrong password is rejected', () =>
  withDir(async (dir) => {
    (await create(dir, PW, opts)).close();
    await rejects(openFast(dir, PW + 'x'), 'WRONG_PASSWORD');
    await rejects(openFast(dir, ''), 'WRONG_PASSWORD');
  }));

test('the plaintext never appears in the file', () =>
  withDir(async (dir) => {
    const s = await create(dir, PW, opts);
    s.data.entries.push({ id: '1', title: 'SecretSiteName', password: 'S3cr3tPassw0rdValue' });
    s.save();
    s.close();
    const raw = fs.readFileSync(files(dir).vault);
    for (const needle of ['SecretSiteName', 'S3cr3tPassw0rdValue', PW]) assert.ok(!raw.includes(needle), `${needle} leaked`);
  }));

test('every byte that matters is authenticated: flipping ciphertext, tag, iv, salt or KDF cost breaks unlocking', () =>
  withDir(async (dir) => {
    (await create(dir, PW, opts)).close();
    const original = fs.readFileSync(files(dir).vault, 'utf8');
    const tamper = (mutate) => {
      const j = JSON.parse(original);
      mutate(j);
      fs.writeFileSync(files(dir).vault, JSON.stringify(j));
    };
    const flip = (b64) => {
      const b = Buffer.from(b64, 'base64');
      b[0] ^= 1;
      return b.toString('base64');
    };
    for (const [name, mutate] of Object.entries({
      ct: (j) => (j.ct = flip(j.ct)),
      tag: (j) => (j.tag = flip(j.tag)),
      iv: (j) => (j.iv = flip(j.iv)),
      salt: (j) => (j.kdf.salt = flip(j.kdf.salt)),
      cost: (j) => (j.kdf.N = j.kdf.N * 2), // an attacker "helpfully" changing N must not yield a working vault either
    })) {
      tamper(mutate);
      await assert.rejects(openFast(dir, PW), (e) => e instanceof VaultError, `${name} tamper must be rejected`);
    }
    fs.writeFileSync(files(dir).vault, original);
    (await openFast(dir, PW)).close(); // the untouched file still works
  }));

test('a crafted file cannot make us allocate huge memory or accept garbage', () =>
  withDir(async (dir) => {
    (await create(dir, PW, opts)).close();
    const j = JSON.parse(fs.readFileSync(files(dir).vault, 'utf8'));
    const write = (obj) => fs.writeFileSync(files(dir).vault, typeof obj === 'string' ? obj : JSON.stringify(obj));
    const started = Date.now();
    for (const bad of [
      { ...j, kdf: { ...j.kdf, N: 2 ** 30 } },
      { ...j, kdf: { ...j.kdf, N: 1 << 10 } },
      { ...j, kdf: { ...j.kdf, N: 3 << 14 } },
      { ...j, kdf: { ...j.kdf, r: 1 } },
      { ...j, kdf: { ...j.kdf, p: 100 } },
      { ...j, kdf: { ...j.kdf, alg: 'pbkdf2' } },
      { ...j, magic: 'NOPE' },
      { ...j, iv: 'AAAA' },
      '{not json',
      '',
    ]) {
      write(bad);
      await rejects(openFast(dir, PW), 'CORRUPT');
    }
    assert.ok(Date.now() - started < 2000, 'bad headers are refused before any key derivation');
  }));

test('each save uses a fresh nonce, so identical data never produces identical ciphertext', () =>
  withDir(async (dir) => {
    const s = await create(dir, PW, opts);
    s.save();
    const a = JSON.parse(fs.readFileSync(files(dir).vault, 'utf8'));
    s.save();
    const b = JSON.parse(fs.readFileSync(files(dir).vault, 'utf8'));
    assert.notEqual(a.iv, b.iv);
    assert.notEqual(a.ct, b.ct);
    s.close();
  }));

test('save keeps the previous version as .bak and leaves no temp file', () =>
  withDir(async (dir) => {
    const s = await create(dir, PW, opts);
    s.data.entries.push({ id: 'a' });
    s.save();
    s.data.entries.push({ id: 'b' });
    s.save();
    assert.ok(fs.existsSync(files(dir).bak));
    assert.ok(!fs.existsSync(files(dir).tmp));
    fs.copyFileSync(files(dir).vault, files(dir).tmp); // park the current one
    fs.copyFileSync(files(dir).bak, files(dir).vault);
    const old = await openFast(dir, PW);
    assert.deepEqual(old.data.entries.map((e) => e.id), ['a'], '.bak is the previous generation and opens with the same password');
    old.close();
    s.close();
  }));

test('files are created owner-only on POSIX', { skip: process.platform === 'win32' }, () =>
  withDir(async (dir) => {
    const s = await create(dir, PW, opts);
    s.save();
    s.save();
    for (const f of [files(dir).vault, files(dir).bak]) assert.equal(fs.statSync(f).mode & 0o777, 0o600, f);
    s.close();
  }));

test('changing the master password: old stops working, new works, the .bak is gone', () =>
  withDir(async (dir) => {
    const s = await create(dir, PW, opts);
    s.data.entries.push({ id: 'x', password: 'p' });
    s.save();
    s.save(); // creates a .bak under the OLD password
    assert.ok(fs.existsSync(files(dir).bak));
    const saltBefore = JSON.parse(fs.readFileSync(files(dir).vault, 'utf8')).kdf.salt;

    await rejects(s.changePassword('not the current one', 'new-password-123456', FAST), 'WRONG_PASSWORD');
    await openFast(dir, PW).then((x) => x.close()); // a failed attempt changed nothing

    await s.changePassword(PW, 'new-password-123456', FAST);
    assert.ok(!fs.existsSync(files(dir).bak), 'a copy under the old password must not survive');
    assert.notEqual(JSON.parse(fs.readFileSync(files(dir).vault, 'utf8')).kdf.salt, saltBefore, 'a new salt is used');
    s.close();
    await rejects(openFast(dir, PW), 'WRONG_PASSWORD');
    const again = await openFast(dir, 'new-password-123456');
    assert.deepEqual(again.data.entries, [{ id: 'x', password: 'p' }]);
    again.close();
  }));

test('NFKC: the same password typed in composed or decomposed form unlocks the same vault', () =>
  withDir(async (dir) => {
    (await create(dir, 'café-café-café', opts)).close();
    (await openFast(dir, 'café-café-café')).close();
  }));

test('an older, cheaper vault is silently raised to the current KDF cost on unlock', () =>
  withDir(async (dir) => {
    (await create(dir, PW, opts)).close(); // N=2^14
    const up = { alg: 'scrypt', N: 1 << 15, r: 8, p: 1 };
    const s = await open(dir, PW, { minKdf: up });
    assert.equal(JSON.parse(fs.readFileSync(files(dir).vault, 'utf8')).kdf.N, 1 << 15);
    assert.ok(!fs.existsSync(files(dir).bak), 'the weaker-KDF copy must not survive the upgrade');
    s.close();
    (await open(dir, PW, { minKdf: up })).close();
  }));

test('create refuses to overwrite an existing vault', () =>
  withDir(async (dir) => {
    (await create(dir, PW, opts)).close();
    await rejects(create(dir, 'another-password-1234', opts), 'EXISTS');
    await openFast(dir, PW).then((s) => s.close());
  }));

test('opening a missing vault reports NOT_FOUND', () =>
  withDir(async (dir) => {
    assert.equal(exists(dir), false);
    await rejects(openFast(dir, PW), 'NOT_FOUND');
  }));

test('erase removes every vault file and the lockout state, and the vault cannot come back', () =>
  withDir(async (dir) => {
    const s = await create(dir, PW, opts);
    s.save();
    s.save();
    writeFails(dir, { fails: 5, until: Date.now() + 1000 });
    s.close();
    erase(dir);
    for (const f of [files(dir).vault, files(dir).bak, files(dir).tmp, files(dir).state]) assert.ok(!fs.existsSync(f), f);
    assert.deepEqual(readFails(dir), { fails: 0, until: 0 });
    await rejects(openFast(dir, PW), 'NOT_FOUND');
    (await create(dir, 'a-brand-new-password-1', opts)).close(); // a fresh start is possible
  }));

test('backup export and restore into an empty directory', () =>
  withDir(async (dir) =>
    withDir(async (other) => {
      const s = await create(dir, PW, opts);
      s.data.entries.push({ id: 'k', password: 'v' });
      s.save();
      s.close();
      const backup = path.join(other, 'my.vkbackup');
      exportBackup(dir, backup);

      const target = path.join(other, 'fresh');
      const buf = readBackup(backup);
      await rejects(restore(target, buf, 'wrong password', { minKdf: FAST }), 'WRONG_PASSWORD');
      assert.ok(!exists(target), 'a failed restore writes nothing');
      const r = await restore(target, buf, PW, { minKdf: FAST });
      assert.deepEqual(r.data.entries, [{ id: 'k', password: 'v' }]);
      r.close();
      await rejects(restore(target, buf, PW, { minKdf: FAST }), 'EXISTS');

      fs.writeFileSync(path.join(other, 'junk.txt'), 'hello');
      assert.throws(() => readBackup(path.join(other, 'junk.txt')), (e) => e.code === 'CORRUPT');
    }),
  ));

// ---- v1 migration ------------------------------------------------------------------------------
// Builds a vault.dat exactly the way v1's main.js did: scrypt N=2^14, AES-256-GCM, no AAD, verifier + payload.
function makeV1(dir, password, entries) {
  const salt = crypto.randomBytes(16);
  const key = crypto.scryptSync(password, salt, 32, { N: 16384, r: 8, p: 1, maxmem: 64 * 1024 * 1024 });
  const enc = (buf) => {
    const iv = crypto.randomBytes(12);
    const c = crypto.createCipheriv('aes-256-gcm', key, iv);
    const data = Buffer.concat([c.update(buf), c.final()]);
    return { iv: iv.toString('base64'), tag: c.getAuthTag().toString('base64'), data: data.toString('base64') };
  };
  const verifier = enc(Buffer.from('VAULTKEEP_OK_V1'));
  const vault = enc(Buffer.from(JSON.stringify(entries)));
  const file = path.join(dir, 'vault.dat');
  fs.writeFileSync(
    file,
    JSON.stringify({ salt: salt.toString('base64'), verifierIv: verifier.iv, verifierTag: verifier.tag, verifierData: verifier.data, vaultIv: vault.iv, vaultTag: vault.tag, vaultData: vault.data }),
  );
  return file;
}

test('v1 vault migrates to v2, keeps every entry, and the weaker v1 file is destroyed', () =>
  withDir(async (dir) => {
    const v1 = makeV1(dir, 'my old v1 password', [
      { id: 'u1', site: 'github.com', username: 'alba', password: 'pw-one', notes: 'n1', createdAt: 111, updatedAt: 222 },
      { id: 'u2', site: 'My Bank', username: '', password: 'pw-two', notes: '', createdAt: 333, updatedAt: 444 },
    ]);
    assert.equal(findV1([path.join(dir, 'nope'), dir]), v1);

    await rejects(migrateV1(dir, v1, 'wrong', { kdf: FAST }), 'WRONG_PASSWORD');
    assert.ok(fs.existsSync(v1) && !exists(dir), 'a failed attempt leaves v1 untouched and creates nothing');

    const s = await migrateV1(dir, v1, 'my old v1 password', { kdf: FAST });
    assert.ok(!fs.existsSync(v1), 'v1 file is gone');
    assert.equal(s.data.entries.length, 2);
    assert.deepEqual(
      s.data.entries.map((e) => [e.id, e.title, e.url, e.username, e.password, e.notes, e.createdAt]),
      [
        ['u1', 'github.com', 'github.com', 'alba', 'pw-one', 'n1', 111],
        ['u2', 'My Bank', '', '', 'pw-two', '', 333],
      ],
    );
    s.close();
    const again = await openFast(dir, 'my old v1 password');
    assert.equal(again.data.entries.length, 2);
    again.close();
  }));

test('a damaged v1 file is reported, not crashed on', () =>
  withDir(async (dir) => {
    const v1 = path.join(dir, 'vault.dat');
    fs.writeFileSync(v1, '{"salt": 5}');
    await rejects(migrateV1(dir, v1, 'x', { kdf: FAST }), 'CORRUPT');
    assert.ok(fs.existsSync(v1));
  }));

test('lockout state round-trips and survives garbage', () =>
  withDir(async (dir) => {
    assert.deepEqual(readFails(dir), { fails: 0, until: 0 });
    writeFails(dir, { fails: 4, until: 12345 });
    assert.deepEqual(readFails(dir), { fails: 4, until: 12345 });
    fs.writeFileSync(files(dir).state, '{"fails":"lots","until":"never"}');
    assert.deepEqual(readFails(dir), { fails: 0, until: 0 });
  }));
