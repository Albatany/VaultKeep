// VaultKeep main process.
//
// This is the only place that ever holds the key or the decrypted vault. The window is a thin view: it receives
// list metadata (no passwords, no 2FA secrets, no notes) and asks for one secret at a time. Copying to the
// clipboard also happens here, so a copied password never passes through the page.
import { app, BrowserWindow, clipboard, dialog, ipcMain, Menu, nativeTheme, net, powerMonitor, protocol, session, shell } from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { isAcceptableMaster } from './renderer/shared/strength.js';
import { pwnedCounts } from './src/breach.js';
import { mapRows, parseCsv } from './src/csv.js';
import { analyzeHealth, hostOf, sanitizeEntry, toMeta } from './src/entries.js';
import { fetchIcon, isPublicHost } from './src/favicon.js';
import { allowedNetRequest, backoffMs, isTrustedSender, resolveAppPath, safeOpenUrl } from './src/guards.js';
import { DEFAULT_PREFS, loadPrefs, sanitizePrefs, savePrefs } from './src/prefs.js';
import { totpNow } from './src/totp.js';
import * as vault from './src/vault.js';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), 'renderer');
const APP_ID = 'com.albatany.vaultkeep'; // keep in sync with electron-builder.yml

// Test mode exists for the end-to-end tests only. A packaged app ignores it, so it cannot be used to weaken a real install.
const TEST = !app.isPackaged && process.env.VAULTKEEP_TEST === '1';
const KDF = TEST ? { ...vault.DEFAULT_KDF, N: 1 << 14 } : vault.DEFAULT_KDF;
const MINUTE = TEST ? 1000 : 60_000;
// Chromium's sandbox is what keeps a compromised window from reaching the rest of the computer. It is off only when the app was
// started with --no-sandbox (the Linux AppImage launcher adds that when the system cannot run the sandbox), and the app says so.
const SANDBOXED = !app.commandLine.hasSwitch('no-sandbox') && !process.env.ELECTRON_DISABLE_SANDBOX;
const TICK = TEST ? 200 : 5000;

protocol.registerSchemesAsPrivileged([{ scheme: 'app', privileges: { standard: true, secure: true } }]);

// ---- state ------------------------------------------------------------------------------------

let dir; // data folder (set once the app is ready)
let win = null;
let sess = null; // vault.Session while unlocked
let prefs = { ...DEFAULT_PREFS };
let weakMaster = false;
let health = {};
let breached = new Map(); // password -> times seen in breaches, only after the user ran the check
let lastActivity = 0;
let busy = false;
let lastDeleted = null;
let deletedTimer = null;
let pendingBackup = null;
let restoreFails = 0;
let clip = { value: null, timer: null };
let netSession; // in-memory session for the few requests the app makes itself (icons, breach check)

const toWin = (channel, payload) => {
  if (win && !win.isDestroyed()) win.webContents.send(channel, payload);
};
const fail = (error, extra) => ({ ok: false, error, ...extra });
const files = () => vault.files(dir);
const find = (id) => sess.data.entries.find((e) => e.id === id);

const STR = {
  en: { exportTitle: 'Save encrypted backup', importTitle: 'Import passwords from a CSV file', restoreTitle: 'Choose a VaultKeep backup', csv: 'CSV files', vk: 'VaultKeep vault' },
  id: { exportTitle: 'Simpan cadangan terenkripsi', importTitle: 'Impor kata sandi dari berkas CSV', restoreTitle: 'Pilih cadangan VaultKeep', csv: 'Berkas CSV', vk: 'Vault VaultKeep' },
};
const tr = (k) => STR[prefs.lang]?.[k] ?? STR.en[k];

// ---- the window's own protocol, CSP and network rules -----------------------------------------

const CSP = [
  "default-src 'none'",
  "script-src 'self'",
  "style-src 'self'",
  "img-src 'self' data:",
  "font-src 'self'",
  "connect-src 'none'", // the page itself can never talk to a server
  "base-uri 'none'",
  "form-action 'none'",
  "frame-ancestors 'none'",
  "object-src 'none'",
].join('; ');
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.woff2': 'font/woff2', '.svg': 'image/svg+xml', '.png': 'image/png' };
const BASE_HEADERS = { 'content-security-policy': CSP, 'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer', 'cache-control': 'no-store' };

