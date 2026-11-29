// Non-secret preferences, kept in a plain JSON file next to the vault so the lock screen can use them.
import fs from 'node:fs';

export const DEFAULT_PREFS = Object.freeze({
  theme: 'system',
  accent: 'teal',
  lang: 'en',
  autoLockMin: 5,
  clipboardSec: 20,
  lockOnMinimize: true,
  contentProtection: true,
  icons: true,
});

const CHOICES = {
  theme: ['system', 'dark', 'light'],
  accent: ['teal', 'violet', 'amber', 'rose'],
  lang: ['en', 'id'],
  autoLockMin: [1, 2, 5, 10, 15, 30], // no "never": an unlocked vault that stays open forever is the thing to avoid
  clipboardSec: [10, 20, 30, 60],
};
const BOOLS = ['lockOnMinimize', 'contentProtection', 'icons'];

// Unknown keys are dropped and invalid values fall back to the default, so a hand-edited file cannot break the app.
export function sanitizePrefs(input, defaults = DEFAULT_PREFS) {
  const out = { ...defaults };
  for (const [k, list] of Object.entries(CHOICES)) if (list.includes(input?.[k])) out[k] = input[k];
  for (const k of BOOLS) if (typeof input?.[k] === 'boolean') out[k] = input[k];
  return out;
}

export function loadPrefs(file, defaults = DEFAULT_PREFS) {
  try {
    return sanitizePrefs(JSON.parse(fs.readFileSync(file, 'utf8')), defaults);
  } catch {
    return { ...defaults };
  }
}

export function savePrefs(file, prefs) {
  fs.writeFileSync(file, JSON.stringify(sanitizePrefs(prefs)), { mode: 0o600 });
}
