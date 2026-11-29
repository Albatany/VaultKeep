// The lock screen: create a vault, unlock it, upgrade a v1 vault, or restore a backup.
import { h } from './dom.js';
import { icon, logo } from './icons.js';
import { getLang, t } from './i18n.js';
import { createDial } from './dial.js';
import { app, sleep, store } from './store.js';
import { button, checkbox, passwordField } from './components.js';
import { generatePassphrase } from './shared/generator.js';
import { estimate, isAcceptableMaster, LABELS, MASTER_MIN_BITS, MASTER_MIN_LENGTH } from './shared/strength.js';
import { openResetDialog } from './dialogs.js';
import { toast } from './toast.js';

const TICKS = 90; // one tick per bit of password strength

function languageToggle() {
  const option = (code, label) =>
    h('button', {
      type: 'button',
      class: 'lang__btn',
      'aria-pressed': String(getLang() === code),
      onclick: async () => {
        if (getLang() === code) return;
        await window.vk.setPrefs({ prefs: { lang: code } });
        await app.route();
      },
    }, label);
  return h('div', { class: 'lang', role: 'group', 'aria-label': t('language_toggle') }, option('en', 'EN'), option('id', 'ID'));
}

function frame(root, dial, ...content) {
  root.replaceChildren(
    h(
      'main',
      { class: 'lock' },
      h('header', { class: 'lock__top' }, h('div', { class: 'wordmark' }, logo(22), h('span', {}, 'VaultKeep')), languageToggle()),
      h('div', { class: 'lock__stage' }, dial.el, h('div', { class: 'lock__panel' }, ...content)),
      h('footer', { class: 'lock__foot' }, store.sandbox ? null : h('p', { class: 'lock__warn' }, icon('alert', { size: 15 }), t('sandbox_off')), t('copyright')),
    ),
  );
}

const lockIcon = () => icon('lock', { size: 34 });

// Wrong-password delay: the ring drains while the form is locked.
function countdown(ms, dial, { message, setEnabled }) {
  const end = Date.now() + ms;
  setEnabled(false);
  const timer = setInterval(() => {
    const left = end - Date.now();
    if (left <= 0) {
      clearInterval(timer);
      dial.setLit(0);
      message('');
      setEnabled(true);
      return;
    }
    dial.setLit(Math.ceil((left / ms) * TICKS), 'danger');
    message(t('unlock_wait', { n: Math.ceil(left / 1000) }));
  }, 100);
  return () => clearInterval(timer);
}

export function showLock(root, state) {
  if (state.phase === 'setup') setupScreen(root);
  else unlockScreen(root, state);
}

// ---- create ------------------------------------------------------------------------------------

function setupScreen(root) {
  const dial = createDial({ ticks: TICKS, gate: MASTER_MIN_BITS, labels: [20, 40, 60, 80].map((n) => ({ at: n, text: String(n) })) });
  dial.center.append(lockIcon());
  let busy = false;
  let suggested = false;

  const hint = h('p', { class: 'lock__hint', 'aria-live': 'polite' });
  const pw = passwordField({ label: t('field_master'), autocomplete: 'new-password', onInput: () => { suggested = false; update(); } });
  const again = passwordField({ label: t('field_confirm'), autocomplete: 'new-password', onInput: () => update() });
  const ack = checkbox({ label: t('setup_ack'), onChange: () => update() });
  const create = button(t('setup_create'), { kind: 'primary', type: 'submit', disabled: true, className: 'btn--wide' });

  function update() {
    const value = pw.value();
    const { bits, score } = estimate(value);
    dial.setLit(value ? Math.min(TICKS, Math.floor(bits)) : 0, (i) => (i < MASTER_MIN_BITS ? 'warn' : 'accent'));
    dial.center.replaceChildren(
      ...(value ? [h('strong', { class: 'dial__word' }, t(`strength_${LABELS[score]}`)), h('span', { class: 'dial__sub' }, t('strength_bits', { n: Math.round(bits) }))] : [lockIcon()]),
    );
    const ok = isAcceptableMaster(value);
    const same = value === again.value();
    let message = t('setup_hint_empty');
    if (value && value.length < MASTER_MIN_LENGTH) message = t('setup_hint_short', { n: MASTER_MIN_LENGTH });
    else if (value && !ok) message = t('setup_hint_weak');
    else if (ok && again.value() && !same) message = t('setup_hint_mismatch');
    else if (ok) message = suggested ? t('setup_suggested') : t('setup_hint_ok');
    hint.textContent = message;
    create.disabled = busy || !(ok && same && ack.input.checked);
  }

  function suggest() {
    const phrase = generatePassphrase({ words: 6, separator: '-' });
    pw.input.value = phrase;
    again.input.value = phrase;
    pw.setVisible(true);
    again.setVisible(true);
    suggested = true;
    update();
  }

  async function submit() {
    if (create.disabled) return;
    busy = true;
    create.disabled = true;
    dial.setState('busy');
    const r = await window.vk.create({ password: pw.value() });
    if (r.ok) {
      pw.input.value = '';
      again.input.value = '';
      dial.setLit(TICKS);
      dial.setState('open');
      await sleep(320);
      await app.route();
      return;
    }
    busy = false;
    dial.setState('idle');
    update();
    hint.textContent = r.error === 'weak' ? t('setup_hint_weak') : t('generic_error');
  }

  const form = h(
    'form',
    { class: 'lock__form', novalidate: true, onsubmit: (event) => { event.preventDefault(); submit(); } },
    pw.el,
    again.el,
    hint,
    ack.el,
    create,
    h('div', { class: 'lock__alt' }, button(t('setup_suggest'), { kind: 'quiet', iconName: 'dice', onClick: suggest }), button(t('setup_restore'), { kind: 'quiet', iconName: 'upload', onClick: () => restoreScreen(root) })),
  );
  frame(root, dial, h('h1', { class: 'lock__title' }, t('setup_title')), h('p', { class: 'lock__lead' }, t('setup_lead')), store.lockNote ? h('p', { class: 'lock__note' }, store.lockNote) : null, form);
  store.lockNote = '';
  update();
  pw.input.focus();
}