async function serve(request) {
  const notFound = () => new Response('Not found', { status: 404, headers: BASE_HEADERS });
  try {
    const url = new URL(request.url);
    if (request.method !== 'GET' || url.host !== 'vault') return notFound();
    const file = resolveAppPath(ROOT, url.pathname); // throws for anything outside renderer/
    const type = MIME[path.extname(file).toLowerCase()];
    if (!type) return notFound();
    return new Response(await fs.promises.readFile(file), { headers: { ...BASE_HEADERS, 'content-type': type } });
  } catch {
    return notFound();
  }
}

const allowedRequest = (url) => url.startsWith('app://vault/') || url.startsWith('data:') || (!app.isPackaged && url.startsWith('devtools:'));

function lockDownSession(ses) {
  ses.webRequest.onBeforeRequest((details, cb) => cb({ cancel: !allowedRequest(details.url) }));
  ses.setPermissionRequestHandler((_wc, _permission, cb) => cb(false));
  ses.setPermissionCheckHandler(() => false);
  ses.setDevicePermissionHandler(() => false);
}

// Nothing in the window may navigate, open windows or attach webviews.
app.on('web-contents-created', (_e, wc) => {
  wc.on('will-navigate', (e) => e.preventDefault());
  wc.on('will-redirect', (e) => e.preventDefault());
  wc.on('will-attach-webview', (e) => e.preventDefault());
  wc.setWindowOpenHandler(() => ({ action: 'deny' }));
});

// ---- locking ----------------------------------------------------------------------------------

// Electron's clipboard reads and writes are asynchronous (they return promises), so this waits for the read and never throws.
async function clearClipboard() {
  clearTimeout(clip.timer);
  const mine = clip.value;
  clip = { value: null, timer: null };
  if (mine === null) return;
  try {
    // Only if the clipboard still holds what we put there: never wipe something the user copied since.
    if ((await clipboard.readText()) === mine) {
      clipboard.clear();
      toWin('vk:clip-cleared');
    }
  } catch {
    /* the clipboard could not be read; there is nothing more this can do */
  }
}

function lock(reason = 'manual') {
  if (!sess) return;
  clearTimeout(iconTimer);
  if (iconDirty) {
    try {
      sess.save();
    } catch {
      /* icons are a cache; losing them is fine */
    }
  }
  iconDirty = false;
  iconQueue.length = 0;
  sess.close();
  sess = null;
  health = {};
  breached = new Map();
  weakMaster = false;
  clearTimeout(deletedTimer);
  lastDeleted = null;
  const wiped = clearClipboard();
  toWin('vk:locked', reason);
  return wiped; // quitting waits for this, so a copied password is gone before the program ends
}

// ---- site icons -------------------------------------------------------------------------------

const iconQueue = [];
let iconWorkers = 0;
let iconTimer = null;
let iconDirty = false;

function wantIcons() {
  if (!sess || !prefs.icons) return;
  for (const e of sess.data.entries) {
    const h = hostOf(e.url);
    if (h && isPublicHost(h) && !Object.hasOwn(sess.data.icons, h) && !iconQueue.includes(h)) iconQueue.push(h);
  }
  pumpIcons(sess);
}

function pumpIcons(s) {
  while (iconQueue.length && iconWorkers < 3) {
    const host = iconQueue.shift();
    iconWorkers++;
    fetchIcon(host, (u, init) => netSession.fetch(u, init))
      .then((icon) => {
        if (sess !== s) return;
        if (icon) s.data.icons[host] = icon;
        else if (net.isOnline()) s.data.icons[host] = ''; // looked and found nothing; offline is not an answer, so try again next time
        else return;
        iconDirty = true;
        clearTimeout(iconTimer);
        iconTimer = setTimeout(() => {
          if (sess !== s) return;
          try {
            s.save();
            iconDirty = false;
          } catch {
            /* retried on the next change */
          }
          toWin('vk:icons');
        }, 1500);
      })
      .finally(() => {
        iconWorkers--;
        if (sess === s) pumpIcons(s);
      });
  }
}

// ---- helpers over the open session ------------------------------------------------------------

function refreshHealth() {
  health = analyzeHealth(sess.data.entries);
  for (const e of sess.data.entries) if (breached.has(e.password)) health[e.id].breached = breached.get(e.password);
}

// Entries are replaced, never edited in place, so a failed write can simply be rolled back.
function commit(change) {
  const before = sess.data.entries;
  sess.data.entries = change(before);
  try {
    sess.save();
  } catch (err) {
    sess.data.entries = before;
    throw err;
  }
  refreshHealth();
}

