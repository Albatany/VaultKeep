const { app, BrowserWindow, ipcMain, clipboard, shell } = require('electron');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');

// ---------------------------------------------------------------------------
// Storage location: OS-standard per-user app data folder. Never in the repo,
// never synced anywhere by this app.
// ---------------------------------------------------------------------------
const VAULT_PATH = path.join(app.getPath('userData'), 'vault.dat');

// Key derivation / cipher parameters
const SCRYPT_KEYLEN = 32;      // 256-bit key for AES-256
const SCRYPT_OPTS = { N: 16384, r: 8, p: 1, maxmem: 64 * 1024 * 1024 };
const SALT_LEN = 16;
const IV_LEN = 12; // recommended IV length for GCM
const VERIFIER_PLAINTEXT = 'VAULTKEEP_OK_V1';

// Session-only state. The derived key NEVER touches disk and is wiped on lock/quit.
let sessionKey = null;   // Buffer, only exists while unlocked
let sessionEntries = null; // decrypted array, only exists while unlocked
let lockTimer = null;
const AUTO_LOCK_MS = 5 * 60 * 1000; // 5 minutes of inactivity

function deriveKey(password, saltB64) {
  const salt = Buffer.from(saltB64, 'base64');
  return crypto.scryptSync(password, salt, SCRYPT_KEYLEN, SCRYPT_OPTS);
}

function encryptBuffer(key, plaintextBuf) {
  const iv = crypto.randomBytes(IV_LEN);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const data = Buffer.concat([cipher.update(plaintextBuf), cipher.final()]);
  const tag = cipher.getAuthTag();
  return {
    iv: iv.toString('base64'),
    tag: tag.toString('base64'),
    data: data.toString('base64'),
  };
}

function decryptBuffer(key, ivB64, tagB64, dataB64) {
  const iv = Buffer.from(ivB64, 'base64');
  const tag = Buffer.from(tagB64, 'base64');
  const data = Buffer.from(dataB64, 'base64');
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(data), decipher.final()]);
}

function vaultExists() {
  return fs.existsSync(VAULT_PATH);
}

function readVaultFile() {
  return JSON.parse(fs.readFileSync(VAULT_PATH, 'utf8'));
}

function writeVaultFile(obj) {
  // Write to a temp file then rename, so a crash mid-write can't corrupt the vault.
  const tmp = VAULT_PATH + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(obj), { mode: 0o600 });
  fs.renameSync(tmp, VAULT_PATH);
}

function saveEntries() {
  const raw = readVaultFile();
  const enc = encryptBuffer(sessionKey, Buffer.from(JSON.stringify(sessionEntries), 'utf8'));
  raw.vaultIv = enc.iv;
  raw.vaultTag = enc.tag;
  raw.vaultData = enc.data;
  writeVaultFile(raw);
}

function clearSession() {
  if (sessionKey) sessionKey.fill(0);
  sessionKey = null;
  sessionEntries = null;
  if (lockTimer) clearTimeout(lockTimer);
  lockTimer = null;
}

function armAutoLock(win) {
  if (lockTimer) clearTimeout(lockTimer);
  lockTimer = setTimeout(() => {
    clearSession();
    if (win && !win.isDestroyed()) win.webContents.send('vault:locked');
  }, AUTO_LOCK_MS);
}

// ---------------------------------------------------------------------------
// Window
// ---------------------------------------------------------------------------
function createWindow() {
  const win = new BrowserWindow({
    width: 1080,
    height: 720,
    minWidth: 820,
    minHeight: 560,
    backgroundColor: '#14171c',
    titleBarStyle: process.platform === 'darwin' ? 'hiddenInset' : 'default',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });
  win.loadFile('index.html');
  return win;
}

