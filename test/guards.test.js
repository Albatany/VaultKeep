import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { allowedNetRequest, backoffMs, isTrustedSender, resolveAppPath, safeOpenUrl } from '../src/guards.js';

const ROOT = path.resolve('/srv/app/renderer');

test('resolveAppPath serves files inside the root and defaults to index.html', () => {
  assert.equal(resolveAppPath(ROOT, '/'), path.join(ROOT, 'index.html'));
  assert.equal(resolveAppPath(ROOT, ''), path.join(ROOT, 'index.html'));
  assert.equal(resolveAppPath(ROOT, '/app.js'), path.join(ROOT, 'app.js'));
  assert.equal(resolveAppPath(ROOT, '/shared/strength.js'), path.join(ROOT, 'shared', 'strength.js'));
  assert.equal(resolveAppPath(ROOT, '/fonts/a%20b.woff2'), path.join(ROOT, 'fonts', 'a b.woff2'));
});

test('resolveAppPath refuses every way of leaving the root', () => {
  for (const bad of [
    '/../main.js', '/../../etc/passwd', '/%2e%2e/main.js', '/%2E%2E/%2E%2E/etc/passwd', '/..%2fmain.js', '/shared/../../main.js',
    '/a/..\\..\\main.js', '/%5c..%5cmain.js', '/app.js%00.png', '/%zz', '/..', '/shared/..',
  ]) {
    assert.throws(() => resolveAppPath(ROOT, bad), undefined, bad);
  }
  // a double slash stays inside the root (it is just a relative path), it must not become absolute
  assert.ok(resolveAppPath(ROOT, '//etc/passwd').startsWith(ROOT + path.sep));
});

test('safeOpenUrl allows http(s) only, adds https, and rejects everything that could run code', () => {
  assert.equal(safeOpenUrl('github.com'), 'https://github.com/');
  assert.equal(safeOpenUrl(' https://example.com/login?a=1 '), 'https://example.com/login?a=1');
  assert.equal(safeOpenUrl('http://192.168.1.1:8080/admin'), 'http://192.168.1.1:8080/admin');
  assert.equal(safeOpenUrl('localhost:3000'), 'https://localhost:3000/');
  const bad = [
    'file:///etc/passwd', 'javascript:alert(1)', 'data:text/html,<script>1</script>', 'ms-msdt:/id PCWDiagnostic', 'vscode://x', 'smb://host/share',
    'mailto:a@b.c', 'https://user:pass@example.com/', 'ftp://example.com', 'C:\\Windows\\System32\\calc.exe', '', '   ', null, undefined, 'x'.repeat(3000), 'https://',
  ];
  for (const b of bad) assert.equal(safeOpenUrl(b), null, String(b).slice(0, 40));
});

test('safeOpenUrl invariant: whatever goes in, only null or a credential-free http(s) URL comes out', () => {
  const hostile = ['javascript:1', 'JaVaScRiPt:alert(1)', 'data:,x', 'blob:https://a.b/uuid', 'about:blank', 'chrome://settings', 'tel:+62812', 'sms:123', 'intent://x#Intent;end',
    'x://y', '//evil.com/x', '\\\\server\\share', 'https:\\\\evil.com', 'https://evil.com\\@good.com', 'http://good.com@evil.com', 'https://a b.com', '\n https://a.com', 'https://a.com\n', '%68ttps://a.com'];
  for (const h of hostile) {
    const out = safeOpenUrl(h);
    assert.ok(out === null || (/^https?:\/\//.test(out) && !new URL(out).username && !new URL(out).password), `${JSON.stringify(h)} -> ${out}`);
  }
});

test('backoff: free for 2 failures, then doubling, capped at 5 minutes', () => {
  assert.deepEqual([0, 1, 2, 3, 4, 5, 6].map(backoffMs), [0, 0, 0, 1000, 2000, 4000, 8000]);
  assert.equal(backoffMs(12), 300_000);
  assert.equal(backoffMs(500), 300_000);
});

test('only our own app:// origin is trusted as an IPC sender', () => {
  assert.equal(isTrustedSender('app://vault/index.html'), true);
  assert.equal(isTrustedSender('app://vault/'), true);
  for (const bad of ['app://evil/index.html', 'https://vault/index.html', 'file:///index.html', 'app://vault.evil.com/', 'about:blank', '', 'not a url', undefined]) {
    assert.equal(isTrustedSender(bad), false, String(bad));
  }
});

test('the app itself only makes plain https requests, on the default port, to public-looking names (icons and the breach check)', () => {
  for (const good of ['https://github.com/favicon.ico', 'https://example.org/apple-touch-icon.png', 'https://api.pwnedpasswords.com/range/5BAA6', 'https://a.b.co.id:443/x']) {
    assert.equal(allowedNetRequest(good), true, good);
  }
  const bad = [
    'http://github.com/favicon.ico', 'https://github.com:8443/favicon.ico', 'http://192.168.0.1/cgi-bin/reboot', 'https://192.168.0.1/favicon.ico', 'https://127.0.0.1/', 'https://[::1]/',
    'https://router.lan./favicon.ico', 'https://localhost/', 'https://localhost./', 'https://nas.local/', 'https://printer.lan/', 'https://user:pw@example.org/', 'https://user@example.org/',
    'ftp://example.org/', 'wss://example.org/', 'data:image/png;base64,AAAA', 'app://vault/index.html', 'file:///etc/passwd', 'not a url', '', null, undefined,
  ];
  for (const b of bad) assert.equal(allowedNetRequest(b), false, String(b));
});
