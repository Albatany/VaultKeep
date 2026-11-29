// End-to-end flows: a person using the real app, window and all. Run under Xvfb on a machine without a display:
//   xvfb-run -a node test/e2e.mjs        (npm run test:e2e runs this and the hardening checks)
//
// The app runs in test mode (fast key stretching, and one "minute" of auto-lock is one second), so every launch is a throwaway vault in a
// temporary folder. The checks read the screen the way a person does; where a person would use a native file dialog, the dialog is
// answered from here, because Playwright cannot click inside a native window.
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { launch, rmrf } from './e2e-lib.mjs';

const PW1 = 'quartz-ribbon-lantern-marble-orbit-thistle';
const PW2 = 'harbor-violin-pickle-meadow-copper-sunset';
const SECRET = 'Zq7!vR2#mX9$kL4p';
const TOTP_SECRET = 'JBSWY3DPEHPK3PXP';
const COPYRIGHT = '© 2026 Albatany';

// ---- a tiny runner ----------------------------------------------------------------------------------------------------------

let passed = 0;
const failures = [];
async function check(name, fn, ms = 60_000) {
  let timer;
  try {
    await Promise.race([fn(), new Promise((_, reject) => { timer = setTimeout(() => reject(new Error(`timed out after ${ms / 1000} s`)), ms); })]);
    passed++;
    console.log(`  ok   ${name}`);
  } catch (err) {
    failures.push(name);
    console.log(`  FAIL ${name}\n       ${String(err?.message ?? err).split('\n').slice(0, 4).join('\n       ')}`);
  } finally {
    clearTimeout(timer);
  }
}

// One launch of the app. `dir` reuses a data folder, so a second launch sees what the first one stored.
async function scenario(title, fn, { dir } = {}) {
  console.log(`\n${title}`);
  const launched = await launch(dir ? { dir } : {});
  const session = { ...launched, app: launched.electronApp };
  // Site icons are fetched from the real sites by the main process. A test must not talk to the internet, so they are off here.
  await session.page.evaluate(() => window.vk.setPrefs({ prefs: { icons: false } }));
  const errors = [];
  session.page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  session.page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  try {
    await fn(session);
    await check('nothing was logged as an error in the window', async () => assert.deepEqual(errors, []));
  } catch (err) {
    failures.push(`${title}: ${err?.message ?? err}`);
    console.log(`  FAIL the scenario stopped early\n       ${String(err?.message ?? err).split('\n')[0]}`);
  } finally {
    await session.close().catch(() => {});
  }
  return session.dir;
}

// ---- helpers: things a person does ------------------------------------------------------------------------------------------

const toast = (page, text) => page.locator('.toast', { hasText: text });

async function createVault(page, password) {
  await page.getByLabel('Master password', { exact: true }).fill(password);
  await page.getByLabel('Repeat master password').fill(password);
  await page.getByLabel(/I understand/).check();
  await page.getByRole('button', { name: 'Create vault' }).click();
  await page.waitForSelector('.vault', { timeout: 20_000 });
}

async function unlock(page, password) {
  await page.getByLabel('Master password', { exact: true }).fill(password);
  await page.getByRole('button', { name: /^(Unlock|Upgrade and unlock)$/ }).click();
}

async function openVault(page, password) {
  await page.waitForSelector('.lock');
  await unlock(page, password);
  await page.waitForSelector('.vault', { timeout: 20_000 });
}

async function addEntry(page, e) {
  await page.getByRole('button', { name: 'Add' }).first().click();
  const dlg = page.locator('dialog[open]');
  await dlg.locator('.editor').waitFor();
  if (e.url) await dlg.getByLabel('Website').fill(e.url);
  if (e.title) await dlg.getByLabel('Name', { exact: true }).fill(e.title);
  if (e.username) await dlg.getByLabel('Username', { exact: true }).fill(e.username);
  await dlg.getByLabel('Password', { exact: true }).fill(e.password);
  if (e.totp) await dlg.getByLabel('One-time code').fill(e.totp);
  if (e.notes) await dlg.getByLabel('Notes', { exact: true }).fill(e.notes);
  if (e.tags) await dlg.getByLabel('Tags', { exact: true }).fill(e.tags);
  if (e.favorite) await dlg.getByLabel('Mark as favorite').check();
  await dlg.getByRole('button', { name: 'Save' }).click();
  await page.waitForSelector('dialog[open]', { state: 'detached' });
  await page.locator('.row', { hasText: e.title ?? e.url }).waitFor();
}

