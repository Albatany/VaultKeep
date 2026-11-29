// The encrypted vault file and everything that touches it.
//
//   file = JSON { magic, kdf: { alg, N, r, p, salt }, iv, tag, ct }
//   key  = scrypt(NFKC(password), salt)  -> 32 bytes, lives only in memory
//   ct   = AES-256-GCM(key, iv, payload), with the whole header bound in as additional authenticated data
//
// A wrong password and a modified file both fail GCM authentication. The code cannot tell them apart, and neither can an attacker.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { promisify } from 'node:util';

const scrypt = promisify(crypto.scrypt);

export const MAGIC = 'VKV2';
export const DEFAULT_KDF = Object.freeze({ alg: 'scrypt', N: 1 << 17, r: 8, p: 1 }); // OWASP's minimum for scrypt
const MIN_N = 1 << 14;
const MAX_N = 1 << 18; // limits for files we READ: a crafted backup must not make us allocate gigabytes

export class VaultError extends Error {
  constructor(code) {
    super(code);
    this.code = code; // NOT_FOUND | EXISTS | WRONG_PASSWORD | CORRUPT
  }
}

export const files = (dir) => ({
  vault: path.join(dir, 'vault.vk'),
  bak: path.join(dir, 'vault.vk.bak'),
  tmp: path.join(dir, 'vault.vk.tmp'),
  state: path.join(dir, 'state.json'),
  prefs: path.join(dir, 'prefs.json'),
});
export const exists = (dir) => fs.existsSync(files(dir).vault);

// ---- format -----------------------------------------------------------------------------------

const aad = (h) => Buffer.from(`${MAGIC}|${h.kdf.alg}|${h.kdf.N}|${h.kdf.r}|${h.kdf.p}|${h.kdf.salt.toString('hex')}`);

function bytes(value, min, max) {
  const b = typeof value === 'string' ? Buffer.from(value, 'base64') : null;
  if (!b || b.length < min || b.length > max) throw new VaultError('CORRUPT');
  return b;
}

export function parse(buf) {
  let j;
  try {
    j = JSON.parse(buf.toString('utf8'));
  } catch {
    throw new VaultError('CORRUPT');
  }
  const k = j?.kdf;
  if (j?.magic !== MAGIC || k?.alg !== 'scrypt') throw new VaultError('CORRUPT');
  const { N, r, p } = k;
  const sane = Number.isInteger(N) && N >= MIN_N && N <= MAX_N && (N & (N - 1)) === 0 && r === 8 && Number.isInteger(p) && p >= 1 && p <= 4;
  if (!sane) throw new VaultError('CORRUPT');
  return { kdf: { alg: 'scrypt', N, r, p, salt: bytes(k.salt, 16, 64) }, iv: bytes(j.iv, 12, 12), tag: bytes(j.tag, 16, 16), ct: bytes(j.ct, 1, 64 * 2 ** 20) };
}

const serialize = (h) =>
  Buffer.from(
    JSON.stringify({
      magic: MAGIC,
      kdf: { alg: h.kdf.alg, N: h.kdf.N, r: h.kdf.r, p: h.kdf.p, salt: h.kdf.salt.toString('base64') },
      iv: h.iv.toString('base64'),
      tag: h.tag.toString('base64'),
      ct: h.ct.toString('base64'),
    }),
  );

const derive = (password, { N, r, p, salt }) =>
  scrypt(Buffer.from(String(password).normalize('NFKC'), 'utf8'), salt, 32, { N, r, p, maxmem: 256 * N * r });

function seal(key, kdf, plain) {
  const iv = crypto.randomBytes(12); // fresh nonce on every save
  const header = { kdf };
  const c = crypto.createCipheriv('aes-256-gcm', key, iv);
  c.setAAD(aad(header));
  const ct = Buffer.concat([c.update(plain), c.final()]);
  return { kdf, iv, tag: c.getAuthTag(), ct };
}

function unseal(key, h) {
  try {
    const d = crypto.createDecipheriv('aes-256-gcm', key, h.iv);
    d.setAAD(aad(h));
    d.setAuthTag(h.tag);
    return Buffer.concat([d.update(h.ct), d.final()]);
  } catch {
    throw new VaultError('WRONG_PASSWORD');
  }
}