function begin(s, password) {
  sess = s;
  weakMaster = !isAcceptableMaster(password);
  lastActivity = Date.now();
  breached = new Map();
  const used = new Set(s.data.entries.map((e) => hostOf(e.url)));
  for (const h of Object.keys(s.data.icons)) if (!used.has(h)) delete s.data.icons[h]; // icons of deleted sites do not linger
  refreshHealth();
  wantIcons();
}

function setFails(value) {
  try {
    vault.writeFails(dir, value);
  } catch {
    /* friction only: a read-only data folder must not hide the real answer */
  }
}

// Shared by unlock and v1 migration: the same wrong-password delay applies to both.
async function guess(run, password) {
  const st = vault.readFails(dir);
  const wait = Math.min(st.until - Date.now(), 300_000);
  if (wait > 0) return fail('wait', { waitMs: wait });
  if (busy) return fail('busy');
  busy = true;
  try {
    begin(await run(), password);
    setFails({ fails: 0, until: 0 });
    return { ok: true, weakMaster };
  } catch (err) {
    if (err?.code === 'WRONG_PASSWORD') {
      const fails = st.fails + 1;
      const ms = backoffMs(fails);
      setFails({ fails, until: ms ? Date.now() + ms : 0 });
      return fail('wrong', { waitMs: ms });
    }
    if (err?.code === 'CORRUPT') return fail('corrupt', { hasBackup: fs.existsSync(files().bak) });
    if (err?.code === 'NOT_FOUND') return fail('missing');
    throw err;
  } finally {
    busy = false;
  }
}

const v1Dirs = () => [...new Set([dir, path.join(app.getPath('appData'), 'VaultKeep'), path.join(app.getPath('appData'), 'vaultkeep')])];
// A VaultKeep v1 vault counts as "a vault is here": it gets the unlock/upgrade screen, never the "create a new vault" one.
const hasVault = () => vault.exists(dir) || Boolean(vault.findV1(v1Dirs()));
const phase = () => (sess ? 'unlocked' : hasVault() ? 'locked' : 'setup');

// ---- IPC --------------------------------------------------------------------------------------

// Every call is checked: it must come from our own window's top frame on our own origin. Handlers take one plain
// object, validate what they use, and answer with { ok } or { ok: false, error }. No stack trace or message goes back.
function handle(channel, fn, { open = false } = {}) {
  ipcMain.handle(channel, async (event, arg) => {
    const frame = event.senderFrame;
    if (!win || event.sender !== win.webContents || !frame || frame !== event.sender.mainFrame || !isTrustedSender(frame.url)) throw new Error('untrusted sender');
    if (!open && !sess) return fail('locked');
    try {
      return await fn(arg && typeof arg === 'object' ? arg : {});
    } catch (err) {
      console.error(`[${channel}]`, err?.code ?? err?.name ?? 'error');
      return fail('internal');
    }
  });
}
const text = (v, max = 4096) => (typeof v === 'string' && v.length <= max ? v : null);

handle('state', () => ({
  ok: true,
  phase: phase(),
  v1: !sess && !vault.exists(dir) && Boolean(vault.findV1(v1Dirs())),
  prefs,
  weakMaster,
  sandbox: SANDBOXED,
  waitMs: Math.max(0, Math.min(vault.readFails(dir).until - Date.now(), 300_000)),
  platform: process.platform,
}), { open: true });

handle('create', async ({ password }) => {
  if (typeof password !== 'string' || !isAcceptableMaster(password)) return fail('weak'); // checked again here: the page is not trusted to enforce it
  if (hasVault()) return fail('exists');
  if (busy) return fail('busy');
  busy = true;
  try {
    begin(await vault.create(dir, password, { kdf: KDF }), password);
    return { ok: true };
  } finally {
    busy = false;
  }
}, { open: true });

handle('unlock', ({ password }) => (typeof password === 'string' && password ? guess(() => vault.open(dir, password, { minKdf: KDF }), password) : fail('wrong')), { open: true });

handle('migrate', ({ password }) => {
  const v1 = vault.findV1(v1Dirs());
  if (typeof password !== 'string' || !password || vault.exists(dir) || !v1) return fail('wrong');
  return guess(() => vault.migrateV1(dir, v1, password, { kdf: KDF }), password);
}, { open: true });

handle('lock', () => {
  lock('manual');
  return { ok: true };
}, { open: true });

handle('ping', () => {
  lastActivity = Date.now();
  return { ok: true };
}, { open: true });