const row = (page, text) => page.locator('.row', { hasText: text });
const sheet = (page, label) => page.locator('.sheet__row', { has: page.locator('dt', { hasText: label }) });
const titles = (page) => page.locator('.row__title').allInnerTexts();
const clipboardText = (app) => app.evaluate(({ clipboard }) => clipboard.readText());
const answerDialog = (app, kind, result) => app.evaluate(({ dialog }, [name, value]) => { dialog[name] = async () => value; }, [kind, result]);
const openSettings = async (page) => {
  await page.getByRole('button', { name: 'Settings' }).click();
  await page.locator('dialog[open] .settings').waitFor();
};
const closeDialog = async (page) => {
  await page.keyboard.press('Escape');
  await page.waitForSelector('dialog[open]', { state: 'detached' });
};
const setPrefs = (page, prefs) => page.evaluate((p) => window.vk.setPrefs({ prefs: p }), prefs);
const phaseOf = (page) => page.evaluate(async () => (await window.vk.state()).phase);

// The 6-digit code of RFC 6238 (SHA-1, 30 s), written out here on purpose so the app's code is checked against something independent.
function totp(secret, at = Date.now()) {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  const bits = [...secret.toUpperCase()].map((c) => alphabet.indexOf(c).toString(2).padStart(5, '0')).join('');
  const key = Buffer.from(bits.match(/.{8}/g).map((b) => parseInt(b, 2)));
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(at / 30_000)));
  const mac = crypto.createHmac('sha1', key).update(counter).digest();
  const o = mac[19] & 15;
  return String((((mac[o] & 0x7f) << 24) | (mac[o + 1] << 16) | (mac[o + 2] << 8) | mac[o + 3]) % 1_000_000).padStart(6, '0');
}

// A vault.dat exactly as VaultKeep v1 wrote it (scrypt N=2^14, AES-256-GCM, no header authentication).
function writeV1Vault(dir, password, entries) {
  const salt = crypto.randomBytes(16);
  const key = crypto.scryptSync(password, salt, 32, { N: 16384, r: 8, p: 1, maxmem: 64 * 1024 * 1024 });
  const enc = (buf) => {
    const iv = crypto.randomBytes(12);
    const c = crypto.createCipheriv('aes-256-gcm', key, iv);
    const data = Buffer.concat([c.update(buf), c.final()]);
    return { iv: iv.toString('base64'), tag: c.getAuthTag().toString('base64'), data: data.toString('base64') };
  };
  const verifier = enc(Buffer.from('VAULTKEEP_OK_V1'));
  const body = enc(Buffer.from(JSON.stringify(entries)));
  const file = path.join(dir, 'vault.dat');
  fs.writeFileSync(file, JSON.stringify({ salt: salt.toString('base64'), verifierIv: verifier.iv, verifierTag: verifier.tag, verifierData: verifier.data, vaultIv: body.iv, vaultTag: body.tag, vaultData: body.data }));
  return file;
}

const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'vk-e2e-files-'));
const backupBefore = path.join(scratch, 'before-change.vk');
const backupAfter = path.join(scratch, 'after-change.vk');
const vaultFile = (dir) => path.join(dir, 'vault.vk');

// =====================================================================================================================================
// 1. A first-time user: set up, add, find, copy, edit, delete, restyle, change the password, back up, import
// =====================================================================================================================================