async function unlock(buf, password) {
  const header = parse(buf);
  const key = await derive(password, header.kdf);
  let data;
  try {
    const plain = unseal(key, header);
    try {
      data = JSON.parse(plain.toString('utf8'));
    } finally {
      plain.fill(0);
    }
    if (!Array.isArray(data?.entries)) throw new VaultError('CORRUPT');
  } catch (err) {
    key.fill(0);
    throw err instanceof VaultError ? err : new VaultError('CORRUPT');
  }
  data.icons = data.icons && typeof data.icons === 'object' ? data.icons : {};
  return { key, header, data };
}

// ---- files ------------------------------------------------------------------------------------

const chmod600 = (p) => {
  try {
    fs.chmodSync(p, 0o600);
  } catch {
    /* not supported on this filesystem */
  }
};

// Write to a temp file, flush it to disk, then rename over the vault, so a crash never leaves half a vault.
// The previous version is kept as .bak unless the caller says it must not survive (password change, KDF upgrade).
function writeAtomic(dir, buf, { keepBackup = true } = {}) {
  const f = files(dir);
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  const fd = fs.openSync(f.tmp, 'w', 0o600);
  try {
    fs.writeFileSync(fd, buf);
    fs.fsyncSync(fd);
  } finally {
    fs.closeSync(fd);
  }
  if (keepBackup && fs.existsSync(f.vault)) {
    fs.copyFileSync(f.vault, f.bak);
    chmod600(f.bak);
  }
  fs.renameSync(f.tmp, f.vault);
  if (!keepBackup) fs.rmSync(f.bak, { force: true });
  try {
    const d = fs.openSync(dir, 'r');
    fs.fsyncSync(d);
    fs.closeSync(d);
  } catch {
    /* directories cannot be opened on Windows; the file itself is already flushed */
  }
}

function shred(file) {
  try {
    const fd = fs.openSync(file, 'r+');
    try {
      fs.writeSync(fd, crypto.randomBytes(fs.fstatSync(fd).size));
      fs.fsyncSync(fd);
    } finally {
      fs.closeSync(fd);
    }
  } catch {
    /* missing or unreadable: nothing to overwrite */
  }
  fs.rmSync(file, { force: true });
}

// Overwrite-then-delete is best effort on SSDs and copy-on-write filesystems. It does not need to be perfect:
// the contents are ciphertext, and the only key to them is the password that was just forgotten.
export function erase(dir, extra = []) {
  const f = files(dir);
  [f.vault, f.bak, f.tmp, f.state, ...extra].forEach(shred);
}

export function readFails(dir) {
  try {
    const s = JSON.parse(fs.readFileSync(files(dir).state, 'utf8'));
    return { fails: Number.isInteger(s.fails) && s.fails >= 0 ? s.fails : 0, until: Number(s.until) || 0 };
  } catch {
    return { fails: 0, until: 0 };
  }
}
export const writeFails = (dir, st) => fs.writeFileSync(files(dir).state, JSON.stringify(st), { mode: 0o600 });

// ---- session ----------------------------------------------------------------------------------

export class Session {
  #key = null;
  #dir;

  constructor(dir, key, header, data) {
    this.#dir = dir;
    this.#key = key;
    this.header = header;
    this.data = data;
  }

