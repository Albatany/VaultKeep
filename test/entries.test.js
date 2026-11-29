import test from 'node:test';
import assert from 'node:assert/strict';
import { analyzeHealth, hostOf, sanitizeEntry, toMeta } from '../src/entries.js';
import { DEFAULT_PREFS, loadPrefs, sanitizePrefs, savePrefs } from '../src/prefs.js';
import { rm, tmpDir } from './helpers.js';
import path from 'node:path';
import fs from 'node:fs';

const ok = (input, existing) => {
  const r = sanitizeEntry(input, existing, 1000);
  assert.ok(r.ok, JSON.stringify(r));
  return r.entry;
};

test('hostOf extracts a clean host from whatever people type', () => {
  assert.equal(hostOf('https://www.GitHub.com/login'), 'github.com');
  assert.equal(hostOf('github.com'), 'github.com');
  assert.equal(hostOf('http://192.168.1.1:8080'), '192.168.1.1');
  assert.equal(hostOf(''), '');
  assert.equal(hostOf('https://'), '');
});

test('sanitizeEntry builds a complete entry and derives the title from the URL', () => {
  const e = ok({ url: ' https://www.example.com/x ', username: ' alba ', password: ' keep spaces ', tags: [' Work ', 'work', 'Bank'], favorite: true });
  assert.equal(e.title, 'example.com');
  assert.equal(e.url, 'https://www.example.com/x');
  assert.equal(e.username, 'alba');
  assert.equal(e.password, ' keep spaces ', 'passwords are never trimmed');
  assert.deepEqual(e.tags, ['work', 'bank']);
  assert.equal(e.favorite, true);
  assert.match(e.id, /^[0-9a-f-]{36}$/);
  assert.equal(e.createdAt, 1000);
});

test('editing keeps id and createdAt and bumps updatedAt', () => {
  const first = ok({ title: 'A', password: 'p' });
  const next = sanitizeEntry({ title: 'A2', password: 'p2' }, first, 5000).entry;
  assert.equal(next.id, first.id);
  assert.equal(next.createdAt, first.createdAt);
  assert.equal(next.updatedAt, 5000);
});

test('missing or oversized fields are rejected with the field name, never truncated', () => {
  assert.deepEqual(sanitizeEntry({ title: 'A' }), { ok: false, field: 'password' });
  assert.deepEqual(sanitizeEntry({ password: 'p' }), { ok: false, field: 'title' });
  assert.deepEqual(sanitizeEntry({ title: 'A', password: 'x'.repeat(1025) }), { ok: false, field: 'password' });
  assert.deepEqual(sanitizeEntry({ title: 'x'.repeat(121), password: 'p' }), { ok: false, field: 'title' });
  assert.deepEqual(sanitizeEntry({ title: 'A', password: 'p', notes: 'n'.repeat(10_001) }), { ok: false, field: 'notes' });
  assert.deepEqual(sanitizeEntry({ title: 'A', password: 'p', password2: 1, username: 42 }), { ok: false, field: 'username' });
  assert.deepEqual(sanitizeEntry({ title: 'A', password: 'p', tags: Array.from({ length: 9 }, (_, i) => 't' + i) }), { ok: false, field: 'tags' });
  assert.deepEqual(sanitizeEntry({ title: 'A', password: 'p', tags: ['x'.repeat(25)] }), { ok: false, field: 'tags' });
  assert.deepEqual(sanitizeEntry({ title: 'A', password: 'p', totp: 'not base32 !!' }), { ok: false, field: 'totp' });
  assert.deepEqual(sanitizeEntry(null), { ok: false, field: 'password' });
});

test('unknown input fields cannot smuggle data into an entry', () => {
  const e = ok({ title: 'A', password: 'p', __proto__: { admin: true }, id: 'attacker-chosen', createdAt: 1, isAdmin: true });
  assert.equal(e.isAdmin, undefined);
  assert.notEqual(e.id, 'attacker-chosen');
  assert.equal(e.createdAt, 1000);
});

test('totp secrets are normalised on save', () => {
  assert.equal(ok({ title: 'A', password: 'p', totp: ' gezd gnbv gy3t qojq ' }).totp, 'GEZDGNBVGY3TQOJQ');
  assert.equal(ok({ title: 'A', password: 'p', totp: '   ' }).totp, '');
});

test('toMeta never carries the password, the TOTP secret or the notes', () => {
  const e = ok({ title: 'Bank', url: 'bank.example', username: 'me', password: 'S3cr3t-Value-123', totp: 'GEZDGNBVGY3TQOJQ', notes: 'my PIN is 4921' });
  const meta = toMeta(e, { 'bank.example': 'data:image/png;base64,AAA' }, { [e.id]: { weak: true, reused: false } });
  const text = JSON.stringify(meta);
  for (const secret of ['S3cr3t-Value-123', 'GEZDGNBVGY3TQOJQ', 'my PIN is 4921']) assert.ok(!text.includes(secret), `${secret} leaked into metadata`);
  assert.deepEqual(Object.keys(meta).sort(), ['breached', 'favorite', 'hasNotes', 'hasTotp', 'host', 'icon', 'id', 'reused', 'tags', 'title', 'updatedAt', 'url', 'username', 'weak'].sort());
  assert.equal(meta.hasTotp, true);
  assert.equal(meta.hasNotes, true);
  assert.equal(meta.breached, null, 'not checked yet is different from "checked, clean"');
  assert.equal(toMeta(e, {}, { [e.id]: { breached: 0 } }).breached, 0);
  assert.equal(meta.icon, 'data:image/png;base64,AAA');
  assert.equal(meta.weak, true);
});