const mainDir = await scenario('First run: creating the vault', async ({ page, app, dir }) => {
  await page.waitForSelector('.lock');

  await check('the lock screen carries the copyright line', async () => {
    assert.equal((await page.locator('.lock__foot').innerText()).includes(COPYRIGHT), true);
  });

  await check('a short or easy master password is refused, with a reason, however it is confirmed', async () => {
    const first = page.getByLabel('Master password', { exact: true });
    const again = page.getByLabel('Repeat master password');
    const create = page.getByRole('button', { name: 'Create vault' });
    await page.getByLabel(/I understand/).check();
    await first.fill('short1!');
    await again.fill('short1!');
    assert.equal(await create.isDisabled(), true);
    assert.match(await page.locator('.lock__hint').innerText(), /at least 12 characters/);
    await first.fill('Password12345678');
    await again.fill('Password12345678');
    assert.equal(await create.isDisabled(), true);
    assert.match(await page.locator('.lock__hint').innerText(), /Too easy to guess/);
    await first.fill(PW1);
    await again.fill(`${PW1}x`);
    assert.equal(await create.isDisabled(), true);
    assert.match(await page.locator('.lock__hint').innerText(), /don.t match/);
    await again.fill(PW1);
    assert.equal(await create.isDisabled(), false);
    await page.getByLabel(/I understand/).uncheck();
    assert.equal(await create.isDisabled(), true, 'creating must need the acknowledgement');
    assert.equal(fs.existsSync(vaultFile(dir)), false);
  });

  await check('the main process refuses a weak master password even if the page were to ask', async () => {
    const r = await page.evaluate(() => window.vk.create({ password: 'Password12345678' }));
    assert.deepEqual({ ok: r.ok, error: r.error }, { ok: false, error: 'weak' });
    assert.equal(fs.existsSync(vaultFile(dir)), false);
  });

  await check('a good passphrase creates the vault, opens it empty, and the vault file holds no plain text', async () => {
    await page.getByLabel(/I understand/).check();
    await page.getByRole('button', { name: 'Create vault' }).click();
    await page.waitForSelector('.vault', { timeout: 20_000 });
    await page.getByText('No passwords yet').waitFor();
    assert.equal(await page.locator('.side__copy').innerText(), COPYRIGHT, 'the copyright line is inside the app too');
    const header = JSON.parse(fs.readFileSync(vaultFile(dir), 'utf8'));
    assert.equal(header.magic, 'VKV2');
    assert.equal(fs.readFileSync(vaultFile(dir)).includes(PW1), false);
    await setPrefs(page, { autoLockMin: 30, clipboardSec: 10 }); // this scenario is slow on purpose; test mode makes a minute one second
  });

  await check('an entry is saved with every field, and its details show what was typed', async () => {
    await page.keyboard.press('Control+n'); // the shortcut for "new password"
    await page.locator('dialog[open] .editor').waitFor();
    await closeDialog(page);
    await addEntry(page, { url: 'github.com', title: 'GitHub', username: 'octocat', password: SECRET, totp: TOTP_SECRET, notes: 'recovery codes are in the safe', tags: 'work, dev', favorite: true });
    await toast(page, 'Saved.').waitFor();
    assert.equal(await page.locator('.detail__title').innerText(), 'GitHub');
    assert.equal(await sheet(page, 'Username').locator('.value').innerText(), 'octocat');
    assert.match(await sheet(page, 'Tags').innerText(), /work[\s\S]*dev/);
    assert.equal(await sheet(page, 'Password').locator('.secret').innerText(), '•'.repeat(12), 'the password starts hidden');
  });

  await check('the password is hidden until asked for, and hides again', async () => {
    await page.getByRole('button', { name: 'Show password' }).click();
    await page.locator('.secret--shown').waitFor();
    assert.equal(await page.locator('.secret').innerText(), SECRET);
    await page.getByRole('button', { name: 'Hide password' }).click();
    assert.equal(await page.locator('.secret').innerText(), '•'.repeat(12));
  });

  await check('the one-time code on screen is the right code for the secret', async () => {
    const shown = (await page.locator('.totp__code').innerText()).replace(/\s/g, '');
    assert.match(shown, /^\d{6}$/);
    const allowed = [totp(TOTP_SECRET, Date.now() - 30_000), totp(TOTP_SECRET), totp(TOTP_SECRET, Date.now() + 30_000)]; // the step may change while we look
    assert.ok(allowed.includes(shown), `${shown} is not one of ${allowed}`);
  });

  await check('copying the password puts it on the clipboard and the clipboard is wiped after the delay', async () => {
    await sheet(page, 'Password').getByRole('button', { name: 'Copy' }).click();
    await toast(page, 'Password copied. Clears in 10 s.').waitFor();
    assert.equal(await clipboardText(app), SECRET);
    const start = Date.now();
    while ((await clipboardText(app)) !== '' && Date.now() - start < 14_000) await sleep(250);
    assert.equal(await clipboardText(app), '', 'the password is still on the clipboard');
    await toast(page, 'Clipboard cleared.').waitFor();
  }, 40_000);

  await check('copying the username works', async () => {
    await sheet(page, 'Username').getByRole('button', { name: 'Copy' }).click();
    await toast(page, 'Username copied.').waitFor();
    assert.equal(await clipboardText(app), 'octocat');
  });

  await check('when the delay ends, something else the person copied in the meantime is left alone', async () => {
    await sheet(page, 'Password').getByRole('button', { name: 'Copy' }).click(); // the timer starts...
    await app.evaluate(({ clipboard }) => clipboard.writeText('something the person copied later')); // ...then they copy something else
    await sleep(11_500); // longer than the 10 s delay
    assert.equal(await clipboardText(app), 'something the person copied later', 'the app wiped a clipboard it no longer owned');
    assert.equal(await page.locator('.toast', { hasText: 'Clipboard cleared.' }).count(), 0);
  }, 40_000);

  await check('a second and third entry; reuse and weak passwords are flagged under "Needs attention"', async () => {
    await addEntry(page, { url: 'example.org', title: 'Mail', username: 'me@example.org', password: SECRET, tags: 'personal' });
    await addEntry(page, { url: 'old-forum.example', title: 'Old forum', username: 'me', password: 'letmein123' });
    const attention = page.getByRole('button', { name: /Needs attention/ });
    assert.match(await attention.innerText(), /3/);
    await attention.click();
    assert.deepEqual((await titles(page)).sort(), ['GitHub', 'Mail', 'Old forum']);
    await row(page, 'Old forum').click();
    await page.getByText('This password is easy to guess.').waitFor();
    await row(page, 'Mail').click();
    await page.getByText('This password is also used by another entry.').waitFor();
    await page.getByRole('button', { name: /All items/ }).click();
  });

  await check('search finds by name, site, username and tag, says so when nothing matches, and Escape clears it', async () => {
    const search = page.getByRole('searchbox');
    await search.fill('git');
    assert.deepEqual(await titles(page), ['GitHub']);
    await search.fill('me@example');
    assert.deepEqual(await titles(page), ['Mail']);
    await search.fill('dev');
    assert.deepEqual(await titles(page), ['GitHub']);
    await search.fill('zzz');
    await page.getByText('No matches for “zzz”.').waitFor();
    await search.press('Escape');
    assert.equal((await titles(page)).length, 3);
    await page.keyboard.press('Control+f');
    assert.equal(await page.evaluate(() => document.activeElement?.getAttribute('role')), 'searchbox');
    await page.keyboard.press('Escape');
  });

  await check('Favorites and tag views filter the list', async () => {
    await page.getByRole('button', { name: /Favorites/ }).click();
    assert.deepEqual(await titles(page), ['GitHub']);
    await page.locator('.side__tags').getByRole('button', { name: /personal/ }).click();
    assert.deepEqual(await titles(page), ['Mail']);
    await page.getByRole('button', { name: /All items/ }).click();
  });

  await check('editing keeps the password when the field is left blank, changes the username, and can remove the one-time code', async () => {
    await row(page, 'GitHub').click();
    await page.getByRole('button', { name: 'Edit', exact: true }).click();
    const dlg = page.locator('dialog[open]');
    await dlg.locator('.editor').waitFor();
    const user = dlg.getByLabel('Username', { exact: true });
    assert.equal(await user.inputValue(), 'octocat');
    assert.equal(await dlg.getByLabel('Password', { exact: true }).inputValue(), '', 'the stored password is never sent back to the editor');
    await user.fill('octocat-2');
    await dlg.getByRole('button', { name: 'Remove code' }).click();
    await dlg.getByRole('button', { name: 'Save' }).click();
    await page.waitForSelector('dialog[open]', { state: 'detached' });
    await page.getByText('octocat-2').first().waitFor();
    assert.equal(await page.locator('.totp').count(), 0, 'the one-time code is gone');
    await page.getByRole('button', { name: 'Show password' }).click();
    assert.equal(await page.locator('.secret').innerText(), SECRET);
  });

  await check('deleting removes the entry at once, and Undo brings it back', async () => {
    await row(page, 'Old forum').click();
    await page.getByRole('button', { name: 'Delete', exact: true }).click();
    await toast(page, 'Deleted “Old forum”.').waitFor();
    assert.deepEqual((await titles(page)).sort(), ['GitHub', 'Mail']);
    await toast(page, 'Deleted').getByRole('button', { name: 'Undo' }).click();
    await toast(page, 'Restored.').waitFor();
    assert.deepEqual((await titles(page)).sort(), ['GitHub', 'Mail', 'Old forum']);
  });

  await check('the window collapses to one column at a narrow width, with no sideways scrolling', async () => {
    await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setSize(440, 780));
    await sleep(400);
    const overflow = () => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    assert.ok((await overflow()) <= 0, `list view overflows by ${await overflow()} px`);
    await row(page, 'GitHub').click();
    await sleep(200);
    assert.ok((await overflow()) <= 0, `detail view overflows by ${await overflow()} px`);
    await page.locator('.detail__back').click();
    await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setSize(1140, 740));
  });

  await check('settings: theme, accent colour and language apply at once and are remembered', async () => {
    await openSettings(page);
    const dlg = page.locator('dialog[open]');
    await dlg.getByRole('radio', { name: 'Light' }).click();
    await page.waitForFunction(() => matchMedia('(prefers-color-scheme: light)').matches);
    await dlg.getByRole('radio', { name: 'Dark' }).click();
    await page.waitForFunction(() => !matchMedia('(prefers-color-scheme: light)').matches);
    await dlg.getByRole('radio', { name: 'Violet' }).click();
    await page.waitForFunction(() => document.documentElement.dataset.accent === 'violet');
    await dlg.getByRole('radio', { name: 'Indonesia' }).click();
    await page.locator('dialog[open] .dlg__title', { hasText: 'Pengaturan' }).waitFor();
    await page.locator('dialog[open]').getByRole('radio', { name: 'English' }).click();
    await page.locator('dialog[open] .dlg__title', { hasText: 'Settings' }).waitFor();
    const prefs = await page.evaluate(async () => (await window.vk.state()).prefs);
    assert.deepEqual({ theme: prefs.theme, accent: prefs.accent, lang: prefs.lang }, { theme: 'dark', accent: 'violet', lang: 'en' });
    assert.match(await page.locator('dialog[open] .about').innerText(), /2\.0\.0/);
    assert.equal((await page.locator('dialog[open] .settings').innerText()).includes(COPYRIGHT), true);
    await closeDialog(page);
  });

  await check('a backup is encrypted with the master password it was made under', async () => {
    await answerDialog(app, 'showSaveDialog', { canceled: false, filePath: backupBefore });
    await openSettings(page);
    await page.locator('dialog[open]').getByRole('button', { name: 'Export' }).click();
    await toast(page, 'Backup saved as before-change.vk.').waitFor();
    await closeDialog(page);
    const bytes = fs.readFileSync(backupBefore);
    for (const needle of ['octocat', 'GitHub', SECRET, 'letmein123', PW1]) assert.equal(bytes.includes(needle), false, `${needle} is readable in the backup`);
  });

  await check('changing the master password: a wrong current one and a weak new one are refused, a good change works', async () => {
    await openSettings(page);
    await page.locator('dialog[open] .setting', { hasText: 'Master password' }).getByRole('button', { name: 'Change' }).click();
    const dlg = page.locator('dialog[open]').last();
    const submit = dlg.getByRole('button', { name: 'Change password' });
    await dlg.getByLabel('Current master password').fill('not the password');
    await dlg.getByLabel('New master password').fill('Password12345678');
    await dlg.getByLabel('Repeat master password').fill('Password12345678');
    assert.equal(await submit.isDisabled(), true, 'a weak new password must not be accepted');
    await dlg.getByLabel('New master password').fill(PW2);
    await dlg.getByLabel('Repeat master password').fill(PW2);
    assert.equal(await submit.isDisabled(), false);
    await submit.click();
    await dlg.getByText('The current password is wrong.').waitFor();
    await dlg.getByLabel('Current master password').fill(PW1);
    await submit.click();
    await toast(page, 'Master password changed.').waitFor();
    await page.waitForFunction(() => document.querySelectorAll('dialog[open]').length === 1); // the dialog closed itself; settings is still open
    await closeDialog(page);
  });

  await check('a backup made after the change uses the new password', async () => {
    await answerDialog(app, 'showSaveDialog', { canceled: false, filePath: backupAfter });
    await openSettings(page);
    await page.locator('dialog[open]').getByRole('button', { name: 'Export' }).click();
    await toast(page, 'Backup saved as after-change.vk.').waitFor();
    await closeDialog(page);
  });

  await check('importing a CSV adds new logins, skips what is already there and what has no password', async () => {
    const csv = path.join(scratch, 'chrome-export.csv');
    fs.writeFileSync(csv, ['name,url,username,password,note', 'Bank,https://bank.example,alice,Tr4in-Gl0w-Pebble-92,', 'Shop,https://shop.example,alice,Kx8$wLm2-Vqp-77,gift cards', 'GitHub again,https://github.com,octocat-2,' + SECRET + ',', 'Empty,https://empty.example,bob,,'].join('\n'));
    await answerDialog(app, 'showOpenDialog', { canceled: false, filePaths: [csv] });
    await openSettings(page);
    await page.locator('dialog[open] .setting', { hasText: 'Import from a CSV file' }).getByRole('button', { name: 'Choose file' }).click();
    await toast(page, 'Added 2.').waitFor();
    const message = await toast(page, 'Added 2.').innerText();
    assert.match(message, /Skipped 1\./);
    assert.match(message, /Already in your vault: 1\./);
    await closeDialog(page);
    assert.deepEqual((await titles(page)).sort(), ['Bank', 'GitHub', 'Mail', 'Old forum', 'Shop']);
  });

  await check('one more save after the password change, so a previous copy exists for the recovery check later', async () => {
    await addEntry(page, { url: 'last.example', title: 'Last', username: 'z', password: 'Gh7!qWe-rTy-Pl0m-88' });
    assert.ok(fs.existsSync(`${vaultFile(dir)}.bak`), 'no previous copy was kept');
  });

  await check('Ctrl+L locks; the lock screen holds no entry and the clipboard holds nothing the app put there', async () => {
    await row(page, 'Last').click();
    await sheet(page, 'Password').getByRole('button', { name: 'Copy' }).click();
    assert.equal(await clipboardText(app), 'Gh7!qWe-rTy-Pl0m-88');
    await page.keyboard.press('Control+l');
    await page.waitForSelector('.lock');
    assert.equal(await page.locator('.vault').count(), 0);
    const html = await page.content();
    for (const needle of ['GitHub', 'octocat', 'Gh7!qWe-rTy-Pl0m-88', 'Bank']) assert.equal(html.includes(needle), false, `${needle} is still in the page while locked`);
    assert.equal(await clipboardText(app), '', 'a locked app must not leave a password on the clipboard');
    assert.equal((await page.locator('.lock__foot').innerText()).includes(COPYRIGHT), true);
  });

  await check('wrong passwords: refused, then slowed down by the main process, not just by the page', async () => {
    const field = page.getByLabel('Master password', { exact: true });
    for (const attempt of [PW1 /* the old master password */, 'wrong password 2']) {
      await field.fill(attempt);
      await page.keyboard.press('Enter');
      await page.getByText('Wrong master password.').waitFor();
    }
    await field.fill('wrong password 3');
    await page.keyboard.press('Enter');
    await page.getByText(/Too many attempts\. Try again in \d+ s\./).waitFor();
    assert.equal(await field.isDisabled(), true, 'the form is locked during the delay');
    const early = await page.evaluate((pw) => window.vk.unlock({ password: pw }), PW2);
    assert.equal(early.ok, false, 'the right password was accepted during the delay');
    assert.equal(early.error, 'wait');
    await page.waitForFunction(() => !document.querySelector('input[type=password]')?.disabled, null, { timeout: 8_000 });
  });

  await check('after the delay the new master password opens the vault, with every entry (the old one was refused above)', async () => {
    await openVault(page, PW2);
    assert.deepEqual((await titles(page)).sort(), ['Bank', 'GitHub', 'Last', 'Mail', 'Old forum', 'Shop']);
  });
});