  #plain() {
    return Buffer.from(JSON.stringify({ v: 1, entries: this.data.entries, icons: this.data.icons }), 'utf8');
  }

  save() {
    const plain = this.#plain();
    try {
      writeAtomic(this.#dir, serialize(seal(this.#key, this.header.kdf, plain)));
    } finally {
      plain.fill(0);
    }
  }

  // New salt, new key. The session only switches to it after the new file is safely on disk.
  async rekey(password, kdf, { dropBackup = true } = {}) {
    const params = { alg: 'scrypt', N: kdf.N, r: kdf.r, p: kdf.p, salt: crypto.randomBytes(32) };
    const key = await derive(password, params);
    const plain = this.#plain();
    try {
      writeAtomic(this.#dir, serialize(seal(key, params, plain)), { keepBackup: !dropBackup });
    } catch (err) {
      key.fill(0);
      throw err;
    } finally {
      plain.fill(0);
    }
    this.#key?.fill(0);
    this.#key = key;
    this.header = { kdf: params };
  }

  async changePassword(current, next, kdf = DEFAULT_KDF) {
    const check = await derive(current, this.header.kdf);
    const same = crypto.timingSafeEqual(check, this.#key);
    check.fill(0);
    if (!same) throw new VaultError('WRONG_PASSWORD');
    // The .bak is encrypted under the old password, so it must not outlive the change.
    await this.rekey(next, this.header.kdf.N > kdf.N ? this.header.kdf : kdf, { dropBackup: true });
  }

  close() {
    this.#key?.fill(0);
    this.#key = null;
    this.data = null;
  }
}

export async function create(dir, password, { kdf = DEFAULT_KDF } = {}) {
  if (exists(dir)) throw new VaultError('EXISTS');
  const s = new Session(dir, null, null, { entries: [], icons: {} });
  await s.rekey(password, kdf);
  return s;
}

export async function open(dir, password, { minKdf = DEFAULT_KDF } = {}) {
  let buf;
  try {
    buf = fs.readFileSync(files(dir).vault);
  } catch {
    throw new VaultError('NOT_FOUND');
  }
  const u = await unlock(buf, password);
  const s = new Session(dir, u.key, u.header, u.data);
  if (u.header.kdf.N < minKdf.N) await s.rekey(password, minKdf); // silently raise an older vault to the current cost
  return s;
}

// ---- backup / restore -------------------------------------------------------------------------

export function exportBackup(dir, dest) {
  fs.copyFileSync(files(dir).vault, dest);
  chmod600(dest);
}

// Reads and checks the header only, so a wrong file type is reported before asking for a password.
export function readBackup(file) {
  if (fs.statSync(file).size > 70 * 2 ** 20) throw new VaultError('CORRUPT');
  const buf = fs.readFileSync(file);
  parse(buf);
  return buf;
}

export async function restore(dir, buf, password, { minKdf = DEFAULT_KDF } = {}) {
  if (exists(dir)) throw new VaultError('EXISTS');
  const u = await unlock(buf, password); // proves the password before anything is written
  writeAtomic(dir, buf, { keepBackup: false });
  const s = new Session(dir, u.key, u.header, u.data);
  if (u.header.kdf.N < minKdf.N) await s.rekey(password, minKdf);
  return s;
}

// ---- v1 migration -----------------------------------------------------------------------------
// v1 stored vault.dat with scrypt N=2^14 and no header authentication. We read it once, write a v2 vault,
// check the v2 file opens, then destroy the weaker v1 file so no second, cheaper-to-crack copy remains.

export const findV1 = (dirs) => dirs.map((d) => path.join(d, 'vault.dat')).find((f) => fs.existsSync(f)) ?? null;

const fromV1 = (e) => {
  const site = String(e?.site ?? '');
  const now = Date.now();
  return {
    id: typeof e?.id === 'string' && e.id ? e.id : crypto.randomUUID(),
    title: site || 'Untitled',
    url: /[./]/.test(site) ? site : '',
    username: String(e?.username ?? ''),
    password: String(e?.password ?? ''),
    totp: '',
    notes: String(e?.notes ?? ''),
    tags: [],
    favorite: false,
    createdAt: Number(e?.createdAt) || now,
    updatedAt: Number(e?.updatedAt) || now,
  };
};

export async function readV1(file, password) {
  let raw;
  try {
    raw = JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    throw new VaultError('CORRUPT');
  }
  for (const k of ['salt', 'verifierIv', 'verifierTag', 'verifierData', 'vaultIv', 'vaultTag', 'vaultData']) {
    if (typeof raw?.[k] !== 'string') throw new VaultError('CORRUPT');
  }
  const key = await scrypt(String(password), Buffer.from(raw.salt, 'base64'), 32, { N: 16384, r: 8, p: 1, maxmem: 64 * 2 ** 20 });
  const dec = (iv, tag, data) => {
    const d = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(iv, 'base64'));
    d.setAuthTag(Buffer.from(tag, 'base64'));
    return Buffer.concat([d.update(Buffer.from(data, 'base64')), d.final()]).toString('utf8');
  };
  try {
    if (dec(raw.verifierIv, raw.verifierTag, raw.verifierData) !== 'VAULTKEEP_OK_V1') throw new Error('verifier');
    const list = JSON.parse(dec(raw.vaultIv, raw.vaultTag, raw.vaultData));
    if (!Array.isArray(list)) throw new Error('shape');
    return list.map(fromV1);
  } catch {
    throw new VaultError('WRONG_PASSWORD');
  } finally {
    key.fill(0);
  }
}

export async function migrateV1(dir, v1File, password, { kdf = DEFAULT_KDF } = {}) {
  const entries = await readV1(v1File, password);
  const s = await create(dir, password, { kdf });
  s.data.entries = entries;
  s.save();
  const check = await open(dir, password, { minKdf: kdf });
  const complete = check.data.entries.length === entries.length;
  check.close();
  if (!complete) {
    s.close();
    erase(dir); // keep the v1 file: nothing was lost
    throw new VaultError('CORRUPT');
  }
  shred(v1File);
  return s;
}