handle('vault:recover', () => {
  const f = files();
  if (sess || !fs.existsSync(f.bak)) return fail('nobackup');
  try {
    vault.parse(fs.readFileSync(f.bak));
  } catch {
    return fail('nobackup');
  }
  fs.renameSync(f.vault, `${f.vault}.corrupt`); // kept, still encrypted; erased together with the vault on reset
  fs.copyFileSync(f.bak, f.vault);
  return { ok: true };
}, { open: true });

// Forgot the master password: the only way forward is to erase the vault and start again.
handle('vault:erase', ({ confirm }) => {
  if (confirm !== 'ERASE') return fail('confirm');
  lock('erase');
  vault.erase(dir, [`${files().vault}.corrupt`, ...v1Dirs().map((d) => path.join(d, 'vault.dat'))]);
  pendingBackup = null;
  return { ok: true };
}, { open: true });

handle('list', () => ({ ok: true, items: sess.data.entries.map((e) => toMeta(e, prefs.icons ? sess.data.icons : {}, health)) }));

handle('entry:edit', ({ id }) => {
  const e = find(text(id, 64));
  if (!e) return fail('missing');
  // password and 2FA secret stay behind: leaving them blank in the editor keeps the stored value
  return { ok: true, entry: { id: e.id, title: e.title, url: e.url, username: e.username, notes: e.notes, tags: e.tags, favorite: e.favorite, hasTotp: Boolean(e.totp) } };
});

handle('entry:save', ({ entry: input }) => {
  if (!input || typeof input !== 'object') return fail('invalid', { field: 'title' });
  const existing = input.id === undefined ? null : find(text(input.id, 64));
  if (input.id !== undefined && !existing) return fail('missing');
  const merged = { ...input };
  if (existing) {
    if (!merged.password) merged.password = existing.password;
    if (merged.totp === undefined) merged.totp = existing.totp;
  }
  const r = sanitizeEntry(merged, existing);
  if (!r.ok) return fail('invalid', { field: r.field });
  commit((list) => (existing ? list.map((x) => (x.id === existing.id ? r.entry : x)) : list.concat(r.entry)));
  wantIcons();
  return { ok: true, id: r.entry.id };
});

handle('entry:favorite', ({ id, value }) => {
  if (!find(text(id, 64))) return fail('missing');
  commit((list) => list.map((x) => (x.id === id ? { ...x, favorite: value === true } : x)));
  return { ok: true };
});

handle('entry:delete', ({ id }) => {
  const e = find(text(id, 64));
  if (!e) return fail('missing');
  commit((list) => list.filter((x) => x.id !== e.id));
  lastDeleted = e;
  clearTimeout(deletedTimer);
  deletedTimer = setTimeout(() => (lastDeleted = null), 15_000); // the undo window; after that the copy in memory is dropped
  return { ok: true };
});

handle('entry:undo', () => {
  if (!lastDeleted) return fail('nothing');
  const e = lastDeleted;
  lastDeleted = null;
  clearTimeout(deletedTimer);
  commit((list) => list.concat(e));
  wantIcons();
  return { ok: true, id: e.id };
});

handle('entry:reveal', ({ id, field }) => {
  const e = find(text(id, 64));
  if (!e) return fail('missing');
  if (field !== 'password' && field !== 'notes') return fail('bad_field');
  return { ok: true, value: e[field] };
});

handle('entry:copy', async ({ id, field }) => {
  const e = find(text(id, 64));
  if (!e) return fail('missing');
  let value;
  if (field === 'password') value = e.password;
  else if (field === 'username') value = e.username;
  else if (field === 'totp') value = e.totp ? totpNow(e.totp).code : '';
  else return fail('bad_field');
  if (!value) return fail('empty');
  await clipboard.writeText(value);
  if (field === 'username') return { ok: true };
  clearTimeout(clip.timer);
  clip = { value, timer: setTimeout(clearClipboard, prefs.clipboardSec * 1000) };
  return { ok: true, clearInSec: prefs.clipboardSec };
});

handle('entry:totp', ({ id }) => {
  const e = find(text(id, 64));
  if (!e?.totp) return fail('missing');
  return { ok: true, ...totpNow(e.totp) };
});

handle('entry:open', ({ id }) => {
  const e = find(text(id, 64));
  const url = e && safeOpenUrl(e.url);
  if (!url) return fail('bad_url');
  shell.openExternal(url);
  return { ok: true };
});

handle('health:breach', async () => {
  const s = sess;
  const passwords = s.data.entries.map((e) => e.password);
  let counts;
  try {
    counts = await pwnedCounts(passwords, (u, init) => netSession.fetch(u, init));
  } catch {
    return fail('network');
  }
  if (sess !== s) return fail('locked');
  breached = counts;
  refreshHealth();
  return { ok: true, checked: new Set(passwords).size, found: s.data.entries.filter((e) => counts.get(e.password) > 0).length };
});