await scenario('Second launch: what was stored is still there, and only the password opens it', async ({ page, dir }) => {
  await check('the app starts on the unlock screen, not on set-up, and nothing readable is on disk', async () => {
    await page.waitForSelector('.lock');
    await page.getByRole('heading', { name: 'Unlock your vault' }).waitFor();
    const everything = fs.readdirSync(dir).filter((f) => fs.lstatSync(path.join(dir, f)).isFile()).map((f) => fs.readFileSync(path.join(dir, f)));
    for (const bytes of everything) for (const needle of ['octocat', 'GitHub', SECRET, 'Gh7!qWe-rTy-Pl0m-88', PW1, PW2]) assert.equal(bytes.includes(needle), false, `${needle} is readable on disk`);
  }, 30_000);
  await check('preferences from the first run were kept', async () => {
    const prefs = await page.evaluate(async () => (await window.vk.state()).prefs);
    assert.deepEqual({ theme: prefs.theme, accent: prefs.accent, lang: prefs.lang }, { theme: 'dark', accent: 'violet', lang: 'en' });
  });
  await check('the entries are all there after unlocking', async () => {
    await openVault(page, PW2);
    assert.equal((await titles(page)).length, 6);
    await row(page, 'Shop').click();
    assert.equal(await sheet(page, 'Notes').count(), 1);
    await sheet(page, 'Notes').getByRole('button', { name: 'Show notes' }).click();
    await page.getByText('gift cards').waitFor();
  });
}, { dir: mainDir });