app.whenReady().then(() => {
  const win = createWindow();

  // ---- IPC handlers ----
  ipcMain.handle('vault:exists', () => vaultExists());

  ipcMain.handle('vault:setup', (e, masterPassword) => {
    if (!masterPassword || masterPassword.length < 8) {
      return { ok: false, error: 'Master password must be at least 8 characters.' };
    }
    const salt = crypto.randomBytes(SALT_LEN).toString('base64');
    const key = deriveKey(masterPassword, salt);
    const verifier = encryptBuffer(key, Buffer.from(VERIFIER_PLAINTEXT, 'utf8'));
    const emptyVault = encryptBuffer(key, Buffer.from('[]', 'utf8'));
    writeVaultFile({
      salt,
      verifierIv: verifier.iv,
      verifierTag: verifier.tag,
      verifierData: verifier.data,
      vaultIv: emptyVault.iv,
      vaultTag: emptyVault.tag,
      vaultData: emptyVault.data,
    });
    sessionKey = key;
    sessionEntries = [];
    armAutoLock(win);
    return { ok: true, entries: sessionEntries };
  });

  ipcMain.handle('vault:unlock', (e, masterPassword) => {
    try {
      const raw = readVaultFile();
      const key = deriveKey(masterPassword, raw.salt);
      const check = decryptBuffer(key, raw.verifierIv, raw.verifierTag, raw.verifierData).toString('utf8');
      if (check !== VERIFIER_PLAINTEXT) return { ok: false, error: 'Incorrect master password.' };
      const entriesBuf = decryptBuffer(key, raw.vaultIv, raw.vaultTag, raw.vaultData);
      sessionKey = key;
      sessionEntries = JSON.parse(entriesBuf.toString('utf8'));
      armAutoLock(win);
      return { ok: true, entries: sessionEntries };
    } catch (err) {
      return { ok: false, error: 'Incorrect master password.' };
    }
  });

  ipcMain.handle('vault:lock', () => {
    clearSession();
    return { ok: true };
  });

  ipcMain.handle('entries:getAll', () => {
    if (!sessionKey) return { ok: false, error: 'Locked.' };
    armAutoLock(win);
    return { ok: true, entries: sessionEntries };
  });

  ipcMain.handle('entries:add', (e, entry) => {
    if (!sessionKey) return { ok: false, error: 'Locked.' };
    const newEntry = {
      id: crypto.randomUUID(),
      site: entry.site || '',
      username: entry.username || '',
      password: entry.password || '',
      notes: entry.notes || '',
      createdAt: Date.now(),
      updatedAt: Date.now(),
    };
    sessionEntries.push(newEntry);
    saveEntries();
    armAutoLock(win);
    return { ok: true, entries: sessionEntries };
  });

  ipcMain.handle('entries:update', (e, id, entry) => {
    if (!sessionKey) return { ok: false, error: 'Locked.' };
    const idx = sessionEntries.findIndex((x) => x.id === id);
    if (idx === -1) return { ok: false, error: 'Entry not found.' };
    sessionEntries[idx] = {
      ...sessionEntries[idx],
      site: entry.site,
      username: entry.username,
      password: entry.password,
      notes: entry.notes,
      updatedAt: Date.now(),
    };
    saveEntries();
    armAutoLock(win);
    return { ok: true, entries: sessionEntries };
  });

  ipcMain.handle('entries:delete', (e, id) => {
    if (!sessionKey) return { ok: false, error: 'Locked.' };
    sessionEntries = sessionEntries.filter((x) => x.id !== id);
    saveEntries();
    armAutoLock(win);
    return { ok: true, entries: sessionEntries };
  });

  ipcMain.handle('clipboard:writeTemp', (e, text, seconds) => {
    clipboard.writeText(text);
    const secondsToLive = seconds || 20;
    setTimeout(() => {
      if (clipboard.readText() === text) clipboard.writeText('');
    }, secondsToLive * 1000);
    return { ok: true };
  });

  ipcMain.handle('shell:openExternal', (e, url) => {
    shell.openExternal(url);
  });

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('before-quit', () => clearSession());

app.on('window-all-closed', () => {
  clearSession();
  if (process.platform !== 'darwin') app.quit();
});