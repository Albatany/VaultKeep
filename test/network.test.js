// Favicon and breach-check code with the network replaced by fakes: no real request is ever made.
import test from 'node:test';
import assert from 'node:assert/strict';
import { fetchIcon, isPublicHost, sniff } from '../src/favicon.js';
import { pwnedCounts } from '../src/breach.js';
import { hostOf } from '../src/entries.js';

const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(40, 1)]);
const ICO = Buffer.concat([Buffer.from([0, 0, 1, 0, 1, 0, 16, 16]), Buffer.alloc(40, 2)]);
const SVG = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>');
const HTML = Buffer.from('<!doctype html><html><body>404 not found, but with status 200</body></html>');

const res = (body, { ok = true, url = '' } = {}) => ({ ok, url, body: new Response(body).body });

test('isPublicHost accepts ordinary domains and refuses everything that could point inside a network', () => {
  for (const good of ['github.com', 'accounts.google.com', 'xn--bcher-kva.example.org', 'a.b.co.id', 'GitHub.COM', 'my-site.example.com']) assert.equal(isPublicHost(good), true, good);
  for (const bad of [
    '', 'localhost', 'router', '192.168.1.1', '127.0.0.1', '10.0.0.5', '[::1]', 'nas.local', 'printer.lan', 'wiki.internal', 'dev.test', 'pc.localdomain',
    'a b.com', 'x'.repeat(300) + '.com', 'a'.repeat(64) + '.com', 'evil.com/path', 'user@host.com',
    // a name written with a trailing dot is still the same name to the resolver, so the suffix list must not be sidestepped by it
    'router.lan.', 'localhost.', 'nas.home.', 'printer.local.', 'git.corp.', 'foo.localhost.', 'example.org.',
    'a..b.com', '.example.org', '-a.com', 'a-.com', '0x7f.1', '127.1', '1.2.3.4.', null, undefined, 42,
  ]) {
    assert.equal(isPublicHost(bad), false, JSON.stringify(bad));
  }
});

test('sniff trusts the bytes, not the server: PNG, ICO, JPEG, GIF and WebP only', () => {
  assert.equal(sniff(PNG), 'image/png');
  assert.equal(sniff(ICO), 'image/x-icon');
  assert.equal(sniff(Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(20)])), 'image/jpeg');
  assert.equal(sniff(Buffer.concat([Buffer.from('GIF89a'), Buffer.alloc(20)])), 'image/gif');
  assert.equal(sniff(Buffer.concat([Buffer.from('RIFF'), Buffer.alloc(4), Buffer.from('WEBP'), Buffer.alloc(8)])), 'image/webp');
  assert.equal(sniff(SVG), null);
  assert.equal(sniff(HTML), null);
  assert.equal(sniff(Buffer.alloc(4)), null);
});

test('fetchIcon returns a data URL for a real image and asks only for the two known icon paths', async () => {
  const asked = [];
  const out = await fetchIcon('github.com', async (url, init) => {
    asked.push([url, init.credentials]);
    return res(PNG);
  });
  assert.equal(out, 'data:image/png;base64,' + PNG.toString('base64'));
  assert.deepEqual(asked, [['https://github.com/favicon.ico', 'omit']]); // no cookies are sent or stored
});

test('fetchIcon falls back to apple-touch-icon, and gives up cleanly', async () => {
  const urls = [];
  const out = await fetchIcon('example.org', async (url) => {
    urls.push(url);
    return url.endsWith('.ico') ? res(HTML) : res(PNG);
  });
  assert.ok(out.startsWith('data:image/png'));
  assert.deepEqual(urls, ['https://example.org/favicon.ico', 'https://example.org/apple-touch-icon.png']);
  assert.equal(await fetchIcon('example.org', async () => res(SVG)), null);
  assert.equal(await fetchIcon('example.org', async () => res(PNG, { ok: false })), null);
  assert.equal(await fetchIcon('example.org', async () => { throw new Error('offline'); }), null);
});

