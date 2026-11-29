// The two languages must stay in step, and the code must only ask for strings that exist.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { DICTIONARIES, setLang, t } from '../renderer/i18n.js';
import { LABELS } from '../renderer/shared/strength.js';

const RENDERER = path.resolve(import.meta.dirname, '../renderer');
const { en, id } = DICTIONARIES;
const placeholders = (text) => [...text.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();

test('English and Indonesian have exactly the same keys', () => {
  assert.deepEqual(Object.keys(id).sort(), Object.keys(en).sort());
});

test('every string has the same placeholders in both languages and none is empty', () => {
  for (const key of Object.keys(en)) {
    assert.ok(en[key].trim() && id[key].trim(), `${key} is empty`);
    assert.deepEqual(placeholders(id[key]), placeholders(en[key]), `${key}: placeholders differ`);
  }
});

test('every t("key") written in the renderer exists', () => {
  const missing = [];
  for (const file of fs.readdirSync(RENDERER).filter((f) => f.endsWith('.js') && f !== 'i18n.js')) {
    const source = fs.readFileSync(path.join(RENDERER, file), 'utf8');
    for (const m of source.matchAll(/\bt\(\s*'([A-Za-z0-9_]+)'/g)) if (!(m[1] in en)) missing.push(`${file}: ${m[1]}`);
  }
  assert.deepEqual(missing, []);
});

test('keys built at run time are complete', () => {
  const families = {
    strength_: LABELS,
    theme_: ['system', 'dark', 'light'],
    accent_: ['teal', 'violet', 'amber', 'rose'],
    import_error_: ['empty', 'no_password_column', 'too_big', 'too_many'],
  };
  for (const [prefix, names] of Object.entries(families)) for (const name of names) assert.ok(`${prefix}${name}` in en, `${prefix}${name}`);
});

test('t fills placeholders, switches language, and shows the key when a string is missing', () => {
  setLang('en');
  assert.equal(t('unlock_wait', { n: 4 }), 'Too many attempts. Try again in 4 s.');
  setLang('id');
  assert.equal(t('unlock_wait', { n: 4 }), 'Terlalu banyak percobaan. Coba lagi dalam 4 dtk.');
  assert.equal(t('no_such_key'), 'no_such_key');
  setLang('xx'); // unknown language falls back to English
  assert.equal(t('cancel'), 'Cancel');
  setLang('en');
});

test('the copyright line is the same in both languages', () => {
  assert.equal(en.copyright, '© 2026 Albatany');
  assert.equal(id.copyright, '© 2026 Albatany');
});
