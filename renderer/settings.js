// Settings: appearance, security, privacy, data, and about.
import { h } from './dom.js';
import { getLang, t } from './i18n.js';
import { app, store } from './store.js';
import { button, openDialog, segmented, select, switchRow } from './components.js';
import { openChangePasswordDialog, openResetDialog, runImport } from './dialogs.js';
import { toast } from './toast.js';

const setting = (label, control, note) => h('div', { class: 'setting' }, h('div', { class: 'setting__text' }, h('span', { class: 'setting__label' }, label), note ? h('p', { class: 'note' }, note) : null), control);
const section = (title, ...rows) => h('section', { class: 'sec' }, h('h3', { class: 'sec__title' }, title), ...rows);

const SHORTCUTS = [
  ['shortcut_search', 'Ctrl F'],
  ['shortcut_new', 'Ctrl N'],
  ['shortcut_lock', 'Ctrl L'],
  ['shortcut_copy_password', 'Ctrl Shift C'],
  ['shortcut_copy_username', 'Ctrl Shift U'],
  ['shortcut_close', 'Esc'],
];

export async function openSettings({ onChange } = {}) {
  const info = await window.vk.info({});
  const mac = store.platform === 'darwin';

  async function set(change) {
    const r = await window.vk.setPrefs({ prefs: change });
    if (r.ok) Object.assign(store.prefs, r.prefs);
    return r;
  }

  const prefs = store.prefs;
  const body = h(
    'div',
    { class: 'settings' },
    section(
      t('settings_appearance'),
      setting(t('settings_theme'), segmented({ label: t('settings_theme'), value: prefs.theme, options: ['system', 'dark', 'light'].map((value) => ({ value, label: t(`theme_${value}`) })), onChange: (theme) => set({ theme }) })),
      setting(
        t('settings_accent'),
        segmented({
          label: t('settings_accent'),
          value: prefs.accent,
          options: ['teal', 'violet', 'amber', 'rose'].map((value) => ({ value, label: t(`accent_${value}`), swatch: true })),
          onChange: async (accent) => {
            await set({ accent });
            document.documentElement.dataset.accent = accent;
          },
        }),
      ),
      setting(
        t('settings_language'),
        segmented({
          label: t('settings_language'),
          value: prefs.lang,
          options: [{ value: 'en', label: 'English' }, { value: 'id', label: 'Indonesia' }],
          onChange: async (lang) => {
            await set({ lang });
            dialog.close();
            await app.route();
            openSettings({ onChange });
          },
        }),
      ),
    ),
    section(
      t('settings_security'),
      setting(t('settings_autolock'), select({ label: t('settings_autolock'), value: prefs.autoLockMin, options: [1, 2, 5, 10, 15, 30].map((n) => ({ value: n, label: t('minutes', { n }) })), onChange: (autoLockMin) => set({ autoLockMin }) })),
      setting(t('settings_clipboard'), select({ label: t('settings_clipboard'), value: prefs.clipboardSec, options: [10, 20, 30, 60].map((n) => ({ value: n, label: t('seconds', { n }) })), onChange: (clipboardSec) => set({ clipboardSec }) })),
      switchRow({ label: t('settings_lockmin'), checked: prefs.lockOnMinimize, onChange: (lockOnMinimize) => set({ lockOnMinimize }) }),
      switchRow({ label: t('settings_capture'), note: t('settings_capture_note'), checked: prefs.contentProtection, onChange: (contentProtection) => set({ contentProtection }) }),
      setting(t('settings_changepw'), button(t('btn_change'), { kind: 'secondary', onClick: () => openChangePasswordDialog() })),
    ),
    section(
      t('settings_privacy'),
      switchRow({
        label: t('settings_icons'),
        note: t('settings_icons_note'),
        checked: prefs.icons,
        onChange: async (icons) => {
          await set({ icons });
          onChange?.();
        },
      }),
      setting(
        t('settings_icons_refresh'),
        button(t('btn_retry'), {
          kind: 'secondary',
          iconName: 'refresh',
          onClick: async () => {
            await window.vk.refreshIcons({});
            toast(t('saved_toast'));
          },
        }),
      ),
    ),
    section(
      t('settings_data'),
      setting(
        t('settings_export'),
        button(t('btn_export'), {
          kind: 'secondary',
          iconName: 'download',
          onClick: async () => {
            const r = await window.vk.exportBackup({});
            if (r.ok) toast(t('export_done', { name: r.name }));
            else if (r.error !== 'cancelled') toast(t('generic_error'), { tone: 'danger' });
          },
        }),
        t('settings_export_note'),
      ),
      setting(t('settings_import'), button(t('btn_choose'), { kind: 'secondary', iconName: 'upload', onClick: () => runImport(() => onChange?.()) }), t('settings_import_note')),
      setting(t('settings_folder'), button(t('btn_show'), { kind: 'secondary', iconName: 'folder', onClick: () => window.vk.showFolder({}) })),
      setting(t('settings_reset'), button(t('btn_reset'), { kind: 'danger', iconName: 'trash', onClick: () => openResetDialog() }), t('settings_reset_note')),
    ),
    section(
      t('settings_shortcuts'),
      h('dl', { class: 'keys' }, SHORTCUTS.flatMap(([label, keys]) => [h('dt', {}, t(label)), h('dd', {}, keys.split(' ').map((k) => h('kbd', {}, k === 'Ctrl' && mac ? '⌘' : k)))])),
    ),
    section(
      t('settings_about'),
      h(
        'dl',
        { class: 'about' },
        h('dt', {}, t('about_version')),
        h('dd', {}, info.version),
        h('dt', {}, t('about_engine')),
        h('dd', {}, `Electron ${info.electron}, Chromium ${info.chrome.split('.')[0]}, Node ${info.node}, ${info.platform}`),
        h('dt', {}, t('about_sandbox')),
        h('dd', {}, info.sandbox ? t('sandbox_on') : t('sandbox_off_short')),
        h('dt', {}, t('about_data')),
        h('dd', { class: 'about__path' }, info.dataDir),
      ),
      h('p', { class: 'note' }, t('about_license')),
      h('p', { class: 'note' }, t('copyright')),
    ),
  );
  const dialog = openDialog({ title: t('settings'), variant: 'wide', body, footer: [button(t('close'), { kind: 'secondary', onClick: () => dialog.close() })] });
  void getLang;
}