test('a site called "constructor" or "__proto__" cannot reach Object.prototype through the icon or health lookups', () => {
  for (const url of ['constructor', 'toString', '__proto__', 'hasOwnProperty']) {
    const e = ok({ title: 'x', url, password: 'p' });
    assert.equal(toMeta(e, {}, {}).icon, null, url);
  }
  const e = ok({ title: 'x', password: 'p' });
  e.id = '__proto__';
  const health = analyzeHealth([e]);
  assert.equal(Object.getPrototypeOf(health), null);
  assert.equal(typeof toMeta(e, {}, health).weak, 'boolean');
  assert.doesNotThrow(() => structuredClone(toMeta(ok({ title: 'x', url: 'constructor', password: 'p' }), {}, {}))); // what IPC does to the list
});

test('health: weak and reused passwords are flagged', () => {
  const a = ok({ title: 'A', password: 'password123' });
  const b = ok({ title: 'B', password: 'Zk8$mQ2@vL9#xR4!-unique' });
  const c = ok({ title: 'C', password: 'Zk8$mQ2@vL9#xR4!-unique' });
  const d = ok({ title: 'D', password: 'another-Strong-and-unique-1' });
  const h = analyzeHealth([a, b, c, d]);
  assert.deepEqual(h[a.id], { weak: true, reused: false });
  assert.deepEqual(h[b.id], { weak: false, reused: true });
  assert.deepEqual(h[c.id], { weak: false, reused: true });
  assert.deepEqual(h[d.id], { weak: false, reused: false });
});

test('health stays cheap whatever an import brings: long passwords are rated by their first 64 characters', () => {
  // A CSV may hold 5,000 entries with passwords of up to 1,024 characters. Rating every character took about 85 ms for each
  // password of one repeated character, so 5,000 of them froze the main process for around seven minutes at every unlock and save.
  const hostile = Array.from({ length: 300 }, (_, i) => ok({ title: `T${i}`, password: (i % 2 ? 'a' : '1').repeat(1000) + i }));
  const started = Date.now();
  const h = analyzeHealth(hostile);
  const took = Date.now() - started;
  assert.ok(took < 5000, `300 long passwords took ${took} ms`);
  for (const e of hostile) assert.equal(h[e.id].weak, true, 'a long run of one character is still weak');
  const strong = ok({ title: 'long', password: 't7#Qm2$vXz9!Rt4@k3Vd!9sPq#7Zr2Lm-w8N$bY5&hJ1*cF6^eU0(aG3)xS4_pD2+oL7=iK9-Wc5%Tn8^Hf' });
  assert.equal(analyzeHealth([strong])[strong.id].weak, false, 'a long random password is not flagged');
});

test('health follows an entry that is replaced (the rating of an unchanged entry is reused, a new object is rated again)', () => {
  const a = ok({ title: 'A', password: 'password123' });
  const b = ok({ title: 'B', password: 'Zk8$mQ2@vL9#xR4!-unique' });
  assert.equal(analyzeHealth([a, b])[a.id].weak, true);
  assert.equal(analyzeHealth([a, b])[a.id].weak, true, 'second time, same objects');
  const a2 = sanitizeEntry({ title: 'A', password: 'Qn4%tR8&wK2*hY6!-new-and-unique' }, a, 2000).entry; // same id, new object
  assert.equal(a2.id, a.id);
  const h = analyzeHealth([a2, b]);
  assert.equal(h[a.id].weak, false, 'the new password is rated, not the old one');
  assert.equal(h[b.id].weak, false);
  assert.equal(analyzeHealth([a, b])[a.id].weak, true, 'the old object still has its own rating');
});

// ---- prefs -------------------------------------------------------------------------------------

test('sanitizePrefs keeps valid values, drops unknown keys, and falls back on invalid ones', () => {
  const p = sanitizePrefs({ theme: 'light', accent: 'neon', lang: 'id', autoLockMin: 0, clipboardSec: 30, lockOnMinimize: 'yes', icons: false, evil: 1, __proto__: { x: 1 } });
  assert.deepEqual(p, { ...DEFAULT_PREFS, theme: 'light', lang: 'id', clipboardSec: 30, icons: false });
  assert.equal(p.evil, undefined);
  assert.deepEqual(sanitizePrefs(null), { ...DEFAULT_PREFS });
});

test('there is no way to switch auto-lock off', () => {
  for (const v of [0, -1, null, 'never', 9999, Infinity]) assert.equal(sanitizePrefs({ autoLockMin: v }).autoLockMin, DEFAULT_PREFS.autoLockMin);
});

test('prefs round-trip through a file and a damaged file yields defaults', () => {
  const dir = tmpDir();
  try {
    const f = path.join(dir, 'prefs.json');
    assert.deepEqual(loadPrefs(f), { ...DEFAULT_PREFS });
    savePrefs(f, { theme: 'dark', accent: 'rose' });
    assert.deepEqual(loadPrefs(f), { ...DEFAULT_PREFS, theme: 'dark', accent: 'rose' });
    fs.writeFileSync(f, '{{{{');
    assert.deepEqual(loadPrefs(f), { ...DEFAULT_PREFS });
  } finally {
    rm(dir);
  }
});
