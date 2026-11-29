// Launches the real app (Electron + the real window) for end-to-end tests. Run under Xvfb on a machine without a display:
//   xvfb-run -a node test/e2e.mjs
import { createRequire } from 'node:module';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const { _electron } = require('playwright-core');
export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

// Every launch gets its own empty data folder, so tests never touch a real vault.
export async function launch({ dir = fs.mkdtempSync(path.join(os.tmpdir(), 'vk-e2e-')), env = {}, args = [] } = {}) {
  // Chromium puts a unix socket in $TMPDIR and refuses paths over ~100 characters, so a deep TMPDIR needs a short one for the app.
  const shortTmp = process.platform !== 'win32' && os.tmpdir().length > 40 ? '/tmp' : os.tmpdir();
  const electronApp = await _electron.launch({
    executablePath: require(path.join(ROOT, 'node_modules', 'electron')), // the electron package exports the path of its binary
    args: ['--no-sandbox', '--disable-gpu', ...args, `--user-data-dir=${dir}`, ROOT],
    env: { ...process.env, TMPDIR: shortTmp, VAULTKEEP_TEST: '1', ...env },
  });
  const page = await electronApp.firstWindow();
  await page.emulateMedia({ colorScheme: null }); // Playwright pins prefers-color-scheme to light unless told not to; the app follows its own Theme setting
  await page.waitForLoadState('domcontentloaded');
  return { electronApp, page, dir, close: () => electronApp.close() };
}

export const rmrf = (dir) => fs.rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }); // a just-closed Chromium can still be writing