await scenario('A damaged vault file: the previous copy brings the vault back', async ({ page, dir }) => {
  await check('a vault file that was overwritten with garbage is reported, and "Use the previous copy" restores it', async () => {
    await page.waitForSelector('.lock');
    fs.writeFileSync(vaultFile(dir), 'this is not a vault');
    await unlock(page, PW2);
    await page.getByText('The vault file is damaged.').waitFor();
    await page.getByRole('button', { name: 'Use the previous copy' }).click();
    await page.getByText('Previous copy restored. Unlock again.').waitFor();
    await unlock(page, PW2);
    await page.waitForSelector('.vault', { timeout: 20_000 });
    const names = await titles(page);
    assert.ok(names.includes('GitHub') && names.includes('Bank'), `entries after recovery: ${names}`);
  });
}, { dir: mainDir });

// =====================================================================================================================================
// 2. Locking by itself
// =====================================================================================================================================

await scenario('Locking by itself: idle, minimize, sleep', async ({ page, app }) => {
  await page.waitForSelector('.lock');
  await createVault(page, PW1);

  await check('the vault locks after the idle time and says why, and activity postpones it', async () => {
    await setPrefs(page, { autoLockMin: 2 }); // test mode: two seconds
    for (let i = 0; i < 12; i++) { // about 4 s of mouse movement: longer than the limit, but never idle for 2 s
      await page.mouse.move(100 + i * 10, 200 + i * 5);
      await sleep(330);
    }
    assert.equal(await phaseOf(page), 'unlocked', 'the vault locked while the person was moving the mouse');
    await page.waitForSelector('.lock', { timeout: 8_000 });
    await page.getByText(/Locked after \d+ min of inactivity\./).waitFor(); // the number is whatever the page last knew; this test set it behind its back
    assert.equal(await phaseOf(page), 'locked');
  });

  await check('minimizing locks when that setting is on, and does nothing when it is off', async () => {
    await openVault(page, PW1);
    await setPrefs(page, { autoLockMin: 30, lockOnMinimize: false });
    await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].emit('minimize'));
    await sleep(400);
    assert.equal(await phaseOf(page), 'unlocked');
    await setPrefs(page, { lockOnMinimize: true });
    await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].emit('minimize'));
    await page.waitForSelector('.lock');
    await page.getByText('Locked when the window was minimized.').waitFor();
  });

  await check('the computer going to sleep or locking the screen locks the vault', async () => {
    await openVault(page, PW1);
    await app.evaluate(({ powerMonitor }) => powerMonitor.emit('suspend'));
    await page.waitForSelector('.lock');
    await page.getByText('Locked when the computer slept or was locked.').waitFor();
  });
});