handle('prefs:set', ({ prefs: change }) => {
  prefs = sanitizePrefs({ ...prefs, ...(change && typeof change === 'object' ? change : {}) });
  try {
    savePrefs(files().prefs, prefs);
  } catch {
    /* preferences are not worth failing for */
  }
  applyPrefs();
  wantIcons();
  return { ok: true, prefs };
}, { open: true });

handle('icons:refresh', () => {
  for (const [host, icon] of Object.entries(sess.data.icons)) if (!icon) delete sess.data.icons[host];
  wantIcons();
  return { ok: true };
});

handle('password:change', async ({ current, next }) => {
  if (typeof current !== 'string' || typeof next !== 'string') return fail('bad');
  if (!isAcceptableMaster(next)) return fail('weak');
  try {
    await sess.changePassword(current, next, KDF);
  } catch (err) {
    if (err?.code === 'WRONG_PASSWORD') return fail('wrong');
    throw err;
  }
  weakMaster = false;
  return { ok: true };
});

handle('data:export', async () => {
  const stamp = new Date().toISOString().slice(0, 10);
  const r = await dialog.showSaveDialog(win, { title: tr('exportTitle'), defaultPath: `vaultkeep-backup-${stamp}.vk`, filters: [{ name: tr('vk'), extensions: ['vk'] }] });
  if (r.canceled || !r.filePath) return fail('cancelled');
  vault.exportBackup(dir, r.filePath);
  return { ok: true, name: path.basename(r.filePath) };
});

handle('data:importCsv', async () => {
  const r = await dialog.showOpenDialog(win, { title: tr('importTitle'), properties: ['openFile'], filters: [{ name: tr('csv'), extensions: ['csv'] }] });
  if (r.canceled || !r.filePaths[0]) return fail('cancelled');
  if (fs.statSync(r.filePaths[0]).size > 8 * 2 ** 20) return fail('too_big');
  const mapped = mapRows(parseCsv(fs.readFileSync(r.filePaths[0], 'utf8').replace(/^﻿/, '')));
  if (mapped.error) return fail(mapped.error);
  if (mapped.items.length > 5000) return fail('too_many');
  const known = new Set(sess.data.entries.map((e) => `${hostOf(e.url)}\n${e.username}\n${e.password}`));
  const added = [];
  let skipped = 0;
  let duplicates = 0;
  for (const item of mapped.items) {
    const v = sanitizeEntry(item);
    if (!v.ok) {
      skipped++;
      continue;
    }
    const key = `${hostOf(v.entry.url)}\n${v.entry.username}\n${v.entry.password}`;
    if (known.has(key)) {
      duplicates++;
      continue;
    }
    known.add(key);
    added.push(v.entry);
  }
  if (added.length) {
    commit((list) => list.concat(added));
    wantIcons();
  }
  return { ok: true, added: added.length, skipped, duplicates };
});

// Restoring a backup is only offered on the empty "set up" screen, so it can never overwrite an existing vault.
handle('restore:pick', async () => {
  if (hasVault()) return fail('exists');
  const r = await dialog.showOpenDialog(win, { title: tr('restoreTitle'), properties: ['openFile'], filters: [{ name: tr('vk'), extensions: ['vk'] }] });
  if (r.canceled || !r.filePaths[0]) return fail('cancelled');
  try {
    pendingBackup = vault.readBackup(r.filePaths[0]);
  } catch {
    return fail('not_a_backup');
  }
  return { ok: true, name: path.basename(r.filePaths[0]) };
}, { open: true });

handle('restore:apply', async ({ password }) => {
  if (!pendingBackup || typeof password !== 'string' || !password) return fail('wrong');
  if (hasVault()) return fail('exists');
  if (busy) return fail('busy');
  busy = true;
  try {
    begin(await vault.restore(dir, pendingBackup, password, { minKdf: KDF }), password);
    pendingBackup = null;
    restoreFails = 0;
    return { ok: true, weakMaster };
  } catch (err) {
    if (err?.code === 'WRONG_PASSWORD') {
      restoreFails++;
      return fail('wrong', { waitMs: backoffMs(restoreFails) });
    }
    if (err?.code === 'CORRUPT') return fail('not_a_backup');
    throw err;
  } finally {
    busy = false;
  }
}, { open: true });

