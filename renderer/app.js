// Entry point: asks the main process which screen to show and redraws when that changes.
import { setLang, t } from './i18n.js';
import { app, store } from './store.js';
import { closeAllDialogs } from './components.js';
import { showLock } from './lock.js';
import { showVault, teardownVault } from './vault.js';
import { toast } from './toast.js';

const root = document.getElementById('root');

function applyPrefs(prefs) {
  store.prefs = prefs;
  setLang(prefs.lang);
  document.documentElement.dataset.accent = prefs.accent;
}

async function route() {
  const state = await window.vk.state();
  if (!state.ok) return;
  applyPrefs(state.prefs);
  store.platform = state.platform;
  store.phase = state.phase;
  store.weakMaster = state.weakMaster || store.weakMaster;
  store.sandbox = state.sandbox !== false;
  if (state.phase === 'unlocked') {
    showVault(root);
  } else {
    teardownVault();
    showLock(root, state);
  }
}
app.route = route;

// Activity pings keep the auto-lock timer from firing while someone is using the vault.
let lastPing = 0;
for (const type of ['pointerdown', 'pointermove', 'keydown', 'wheel']) {
  addEventListener(
    type,
    () => {
      const now = Date.now();
      if (store.phase === 'unlocked' && now - lastPing > 1000) {
        lastPing = now;
        window.vk.ping({});
      }
    },
    { passive: true, capture: true },
  );
}

window.vk.onLocked((reason) => {
  closeAllDialogs();
  teardownVault();
  const lockNotes = { idle: t('locked_idle', { n: store.prefs?.autoLockMin ?? 5 }), minimize: t('locked_minimize'), system: t('locked_system') };
  store.lockNote = lockNotes[reason] ?? '';
  store.phase = 'locked';
  route();
});
window.vk.onClipboardCleared(() => toast(t('clipboard_cleared')));

await route();
