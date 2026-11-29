// Takes the pictures used in the READMEs, from the real app with made-up data.
//   xvfb-run -a --server-args="-screen 0 1400x900x24" node scripts/screenshots.mjs
// It writes docs/screenshots/en/*.png (English) and docs/screenshots/id/*.png (Indonesian).
// Site logos are fetched from the internet, which a screenshot run avoids on purpose, so the pictures show the letter fallback.
import fs from 'node:fs';
import path from 'node:path';
import { launch, rmrf, ROOT } from '../test/e2e-lib.mjs';
import { DICTIONARIES } from '../renderer/i18n.js';

const PASSPHRASE = 'quartz-ribbon-lantern-marble-orbit-thistle';
const SAMPLE = [
  { url: 'github.com', title: 'GitHub', username: 'octocat', password: 'q7#Lm2$vXz9!Rt4@', totp: 'JBSWY3DPEHPK3PXP', tags: ['work', 'dev'], favorite: true, notes: 'Recovery codes are in the safe.' },
  { url: 'netflix.com', title: 'Netflix', username: 'family@example.com', password: 'Orbit-Tulip-Magnet-Canyon-Velvet-Harbor', tags: [], favorite: false, notes: '' },
  { url: 'wikipedia.org', title: 'Wikipedia', username: 'Octocat', password: 'k3Vd!9sPq#7Zr2Lm', tags: ['dev'], favorite: false, notes: '' },
  { url: 'mybank.example', title: 'Bank', username: 'demo-user', password: 'password123', tags: ['money'], favorite: false, notes: '' },
  { url: 'shop.example', title: 'Online shop', username: 'family@example.com', password: 'password123', tags: ['money'], favorite: false, notes: '' },
];
// Each language gets its own pair of accent colors, so the two READMEs between them show all four.
const RUNS = [
  { lang: 'en', dark: 'teal', light: 'violet' },
  { lang: 'id', dark: 'amber', light: 'rose' },
];

async function takePictures({ lang, dark, light }) {
  const T = DICTIONARIES[lang]; // the app's own texts, so the script finds buttons by the names a person sees
  const OUT = path.join(ROOT, 'docs', 'screenshots', lang);
  fs.mkdirSync(OUT, { recursive: true });

  // The window is 1140x740 points; at a scale factor of 2 the pictures are 2280x1480 pixels.
  const { page, dir, close } = await launch();
  // In a test run a "minute" lasts one second, so the auto-lock would fire during a slow step; a ping every two seconds keeps the vault open.
  const keepAwake = setInterval(() => page.evaluate(() => window.vk.ping({})).catch(() => {}), 2000);
  try {
    const cdp = await page.context().newCDPSession(page);
    const size = await page.evaluate(() => ({ width: innerWidth, height: innerHeight }));
    await cdp.send('Emulation.setDeviceMetricsOverride', { ...size, deviceScaleFactor: 2, mobile: false });
    // Playwright's own screenshot of an Electron window ignores the override, so ask Chromium directly.
    const shoot = async (name) => fs.writeFileSync(path.join(OUT, `${name}.png`), Buffer.from((await cdp.send('Page.captureScreenshot', { format: 'png' })).data, 'base64'));
    const setPrefs = (prefs) => page.evaluate((p) => window.vk.setPrefs({ prefs: p }), prefs);
    // In a screenshot run the app has no OS sandbox (the container runs as root), which the lock screen would mention; the pictures show a normal install.
    const hideSandboxNote = () => page.evaluate(() => document.querySelector('.lock__warn')?.remove());
    const unlock = async () => {
      await page.waitForSelector('.lock');
      await page.locator('input[type=password]').first().fill(PASSPHRASE);
      await page.keyboard.press('Enter');
      await page.waitForSelector('.vault');
    };

    await setPrefs({ theme: 'dark', accent: dark, lang, icons: false, autoLockMin: 30 });
    await page.reload();
    await page.waitForSelector('.lock');
    await hideSandboxNote();

    // First launch: the strength ring fills while the master password is typed.
    await page.getByLabel(T.field_master, { exact: true }).fill(PASSPHRASE);
    await page.getByLabel(T.field_confirm, { exact: true }).fill(PASSPHRASE);
    await page.getByLabel(T.setup_ack).check();
    await page.waitForTimeout(500);
    await shoot('setup');
    await page.getByRole('button', { name: T.setup_create }).click();
    await page.waitForSelector('.vault');
    for (const entry of SAMPLE) await page.evaluate((e) => window.vk.save({ entry: e }), entry);
    await page.evaluate(() => window.vk.lock({})); // a manual lock, so the lock screen has no "locked after..." note
    await page.waitForSelector('.lock');
    await hideSandboxNote();
    await page.waitForTimeout(500);
    await shoot('unlock');

    // The way out for a forgotten master password: it asks for the word ERASE.
    await page.getByRole('button', { name: T.unlock_forgot }).click();
    await page.waitForSelector('dialog[open]');
    await page.waitForTimeout(400);
    await shoot('forgot');
    await page.keyboard.press('Escape');
    await unlock();
    await page.locator('.row', { hasText: 'GitHub' }).click();
    await page.waitForTimeout(900);
    await shoot('vault');

    await page.getByRole('button', { name: T.nav_attention }).click();
    await page.locator('.row', { hasText: 'Bank' }).click();
    await page.waitForTimeout(500);
    await shoot('attention');
    await page.getByRole('button', { name: T.nav_all }).click();

    // A new entry with the password generator open.
    await page.locator('.list__title-row').getByRole('button', { name: T.add }).click();
    await page.waitForSelector('dialog[open]');
    await page.getByPlaceholder(T.editor_url_ph).fill('example.org');
    await page.getByLabel(T.field_username).fill('octocat@example.org');
    await page.getByRole('button', { name: T.editor_generate }).click();
    await page.waitForTimeout(500);
    await shoot('generator');
    await page.keyboard.press('Escape');
    await page.waitForTimeout(300);

    // Settings (the top of the dialog).
    await page.getByRole('button', { name: T.settings }).click();
    await page.waitForSelector('dialog[open]');
    await page.waitForTimeout(400);
    await shoot('settings');
    await page.keyboard.press('Escape');

    await setPrefs({ theme: 'light', accent: light });
    await page.reload();
    await page.waitForSelector('.vault');
    await page.locator('.row', { hasText: 'GitHub' }).click();
    await page.waitForTimeout(900);
    await shoot('vault-light');
    console.log(`${lang}: pictures written to ${OUT}`);
  } finally {
    clearInterval(keepAwake);
    await close().catch(() => {});
    rmrf(dir);
  }
}

for (const run of RUNS) await takePictures(run);