handle('app:info', () => ({
  ok: true,
  version: app.getVersion(),
  electron: process.versions.electron,
  chrome: process.versions.chrome,
  node: process.versions.node,
  platform: `${process.platform}/${process.arch}`,
  sandbox: SANDBOXED,
  dataDir: dir,
}), { open: true });

handle('app:showFolder', () => {
  if (vault.exists(dir)) shell.showItemInFolder(files().vault);
  else shell.openPath(dir);
  return { ok: true };
}, { open: true });

// ---- window and app lifecycle -----------------------------------------------------------------

function applyPrefs() {
  nativeTheme.themeSource = prefs.theme;
  if (win && !win.isDestroyed()) win.setContentProtection(prefs.contentProtection); // blocks screenshots/recording on Windows and macOS (no effect on Linux)
}

function createWindow() {
  const icon = path.join(ROOT, '..', 'assets', 'icon.png');
  applyPrefs(); // the theme must be set first, or the window starts with the wrong background colour
  win = new BrowserWindow({
    width: 1140,
    height: 740,
    minWidth: 440, // narrow enough for a tiled or snapped window; the layout collapses to one column below 760px
    minHeight: 540,
    show: false,
    title: 'VaultKeep',
    backgroundColor: nativeTheme.shouldUseDarkColors ? '#0e1318' : '#f4f6f7',
    ...(process.platform === 'linux' && fs.existsSync(icon) ? { icon } : {}),
    webPreferences: {
      preload: path.join(ROOT, '..', 'preload.cjs'),
      partition: 'vk-ui', // in-memory: the page keeps nothing on disk
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      webSecurity: true,
      allowRunningInsecureContent: false,
      webviewTag: false,
      spellcheck: false,
      devTools: !app.isPackaged,
    },
  });
  applyPrefs();
  win.webContents.setVisualZoomLevelLimits(1, 1);
  win.once('ready-to-show', () => win.show());
  win.on('minimize', () => {
    if (prefs.lockOnMinimize) lock('minimize');
  });
  win.on('closed', () => {
    win = null;
    lock('closed');
  });
  win.loadURL('app://vault/');
  if (!app.isPackaged && process.env.VAULTKEEP_DEVTOOLS) win.webContents.openDevTools({ mode: 'detach' });
}

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (!win) return;
    if (win.isMinimized()) win.restore();
    win.show();
    win.focus();
  });
  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit();
  });
  let readyToQuit = false;
  app.on('before-quit', (event) => {
    if (readyToQuit) return;
    event.preventDefault(); // lock first (this wipes the clipboard, which takes a moment), then quit for real
    Promise.race([Promise.resolve(lock('quit')), new Promise((resolve) => setTimeout(resolve, 2000))]).finally(() => {
      readyToQuit = true;
      app.quit();
    });
  });
  app.on('activate', () => {
    if (!BrowserWindow.getAllWindows().length) createWindow();
  });

  await app.whenReady();
  app.setAppUserModelId(APP_ID);
  app.setAboutPanelOptions({ applicationName: 'VaultKeep', applicationVersion: app.getVersion(), copyright: '© 2026 Albatany' });
  dir = app.getPath('userData');
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  try {
    fs.chmodSync(dir, 0o700);
  } catch {
    /* not supported on this filesystem */
  }
  prefs = loadPrefs(files().prefs, { ...DEFAULT_PREFS, lang: app.getLocale().toLowerCase().startsWith('id') ? 'id' : 'en' }); // first run follows the system language

  const ui = session.fromPartition('vk-ui');
  ui.protocol.handle('app', serve);
  lockDownSession(ui);
  lockDownSession(session.defaultSession);
  netSession = session.fromPartition('vk-net'); // in memory too, so visited sites are not written to a disk cache
  netSession.webRequest.onBeforeRequest((details, cb) => cb({ cancel: !allowedNetRequest(details.url) })); // also sees each redirect hop, before it is sent
  netSession.setPermissionRequestHandler((_wc, _permission, cb) => cb(false));

  Menu.setApplicationMenu(process.platform === 'darwin' ? Menu.buildFromTemplate([{ role: 'appMenu' }, { role: 'editMenu' }, { role: 'windowMenu' }]) : null);
  powerMonitor.on('suspend', () => lock('system'));
  powerMonitor.on('lock-screen', () => lock('system'));
  setInterval(() => {
    if (sess && Date.now() - lastActivity >= prefs.autoLockMin * MINUTE) lock('idle');
  }, TICK);

  createWindow();
}