test('fetchIcon refuses oversized bodies without reading them all', async () => {
  let pulled = 0;
  const huge = new ReadableStream({
    pull(controller) {
      pulled += 1;
      controller.enqueue(new Uint8Array(32 * 1024).fill(1));
      if (pulled > 1000) controller.close();
    },
  });
  assert.equal(await fetchIcon('example.org', async () => ({ ok: true, url: '', body: huge })), null);
  assert.ok(pulled < 20, `kept reading after the cap (${pulled} chunks)`);
});

test('every way of typing a local name is cleaned by hostOf and then refused by isPublicHost', () => {
  const typed = [
    'router.lan.', 'https://router.lan./admin', 'http://localhost./', 'https://foo.localhost./', 'nas.home.', 'git.corp.', 'printer.local.',
    'https://127.0.0.1./', 'https://127.1/', 'https://2130706433/', 'https://0x7f.0.0.1/', 'https://[::1]/', 'https://[::ffff:127.0.0.1]/', 'https://a..b/', 'https://192.168.0.1/',
  ];
  for (const t of typed) assert.equal(isPublicHost(hostOf(t)), false, t);
});

test('fetchIcon never contacts private hosts, including local names written with a trailing dot', async () => {
  let calls = 0;
  const spy = async () => {
    calls++;
    return res(PNG);
  };
  for (const h of ['192.168.1.1', 'localhost', 'router', 'nas.local', 'router.lan.', 'localhost.']) assert.equal(await fetchIcon(h, spy), null);
  assert.equal(calls, 0);
});

test('fetchIcon also drops a response that reports a private final URL (Electron reports none, so main.js filters every redirect hop itself)', async () => {
  assert.equal(await fetchIcon('example.org', async () => res(PNG, { url: 'https://192.168.0.1/favicon.ico' })), null);
});

test('icon data URLs are real image types, so the UI can put them in <img> safely', async () => {
  const out = await fetchIcon('example.org', async () => res(ICO));
  assert.match(out, /^data:image\/x-icon;base64,[A-Za-z0-9+/=]+$/);
});

// ---- breach check ------------------------------------------------------------------------------

test('pwnedCounts sends only a 5-character hash prefix and reads the matching suffix', async () => {
  // SHA-1("password") = 5BAA61E4C9B93F3F0682250B6CF8331B7EE68FD8
  const requests = [];
  const fake = async (url, init) => {
    requests.push({ url, init });
    return {
      ok: true,
      text: async () => '0018A45C4D1DEF81644B54AB7F969B88D65:1\r\n1E4C9B93F3F0682250B6CF8331B7EE68FD8:9545824\r\n00D4F6E8FA6EECAD2A3AA415EEC418D38EC:0\r\n',
    };
  };
  const out = await pwnedCounts(['password', 'a-long-unique-passphrase-nobody-used'], fake);
  assert.equal(out.get('password'), 9545824);
  assert.equal(out.get('a-long-unique-passphrase-nobody-used') >= 0, true);

  const first = requests.find((r) => r.url.endsWith('/5BAA6'));
  assert.ok(first, 'asked for prefix 5BAA6');
  assert.equal(first.init.headers['Add-Padding'], 'true');
  for (const r of requests) {
    assert.match(r.url, /^https:\/\/api\.pwnedpasswords\.com\/range\/[0-9A-F]{5}$/);
    const sent = r.url.split('/range/')[1]; // everything that depends on the secret is in this one 5-character part
    assert.equal(sent.length, 5);
    assert.ok(!sent.includes('1E4C9B'), 'the rest of the hash never leaves the device');
  }
  assert.equal(requests.length, 2, 'two different passwords, two different prefixes');
});

test('pwnedCounts: one request per distinct prefix, padding rows (count 0) mean "not found", errors surface', async () => {
  let calls = 0;
  const same = async () => {
    calls++;
    return { ok: true, text: async () => 'ABCDEF0123456789ABCDEF0123456789ABC:0\n' };
  };
  const out = await pwnedCounts(['x', 'x', 'x'], same);
  assert.equal(calls, 1);
  assert.equal(out.get('x'), 0);
  await assert.rejects(pwnedCounts(['y'], async () => ({ ok: false, status: 503, text: async () => '' })), /503/);
  await assert.rejects(pwnedCounts(['y'], async () => { throw new Error('offline'); }), /offline/);
});