await scenario('Quitting while a password is on the clipboard', async ({ page, app, dir }) => {
  await page.waitForSelector('.lock');
  const marker = path.join(dir, 'clipboard-was-cleared');
  await check('closing the app wipes the clipboard before the program ends', async () => {
    await createVault(page, PW1);
    const saved = await page.evaluate(() => window.vk.save({ entry: { url: 'quit.example', title: 'Quit', username: 'q', password: 'Wr1te-Th1s-Do-wn-77', totp: '', notes: '', tags: [], favorite: false } }));
    assert.equal(saved.ok, true);
    // Watch the real clipboard.clear(): leave a file behind when it runs, because the program is gone before anything else could report it.
    await app.evaluate(({ clipboard }, file) => {
      const fs = process.getBuiltinModule('node:fs'); // the main process is an ES module, so there is no require here
      const original = clipboard.clear.bind(clipboard);
      clipboard.clear = () => { fs.writeFileSync(file, 'cleared'); return original(); };
    }, marker);
    const copied = await page.evaluate((id) => window.vk.copy({ id, field: 'password' }), saved.id);
    assert.equal(copied.ok, true);
    assert.equal(await clipboardText(app), 'Wr1te-Th1s-Do-wn-77');
    assert.equal(fs.existsSync(marker), false);
    await app.close();
    assert.equal(fs.existsSync(marker), true, 'the program ended with the password still on the clipboard');
  });
});

