import test from 'node:test';
import assert from 'node:assert/strict';
import { mapRows, parseCsv } from '../src/csv.js';

test('parseCsv handles quotes, escaped quotes, embedded commas and newlines, CRLF and a BOM', () => {
  const text = '﻿name,note\r\n"a, b","say ""hi"""\r\n"multi\nline",x\r\n\r\nlast,';
  assert.deepEqual(parseCsv(text), [
    ['name', 'note'],
    ['a, b', 'say "hi"'],
    ['multi\nline', 'x'],
    ['last', ''],
  ]);
});

test('parseCsv: a quote in the middle of an unquoted field is literal; no trailing newline is fine', () => {
  assert.deepEqual(parseCsv('a,5" pipe,c'), [['a', '5" pipe', 'c']]);
  assert.deepEqual(parseCsv(''), []);
  assert.deepEqual(parseCsv('\n\n  ,  \n'), []);
});

test('Chrome export', () => {
  const rows = parseCsv('name,url,username,password,note\nGitHub,https://github.com/login,alba,pw1,"two-factor on"\n');
  const { items } = mapRows(rows);
  assert.deepEqual(items, [{ title: 'GitHub', url: 'https://github.com/login', username: 'alba', password: 'pw1', notes: 'two-factor on', totp: '', tags: [], favorite: false }]);
});

test('Bitwarden export: non-login items are skipped, folder becomes a tag, totp and favorite come across', () => {
  const csv = [
    'folder,favorite,type,name,notes,fields,reprompt,login_uri,login_username,login_password,login_totp',
    'Work,1,login,Jira,,,0,https://jira.example.com,me,pw-jira,GEZDGNBVGY3TQOJQ',
    ',,note,A secure note,secret text,,0,,,,',
    ',0,card,Visa,,,0,,,,',
  ].join('\n');
  const { items } = mapRows(parseCsv(csv));
  assert.equal(items.length, 1);
  assert.deepEqual(items[0], { title: 'Jira', url: 'https://jira.example.com', username: 'me', password: 'pw-jira', notes: '', totp: 'GEZDGNBVGY3TQOJQ', tags: ['Work'], favorite: true });
});

test('LastPass and Firefox shaped exports', () => {
  const lp = mapRows(parseCsv('url,username,password,totp,extra,name,grouping,fav\nhttps://a.com,u,p,,note,A,Shopping,1\n')).items[0];
  assert.deepEqual([lp.title, lp.url, lp.notes, lp.tags, lp.favorite], ['A', 'https://a.com', 'note', ['Shopping'], true]);
  const ff = mapRows(parseCsv('url,username,password,httpRealm,formActionOrigin,guid,timeCreated\nhttps://b.com,u2,p2,,,{x},1\n')).items[0];
  assert.deepEqual([ff.title, ff.url, ff.username, ff.password], ['', 'https://b.com', 'u2', 'p2']); // title is derived later from the URL
});

test('a long folder name is shortened so the whole row is not rejected later', () => {
  const { items } = mapRows(parseCsv('folder,name,login_password\n' + 'F'.repeat(50) + ',X,p\n'));
  assert.equal(items[0].tags[0].length, 24);
});

test('files without a password column, or without rows, are reported', () => {
  assert.equal(mapRows(parseCsv('a,b,c\n1,2,3\n')).error, 'no_password_column');
  assert.equal(mapRows(parseCsv('name,password\n')).error, 'empty');
  assert.equal(mapRows([]).error, 'empty');
});