// ---- restore -----------------------------------------------------------------------------------

async function restoreScreen(root) {
  const picked = await window.vk.pickBackup();
  if (!picked.ok) {
    if (picked.error === 'not_a_backup') toast(t('restore_bad'), { tone: 'danger' });
    return;
  }
  const dial = createDial({ ticks: TICKS });
  dial.center.append(lockIcon());
  const message = h('p', { class: 'lock__msg', role: 'alert' });
  const pw = passwordField({ label: t('field_master'), autocomplete: 'current-password' });
  const go = button(t('restore_button'), { kind: 'primary', type: 'submit', className: 'btn--wide' });
  let stop = () => {};
  const setEnabled = (on) => {
    go.disabled = !on;
    pw.input.disabled = !on;
    if (on) pw.input.focus();
  };

  async function submit() {
    if (go.disabled || !pw.value()) return;
    go.disabled = true;
    dial.setState('busy');
    const r = await window.vk.restore({ password: pw.value() });
    if (r.ok) {
      pw.input.value = '';
      dial.setLit(TICKS);
      dial.setState('open');
      await sleep(320);
      store.weakMaster = Boolean(r.weakMaster);
      await app.route();
      return;
    }
    dial.setState('error');
    pw.input.value = '';
    message.textContent = r.error === 'not_a_backup' ? t('restore_bad') : r.error === 'wrong' ? t('unlock_wrong') : t('generic_error');
    if (r.waitMs > 0) stop = countdown(r.waitMs, dial, { message: (m) => { message.textContent = m || t('unlock_wrong'); }, setEnabled });
    else setEnabled(true);
  }

  const form = h('form', { class: 'lock__form', novalidate: true, onsubmit: (event) => { event.preventDefault(); submit(); } }, h('p', { class: 'lock__file' }, icon('shield', { size: 16 }), h('span', {}, t('restore_file', { name: picked.name }))), pw.el, message, go, h('div', { class: 'lock__alt' }, button(t('restore_back'), { kind: 'quiet', iconName: 'back', onClick: () => { stop(); setupScreen(root); } })));
  frame(root, dial, h('h1', { class: 'lock__title' }, t('restore_title')), h('p', { class: 'lock__lead' }, t('restore_lead')), form);
  pw.input.focus();
}

// ---- unlock ------------------------------------------------------------------------------------

function unlockScreen(root, state) {
  const dial = createDial({ ticks: TICKS });
  dial.center.append(lockIcon());
  const upgrade = state.v1;
  const message = h('p', { class: 'lock__msg', role: 'alert' });
  const extra = h('div', { class: 'lock__extra' });
  const pw = passwordField({ label: t('field_master'), autocomplete: 'current-password' });
  const go = button(upgrade ? t('unlock_v1_button') : t('unlock_button'), { kind: 'primary', type: 'submit', className: 'btn--wide' });
  let stop = () => {};
  const setEnabled = (on) => {
    go.disabled = !on;
    pw.input.disabled = !on;
    if (on) pw.input.focus();
  };
  const show = (text) => {
    message.textContent = text;
  };

  async function submit() {
    if (go.disabled || !pw.value()) return;
    go.disabled = true;
    show('');
    extra.replaceChildren();
    dial.setState('busy');
    const password = pw.value();
    const r = await (upgrade ? window.vk.migrate({ password }) : window.vk.unlock({ password }));
    if (r.ok) {
      pw.input.value = '';
      dial.setLit(TICKS);
      dial.setState('open');
      store.weakMaster = Boolean(r.weakMaster);
      store.lockNote = '';
      await sleep(300);
      await app.route();
      return;
    }
    dial.setState('error');
    pw.input.value = '';
    if (r.error === 'wrong') show(t('unlock_wrong'));
    else if (r.error === 'corrupt') {
      show(t('unlock_corrupt'));
      if (r.hasBackup) {
        extra.replaceChildren(
          button(t('unlock_recover'), {
            kind: 'secondary',
            onClick: async () => {
              const rec = await window.vk.recover();
              if (rec.ok) {
                extra.replaceChildren();
                show(t('unlock_recovered'));
              } else show(t('generic_error'));
            },
          }),
        );
      }
    } else if (r.error !== 'wait') show(t('generic_error'));
    if (r.waitMs > 0) stop = countdown(r.waitMs, dial, { message: (m) => show(m || t('unlock_wrong')), setEnabled });
    else setEnabled(true);
  }

  const form = h(
    'form',
    { class: 'lock__form', novalidate: true, onsubmit: (event) => { event.preventDefault(); submit(); } },
    pw.el,
    message,
    extra,
    go,
    h('div', { class: 'lock__alt' }, button(t('unlock_forgot'), { kind: 'quiet', onClick: () => openResetDialog() })),
  );
  frame(
    root,
    dial,
    h('h1', { class: 'lock__title' }, t('unlock_title')),
    upgrade ? h('p', { class: 'lock__lead' }, t('unlock_v1')) : null,
    store.lockNote ? h('p', { class: 'lock__note' }, store.lockNote) : null,
    form,
  );
  if (state.waitMs > 0) stop = countdown(state.waitMs, dial, { message: show, setEnabled });
  else pw.input.focus();
}