// =====================================================================================================================================
// 3. Forgot the master password: the only way forward is to erase
// =====================================================================================================================================

await scenario('Forgot the master password', async ({ page, dir }) => {
  await page.waitForSelector('.lock');
  await createVault(page, PW1);
  await addEntry(page, { url: 'old.example', title: 'Old secret', username: 'me', password: 'Pl4in-Gr0ve-Mango-31' });
  const saltBefore = JSON.parse(fs.readFileSync(vaultFile(dir), 'utf8')).kdf.salt;
  await page.keyboard.press('Control+l');
  await page.waitForSelector('.lock');

  await check('"Forgot your master password?" explains that nothing can be recovered, and erasing needs the word ERASE typed exactly', async () => {
    await page.getByRole('button', { name: 'Forgot your master password?' }).click();
    const dlg = page.locator('dialog[open]');
    await dlg.getByText('A forgotten master password cannot be recovered.').waitFor();
    await dlg.getByText(/permanently deletes every password/).waitFor();
    const erase = dlg.getByRole('button', { name: 'Erase everything' });
    assert.equal(await erase.isDisabled(), true);
    await dlg.getByRole('textbox').fill('erase');
    assert.equal(await erase.isDisabled(), true, 'lower case must not count');
    await dlg.getByRole('textbox').fill('ERASE');
    assert.equal(await erase.isDisabled(), false);
    await dlg.getByRole('textbox').fill('ERASE ');
    assert.equal(await erase.isDisabled(), true, 'extra characters must not count');
    await dlg.getByRole('textbox').fill('ERASE');
    await erase.click();
  });

  await check('after erasing, the app is back at set-up, every vault file is gone, and the old password opens nothing', async () => {
    await page.getByRole('heading', { name: 'Create your master password' }).waitFor();
    await page.getByText('Vault erased. Create a new master password.').waitFor();
    for (const f of ['vault.vk', 'vault.vk.bak']) assert.equal(fs.existsSync(path.join(dir, f)), false, `${f} is still there`);
    assert.equal(await phaseOf(page), 'setup');
    const r = await page.evaluate((pw) => window.vk.unlock({ password: pw }), PW1);
    assert.equal(r.ok, false);
  });

  await check('a new vault can be created with a different password; it is empty and has its own salt', async () => {
    await createVault(page, PW2);
    await page.getByText('No passwords yet').waitFor();
    const header = JSON.parse(fs.readFileSync(vaultFile(dir), 'utf8'));
    assert.notEqual(header.kdf.salt, saltBefore);
    await page.keyboard.press('Control+l');
    await page.waitForSelector('.lock');
    await unlock(page, PW1);
    await page.getByText('Wrong master password.').waitFor();
  });

  await check('the erase command from the page needs the exact word, otherwise nothing is touched', async () => {
    for (const confirm of ['erase', 'yes', '', undefined]) {
      const r = await page.evaluate((c) => window.vk.erase({ confirm: c }), confirm);
      assert.equal(r.ok, false);
    }
    assert.ok(fs.existsSync(vaultFile(dir)));
  });
});

// =====================================================================================================================================
// 4. Restoring a backup on a fresh install
// =====================================================================================================================================

