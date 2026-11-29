// Smoke test for a packaged build: the unpacked folder, the files inside an AppImage, or an installed program.
//
//   xvfb-run -a node test/e2e-packaged.mjs dist/linux-unpacked/vaultkeep
//
// A packaged VaultKeep has Node's inspector switched off by a fuse, so Playwright's Electron driver cannot attach to
// it. This starts the real binary with Chromium's own debugging port and drives the window like a person would.
import { spawn, spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import { setTimeout as sleep } from 'node:timers/promises';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright-core');

const binary = path.resolve(process.argv[2] ?? 'dist/linux-unpacked/vaultkeep');
if (!fs.existsSync(binary)) {
  console.error(`No program at ${binary}. Build one first (npm run dist:linux) or pass its path.`);
  process.exit(2);
}
const tmpRoot = process.platform !== 'win32' && os.tmpdir().length > 40 ? '/tmp' : os.tmpdir(); // Chromium refuses socket paths over ~100 characters
const dataDir = fs.mkdtempSync(path.join(tmpRoot, 'vk-pkg-'));
const vaultFile = path.join(dataDir, 'vault.vk');
const baseArgs = ['--no-sandbox', '--disable-gpu', '--lang=en-US'];
// VAULTKEEP_TEST makes an unpackaged app use fast, weak settings. A packaged one must ignore it, and the test below proves it.
const env = { ...process.env, TMPDIR: tmpRoot, VAULTKEEP_TEST: '1' };

const freePort = () => new Promise((resolve, reject) => {
  const server = net.createServer().once('error', reject).listen(0, '127.0.0.1', () => {
    const { port } = server.address();
    server.close(() => resolve(port));
  });
});

const port = await freePort();
const child = spawn(binary, [...baseArgs, `--user-data-dir=${dataDir}`, `--remote-debugging-port=${port}`], { env, stdio: ['ignore', 'pipe', 'pipe'] });
let log = '';
child.stdout.on('data', (d) => (log += d));
child.stderr.on('data', (d) => (log += d));
const exited = new Promise((resolve) => child.once('exit', resolve));

let failed = 0;
async function check(name, fn) {
  try {
    await Promise.race([fn(), sleep(30_000).then(() => { throw new Error('timed out after 30 s'); })]);
    console.log(`  ok   ${name}`);
  } catch (err) {
    failed++;
    console.log(`  FAIL ${name}\n       ${String(err?.message ?? err).split('\n')[0]}`);
  }
}

let browser;
let page;
let masterPassword = '';
try {
  for (let i = 0; ; i++) {
    try {
      const r = await fetch(`http://127.0.0.1:${port}/json/version`);
      if (r.ok) break;
    } catch {
      /* not listening yet */
    }
    if (i > 100) throw new Error(`The program did not open its debugging port.\n${log.slice(-800)}`);
    await sleep(200);
  }
  browser = await chromium.connectOverCDP(`http://127.0.0.1:${port}`);
  for (let i = 0; i < 100 && !page; i++) {
    page = browser.contexts().flatMap((c) => c.pages()).find((p) => p.url().startsWith('app://'));
    if (!page) await sleep(200);
  }
  assert.ok(page, 'no window on app://vault/');
  await page.emulateMedia({ colorScheme: null });
  await page.waitForSelector('.lock', { timeout: 15_000 });
  const consoleErrors = [];
  page.on('console', (m) => m.type() === 'error' && consoleErrors.push(m.text()));
  page.on('pageerror', (e) => consoleErrors.push(`pageerror: ${e.message}`));

  await check('the window loads from the app:// origin and the bridge is frozen, with no Node in the page', async () => {
    assert.ok(page.url().startsWith('app://vault/'), page.url());
    const seen = await page.evaluate(() => ({ require: typeof require, process: typeof process, frozen: Object.isFrozen(window.vk), calls: Object.keys(window.vk).length }));
    assert.deepEqual({ require: seen.require, process: seen.process, frozen: seen.frozen }, { require: 'undefined', process: 'undefined', frozen: true });
    assert.ok(seen.calls > 20, `only ${seen.calls} calls on the bridge`);
  });

  await check('a weak master password is refused, and a suggested passphrase creates the vault', async () => {
    const first = page.locator('input').first();
    await first.fill('kucing123');
    assert.equal(await page.getByRole('button', { name: 'Create vault' }).isDisabled(), true);
    await page.getByRole('button', { name: 'Suggest a passphrase' }).click();
    masterPassword = await first.inputValue();
    assert.match(masterPassword, /^([a-z]+-){5}[a-z]+$/);
    await page.getByLabel('I understand').check();
    await page.getByRole('button', { name: 'Create vault' }).click();
    await page.waitForSelector('.vault', { timeout: 20_000 });
    assert.ok(fs.existsSync(vaultFile), 'vault.vk was not written');
  });

  await check('the packaged app ignores VAULTKEEP_TEST and uses the real key stretching (scrypt N = 2^17)', async () => {
    const header = JSON.parse(fs.readFileSync(vaultFile, 'utf8'));
    assert.equal(header.magic, 'VKV2');
    assert.equal(header.kdf.N, 131072);
    if (process.platform !== 'win32') assert.equal(fs.statSync(vaultFile).mode & 0o077, 0, 'the vault file is readable by other users');
  });

  const SECRET_TITLE = 'Zebra-Ledger-9137';
  const SECRET_PASSWORD = 'plain-text-canary-48213';
  await check('an entry added through the window is stored encrypted on disk', async () => {
    await page.getByRole('button', { name: 'Add' }).first().click();
    await page.waitForSelector('dialog[open] .editor');
    await page.locator('dialog[open] input[placeholder="example.com"]').fill('canary.example.com');
    await page.locator('dialog[open]').getByLabel('Name', { exact: true }).fill(SECRET_TITLE);
    await page.locator('dialog[open] input[autocomplete="new-password"]').first().fill(SECRET_PASSWORD);
    await page.getByRole('button', { name: 'Save' }).click();
    await page.waitForSelector('dialog[open]', { state: 'detached' });
    await page.locator('.row', { hasText: SECRET_TITLE }).waitFor();
    await sleep(500); // the save is written before the window is told, but give the file system a moment
    const bytes = fs.readFileSync(vaultFile);
    for (const needle of [SECRET_TITLE, SECRET_PASSWORD, 'canary.example.com', masterPassword]) assert.equal(bytes.includes(needle), false, `"${needle}" is readable in vault.vk`);
  });

  await check('locking hides everything; a wrong password is refused; the right one opens the vault again', async () => {
    await page.getByRole('button', { name: 'Lock' }).click();
    await page.waitForSelector('.lock');
    assert.equal(await page.locator('.vault').count(), 0, 'the vault is still in the page after locking');
    assert.equal((await page.content()).includes(SECRET_TITLE), false, 'an entry title is still in the page after locking');
    const field = page.locator('input[type=password]').first();
    await field.fill('not the password at all');
    await page.keyboard.press('Enter');
    await page.getByText('Wrong master password.').waitFor({ timeout: 10_000 });
    assert.equal(await page.locator('.vault').count(), 0);
    await field.fill(masterPassword);
    await page.keyboard.press('Enter');
    await page.waitForSelector('.vault', { timeout: 20_000 });
    await page.locator('.row', { hasText: SECRET_TITLE }).waitFor();
  });

  await check('the window raised no errors', async () => assert.deepEqual(consoleErrors, []));
} finally {
  await browser?.close().catch(() => {});
  child.kill('SIGTERM');
  await Promise.race([exited, sleep(5000)]);
  if (child.exitCode === null) child.kill('SIGKILL');
}

// The binary was killed, but Chromium's helper processes can still be writing into their folder for a moment, so removing it can fail.
// That says nothing about the check, so wait a little and then give up without failing.
async function removeQuietly(dir) {
  for (let attempt = 0; attempt < 20; attempt++) {
    try {
      fs.rmSync(dir, { recursive: true, force: true });
      return;
    } catch {
      await sleep(500);
    }
  }
}

// Outside the window: the fuses must stop the binary from being used as a plain Node.js.
await check('ELECTRON_RUN_AS_NODE and --inspect have no effect (the fuses are set)', async () => {
  const other = fs.mkdtempSync(path.join(tmpRoot, 'vk-pkg-fuse-'));
  try {
    const run = spawnSync(binary, [...baseArgs, `--user-data-dir=${other}`, '--inspect=0', '-e', "console.log('NODE-WAS-RUN')"], {
      env: { ...env, ELECTRON_RUN_AS_NODE: '1', NODE_OPTIONS: '--require=/nonexistent-preload.js' },
      timeout: 6000,
      killSignal: 'SIGKILL',
      encoding: 'utf8',
    });
    const out = `${run.stdout}${run.stderr}`;
    assert.equal(out.includes('NODE-WAS-RUN'), false, 'the binary ran a Node.js script');
    assert.equal(out.includes('nonexistent-preload'), false, 'NODE_OPTIONS was honoured');
    assert.equal(/DevTools listening|Debugger listening/.test(out), false, 'an inspector was opened');
  } finally {
    await removeQuietly(other);
  }
});

await removeQuietly(dataDir);
console.log(failed ? `\n${failed} packaged check(s) FAILED` : '\nAll packaged checks passed');
process.exit(failed ? 1 : 0);
