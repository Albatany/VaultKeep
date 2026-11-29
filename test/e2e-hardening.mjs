// What a hostile page, or a hostile process on the same machine, can and cannot do to the running app.
// These checks use window.vk and the main process only, so they do not depend on the UI markup.
import assert from 'node:assert/strict';
import path from 'node:path';
import { launch, rmrf, ROOT } from './e2e-lib.mjs';

const results = [];
const withTimeout = (promise, ms, name) => Promise.race([promise, new Promise((_, reject) => setTimeout(() => reject(new Error(`timed out after ${ms} ms`)), ms))]);
const check = async (name, fn) => {
  try {
    await withTimeout(fn(), 20_000, name);
    results.push(['ok', name]);
  } catch (err) {
    results.push(['FAIL', name, err.message.split('\n')[0]]);
  }
  const [status, , why] = results.at(-1);
  console.log(`${status === 'ok' ? '  ok  ' : ' FAIL '} ${name}${why ? `\n        ${why}` : ''}`);
};

const { electronApp, page, dir, close } = await launch();
try {
  await check('the page starts on our own origin and the main process serves it', async () => {
    assert.equal(page.url(), 'app://vault/');
    assert.equal(await page.evaluate(() => window.isSecureContext), true);
  });

  await check('the bridge exposes a fixed, frozen list of calls and no Node or Electron objects', async () => {
    const r = await page.evaluate(() => ({
      keys: Object.keys(window.vk).sort(),
      frozen: Object.isFrozen(window.vk),
      leaks: [typeof require, typeof process, typeof module, typeof ipcRenderer, typeof Buffer, typeof electron],
    }));
    assert.equal(r.frozen, true);
    assert.deepEqual(r.leaks, ['undefined', 'undefined', 'undefined', 'undefined', 'undefined', 'undefined']);
    for (const k of ['state', 'create', 'unlock', 'list', 'reveal', 'copy', 'erase']) assert.ok(r.keys.includes(k), k);
    assert.ok(!r.keys.includes('invoke') && !r.keys.includes('send'), 'no generic channel');
  });

  await check('a fresh install reports the setup phase', async () => {
    const s = await page.evaluate(() => window.vk.state());
    assert.equal(s.phase, 'setup');
    assert.equal(s.ok, true);
  });

  await check('the app knows when Chromium\'s sandbox is off (these tests pass --no-sandbox) and says so on the lock screen', async () => {
    const s = await page.evaluate(() => window.vk.state());
    assert.equal(s.sandbox, false);
    await page.waitForSelector('.lock__warn');
    assert.match(await page.locator('.lock__warn').innerText(), /without the browser sandbox/);
  });

  await check('CSP: inline handlers, eval and inline style attributes do nothing', async () => {
    const r = await page.evaluate(async () => {
      document.body.insertAdjacentHTML('beforeend', '<img id="x" src="data:image/gif;base64,R0lGODlhAQABAAAAACw=" onload="window.__inline=1" onerror="window.__inline=1">');
      await new Promise((res) => setTimeout(res, 150));
      let evalBlocked = false;
      try {
        // eslint-disable-next-line no-eval
        eval('1+1');
      } catch {
        evalBlocked = true;
      }
      const el = document.createElement('div');
      el.setAttribute('style', 'width: 123px');
      document.body.append(el);
      return { inline: window.__inline === undefined, evalBlocked, styleAttrBlocked: getComputedStyle(el).width !== '123px' };
    });
    assert.deepEqual(r, { inline: true, evalBlocked: true, styleAttrBlocked: true });
  });

  await check('CSP: the page cannot reach any server, not even with fetch, XHR, WebSocket or an image', async () => {
    const r = await page.evaluate(async () => {
      const out = {};
      out.fetch = await fetch('https://example.com/').then(() => 'reached', () => 'blocked');
      out.xhr = await new Promise((res) => {
        const x = new XMLHttpRequest();
        x.onload = () => res('reached');
        x.onerror = () => res('blocked');
        try {
          x.open('GET', 'https://example.com/');
          x.send();
        } catch {
          res('blocked');
        }
      });
      out.ws = await new Promise((res) => {
        try {
          const w = new WebSocket('wss://example.com/');
          w.onopen = () => res('reached');
          w.onerror = () => res('blocked');
        } catch {
          res('blocked');
        }
      });
      out.img = await new Promise((res) => {
        const i = new Image();
        i.onload = () => res('reached');
        i.onerror = () => res('blocked');
        i.src = 'https://example.com/favicon.ico';
      });
      return out;
    });
    assert.deepEqual(r, { fetch: 'blocked', xhr: 'blocked', ws: 'blocked', img: 'blocked' });
  });

  await check('the window session refuses non-app requests even without CSP (second layer)', async () => {
    const status = await electronApp.evaluate(async ({ session }) => {
      try {
        await session.fromPartition('vk-ui').fetch('https://example.com/');
        return 'reached';
      } catch {
        return 'blocked';
      }
    });
    assert.equal(status, 'blocked');
  });

  await check('the network session (site icons, breach check) refuses http, odd ports, IP addresses and local names before anything is sent', async () => {
    const r = await electronApp.evaluate(async ({ session }) => {
      const http = process.getBuiltinModule('node:http');
      const hits = [];
      const server = http.createServer((req, res) => {
        hits.push(req.url);
        res.end('reached');
      });
      await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
      const port = server.address().port;
      const ses = session.fromPartition('vk-net'); // the same session main.js uses for its own requests
      const urls = {
        loopbackHttp: `http://127.0.0.1:${port}/favicon.ico`,
        loopbackHttps: `https://127.0.0.1:${port}/favicon.ico`,
        lanNameTrailingDot: 'https://router.lan./favicon.ico',
        localhostTrailingDot: `https://localhost.:${port}/favicon.ico`,
        plainHttpPublicName: 'http://example.org/favicon.ico',
        oddPort: 'https://example.org:8443/favicon.ico',
      };
      const out = {};
      for (const [name, url] of Object.entries(urls)) {
        try {
          await ses.fetch(url, { signal: AbortSignal.timeout(3000) });
          out[name] = 'reached';
        } catch (err) {
          out[name] = String(err.message);
        }
      }
      server.close();
      return { out, hits };
    });
    // ERR_BLOCKED_BY_CLIENT is the request filter itself; a DNS or connection error would mean the request had been tried
    for (const [name, message] of Object.entries(r.out)) assert.match(message, /ERR_BLOCKED_BY_CLIENT/, `${name}: ${message}`);
    assert.deepEqual(r.hits, [], 'the local server was never contacted');
  });

  await check('assumption behind that filter: Electron shows each redirect hop to it, so a site cannot bounce the app somewhere refused', async () => {
    const r = await electronApp.evaluate(async ({ session }) => {
      const http = process.getBuiltinModule('node:http');
      const hits = [];
      let port = 0;
      const server = http.createServer((req, res) => {
        hits.push(req.url);
        if (req.url === '/start') {
          res.writeHead(302, { location: `http://localhost:${port}/hop` });
          res.end();
        } else res.end('reached');
      });
      await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
      port = server.address().port;
      const ses = session.fromPartition('redirect-hop-check'); // a throwaway session with the same kind of filter
      ses.webRequest.onBeforeRequest((details, cb) => cb({ cancel: new URL(details.url).hostname === 'localhost' })); // the first hop is allowed, the second is not
      let outcome;
      try {
        await ses.fetch(`http://127.0.0.1:${port}/start`);
        outcome = 'followed';
      } catch (err) {
        outcome = String(err.message);
      }
      server.close();
      return { outcome, hits };
    });
    assert.match(r.outcome, /ERR_BLOCKED_BY_CLIENT/);
    assert.deepEqual(r.hits, ['/start'], 'the redirect target was never requested');
  });

  await check('the app:// handler serves renderer files with a CSP and refuses everything else', async () => {
    const probe = await electronApp.evaluate(async ({ session }) => {
      const ses = session.fromPartition('vk-ui');
      const get = async (u) => {
        try {
          const r = await ses.fetch(u);
          return { status: r.status, csp: r.headers.get('content-security-policy') ?? '', type: r.headers.get('content-type') ?? '' };
        } catch {
          return { status: 'blocked' }; // refused by the session's request filter before the handler ever saw it
        }
      };
      return {
        index: await get('app://vault/index.html'),
        root: await get('app://vault/'),
        dotdot: await get('app://vault/%2e%2e/main.js'),
        dotdot2: await get('app://vault/..%2fpackage.json'),
        deep: await get('app://vault/%2e%2e/%2e%2e/etc/passwd'),
        mainjs: await get('app://vault/main.js'),
        license: await get('app://vault/fonts/OFL-JetBrains-Mono.txt'),
        otherHost: await get('app://evil/index.html'),
        font: await get('app://vault/fonts/jetbrains-mono-latin-wght-normal.woff2'),
      };
    });
    assert.equal(probe.index.status, 200);
    assert.equal(probe.root.status, 200);
    assert.match(probe.index.csp, /default-src 'none'/);
    assert.match(probe.index.csp, /connect-src 'none'/);
    assert.match(probe.index.csp, /script-src 'self'/);
    assert.doesNotMatch(probe.index.csp, /unsafe-/);
    for (const k of ['dotdot', 'dotdot2', 'deep', 'mainjs', 'license']) assert.equal(probe[k].status, 404, `${k} -> ${probe[k].status}`);
    assert.equal(probe.otherHost.status, 'blocked', 'another app:// host never reaches the file handler');
    assert.equal(probe.font.status, 200);
    assert.equal(probe.font.type, 'font/woff2');
  });

  await check('IPC: a window that is not ours cannot talk to the vault, even with the same preload', async () => {
    const outcome = await electronApp.evaluate(async ({ BrowserWindow }, preload) => {
      const intruder = new BrowserWindow({ show: false, webPreferences: { sandbox: true, contextIsolation: true, preload } });
      await intruder.loadURL('data:text/html,<title>intruder</title>');
      let result;
      try {
        result = await intruder.webContents.executeJavaScript('window.vk ? window.vk.state().then(() => "ANSWERED", () => "refused") : "no bridge"');
      } finally {
        intruder.destroy();
      }
      return { result };
    }, path.join(ROOT, 'preload.cjs'));
    assert.equal(outcome.result, 'refused', 'the intruder must have the bridge and be refused');
  });

  await check('the page cannot navigate away or open windows', async () => {
    await page.evaluate(() => {
      window.open('https://example.com/');
      location.href = 'https://example.com/';
    });
    await page.waitForTimeout(400);
    assert.equal(page.url(), 'app://vault/');
    assert.equal(electronApp.windows().length, 1);
  });

  await check('permissions (camera, notifications, clipboard read, geolocation) are denied', async () => {
    const r = await page.evaluate(async () => ({
      notify: await Notification.requestPermission(),
      geo: await new Promise((res) => navigator.geolocation.getCurrentPosition(() => res('granted'), () => res('denied'))),
      clip: await navigator.clipboard.readText().then(() => 'granted', () => 'denied'),
      cam: await navigator.mediaDevices.getUserMedia({ video: true }).then(() => 'granted', () => 'denied'),
    }));
    assert.deepEqual(r, { notify: 'denied', geo: 'denied', clip: 'denied', cam: 'denied' });
  });

  await check('web preferences are locked down', async () => {
    const wp = await electronApp.evaluate(({ BrowserWindow }) => {
      const w = BrowserWindow.getAllWindows()[0];
      const p = w.webContents.getLastWebPreferences();
      return { contextIsolation: p.contextIsolation, sandbox: p.sandbox, nodeIntegration: p.nodeIntegration, webSecurity: p.webSecurity, webviewTag: p.webviewTag, devTools: p.devTools };
    });
    assert.equal(wp.contextIsolation, true);
    assert.equal(wp.sandbox, true);
    assert.equal(wp.nodeIntegration, false);
    assert.equal(wp.webSecurity, true);
    assert.equal(wp.webviewTag, false);
  });

  await check('the data folder is private and nothing readable was written yet', async () => {
    const { statSync, readdirSync } = await import('node:fs');
    if (process.platform !== 'win32') assert.equal(statSync(dir).mode & 0o077, 0, 'data folder is not group/world accessible');
    assert.ok(!readdirSync(dir).includes('vault.vk'));
  });
} finally {
  await close().catch(() => {});
  rmrf(dir);
}

const failed = results.filter((r) => r[0] !== 'ok').length;
console.log(`\n${results.length - failed}/${results.length} hardening checks passed`);
process.exit(failed ? 1 : 0);