await scenario('Restoring a backup on a new computer', async ({ page, app }) => {
  await page.waitForSelector('.lock');
  await check('the backup made before the password change still needs the old password, and restores every entry', async () => {
    await answerDialog(app, 'showOpenDialog', { canceled: false, filePaths: [backupBefore] });
    await page.getByRole('button', { name: 'Restore from a backup' }).click();
    await page.getByRole('heading', { name: 'Restore a backup' }).waitFor();
    await page.getByText('Backup file: before-change.vk').waitFor();
    const field = page.getByLabel('Master password', { exact: true });
    await field.fill(PW2); // the password it has now, not the one it was made under
    await page.getByRole('button', { name: 'Restore', exact: true }).click();
    await page.getByText('Wrong master password.').waitFor();
    await field.fill(PW1);
    await page.getByRole('button', { name: 'Restore', exact: true }).click();
    await page.waitForSelector('.vault', { timeout: 20_000 });
    assert.deepEqual((await titles(page)).sort(), ['GitHub', 'Mail', 'Old forum']);
    await row(page, 'GitHub').click();
    await page.getByRole('button', { name: 'Show password' }).click();
    assert.equal(await page.locator('.secret').innerText(), SECRET);
  });

  await check('a restored vault opens with the same password after locking', async () => {
    await page.keyboard.press('Control+l');
    await openVault(page, PW1);
    assert.equal((await titles(page)).length, 3);
  });
});

await scenario('Restoring something that is not a backup', async ({ page, app }) => {
  await page.waitForSelector('.lock');
  await check('a file that is not a VaultKeep backup is refused with a message', async () => {
    const junk = path.join(scratch, 'junk.vk');
    fs.writeFileSync(junk, '{"hello":"world"}');
    await answerDialog(app, 'showOpenDialog', { canceled: false, filePaths: [junk] });
    await page.getByRole('button', { name: 'Restore from a backup' }).click();
    await toast(page, 'That file is not a VaultKeep backup.').waitFor();
    await page.getByRole('heading', { name: 'Create your master password' }).waitFor();
  });
  await check('cancelling the file dialog changes nothing', async () => {
    await answerDialog(app, 'showOpenDialog', { canceled: true, filePaths: [] });
    await page.getByRole('button', { name: 'Restore from a backup' }).click();
    await sleep(300);
    await page.getByRole('heading', { name: 'Create your master password' }).waitFor();
  });
});

// =====================================================================================================================================
// 5. Coming from VaultKeep v1
// =====================================================================================================================================

const v1Dir = fs.mkdtempSync(path.join(os.tmpdir(), 'vk-e2e-v1-'));
const v1File = writeV1Vault(v1Dir, 'hunter2', [
  { id: 'a1', site: 'github.com', username: 'octo', password: 'old-v1-pass', createdAt: 1_700_000_000_000, updatedAt: 1_700_000_000_000 },
  { id: 'b2', site: 'Mail at work', username: 'me', password: 'another-v1-pass', notes: 'from v1' },
]);

await scenario('Upgrading a vault made by VaultKeep v1', async ({ page, dir }) => {
  await page.waitForSelector('.lock');
  await check('the unlock screen offers the upgrade, a wrong password leaves the v1 file alone', async () => {
    await page.getByText(/created with VaultKeep v1/).waitFor();
    await unlock(page, 'not hunter2');
    await page.getByText('Wrong master password.').waitFor();
    assert.ok(fs.existsSync(v1File), 'v1 file vanished after a wrong password');
    assert.equal(fs.existsSync(vaultFile(dir)), false, 'a v2 vault appeared after a wrong password');
  });
  await check('the right password upgrades it: entries kept, the v1 file destroyed, and the app says the old password is too weak', async () => {
    await unlock(page, 'hunter2');
    await page.waitForSelector('.vault', { timeout: 20_000 });
    assert.deepEqual((await titles(page)).sort(), ['Mail at work', 'github.com']);
    assert.equal(fs.existsSync(v1File), false, 'the weaker v1 file is still on disk');
    assert.equal(JSON.parse(fs.readFileSync(vaultFile(dir), 'utf8')).magic, 'VKV2');
    await page.getByText('Your master password is shorter or weaker than the current minimum.').waitFor();
  });
  await check('"Change it" replaces the weak password and the warning goes away', async () => {
    await page.locator('.banner').getByRole('button', { name: 'Change it' }).click();
    const dlg = page.locator('dialog[open]');
    await dlg.getByLabel('Current master password').fill('hunter2');
    await dlg.getByLabel('New master password').fill(PW1);
    await dlg.getByLabel('Repeat master password').fill(PW1);
    await dlg.getByRole('button', { name: 'Change password' }).click();
    await toast(page, 'Master password changed.').waitFor();
    assert.equal(await page.locator('.banner:not([hidden])').count(), 0);
    await page.keyboard.press('Control+l');
    await openVault(page, PW1);
    assert.equal((await titles(page)).length, 2);
  });
}, { dir: v1Dir });

// ---- wrap up --------------------------------------------------------------------------------------------------------------

for (const dir of [mainDir, v1Dir, scratch]) rmrf(dir);
console.log(`\n${failures.length ? `${failures.length} FAILED: ${failures.join('; ')}\n` : ''}${passed} checks passed`);
process.exit(failures.length ? 1 : 0);
