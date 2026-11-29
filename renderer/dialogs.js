// Dialogs used from more than one place: resetting a vault whose password is lost, and changing the master password.
import { h } from './dom.js';
import { t } from './i18n.js';
import { app, store } from './store.js';
import { button, field, meter, openDialog, passwordField, textInput, uid } from './components.js';
import { isAcceptableMaster, MASTER_MIN_LENGTH } from './shared/strength.js';
import { toast } from './toast.js';

// Pick a CSV file, import it, and report what happened. `done` runs after a successful import.
export async function runImport(done) {
  const r = await window.vk.importCsv({});
  if (r.ok) {
    toast(t('import_result', { n: r.added, s: r.skipped, d: r.duplicates }));
    await done?.();
  } else if (r.error !== 'cancelled') {
    const key = `import_error_${r.error}`;
    toast(t(key) === key ? t('generic_error') : t(key), { tone: 'danger' });
  }
}

const CONFIRM_WORD = 'ERASE';

// The only way forward after forgetting the master password: erase the vault and start again.
export function openResetDialog() {
  const input = textInput({ id: uid('erase'), placeholder: CONFIRM_WORD });
  const confirm = button(t('reset_confirm'), { kind: 'danger', disabled: true });
  input.addEventListener('input', () => {
    confirm.disabled = input.value !== CONFIRM_WORD;
  });
  const dialog = openDialog({
    title: t('reset_title'),
    variant: 'modal modal--danger',
    body: h('div', { class: 'stack' }, h('p', { class: 'strong' }, t('reset_body1')), h('p', {}, t('reset_body2')), h('p', { class: 'muted' }, t('reset_body3')), field(t('reset_type', { word: CONFIRM_WORD }), input, { id: input.id })),
    footer: [button(t('cancel'), { onClick: () => dialog.close() }), confirm],
  });
  confirm.addEventListener('click', async () => {
    confirm.disabled = true;
    const r = await window.vk.erase({ confirm: input.value });
    if (!r.ok) {
      confirm.disabled = false;
      toast(t('generic_error'), { tone: 'danger' });
      return;
    }
    dialog.close();
    store.lockNote = t('reset_done');
    store.weakMaster = false;
    await app.route();
  });
  input.focus();
}

export function openChangePasswordDialog() {
  let busy = false;
  const note = h('p', { class: 'note' }, t('changepw_note'));
  const error = h('p', { class: 'field__error', role: 'alert' });
  let refused = ''; // what the main process last said no to; it stays on screen until the person changes something
  const m = meter();
  const current = passwordField({ label: t('changepw_current'), autocomplete: 'current-password' });
  const next = passwordField({ label: t('changepw_new'), autocomplete: 'new-password', onInput: (v) => { m.update(v); edited(); } });
  const again = passwordField({ label: t('field_confirm'), autocomplete: 'new-password', onInput: () => edited(), onEnter: () => submit() });
  const submitButton = button(t('changepw_button'), { kind: 'primary', disabled: true, onClick: () => submit() });

  function validate() {
    const v = next.value();
    let message = '';
    if (v && v.length < MASTER_MIN_LENGTH) message = t('setup_hint_short', { n: MASTER_MIN_LENGTH });
    else if (v && !isAcceptableMaster(v)) message = t('setup_hint_weak');
    else if (again.value() && again.value() !== v) message = t('setup_hint_mismatch');
    error.textContent = message || refused;
    submitButton.disabled = busy || !current.value() || !v || !isAcceptableMaster(v) || v !== again.value();
  }
  function edited() {
    refused = '';
    validate();
  }
  current.input.addEventListener('input', edited);

  async function submit() {
    if (submitButton.disabled) return;
    busy = true;
    submitButton.disabled = true;
    const r = await window.vk.changePassword({ current: current.value(), next: next.value() });
    busy = false;
    if (r.ok) {
      store.weakMaster = false;
      document.querySelector('.banner')?.remove();
      dialog.close();
      toast(t('changepw_done'));
      return;
    }
    refused = r.error === 'wrong' ? t('changepw_wrong') : r.error === 'weak' ? t('setup_hint_weak') : t('generic_error');
    validate();
    if (r.error === 'wrong') current.input.select();
  }

  const dialog = openDialog({
    title: t('changepw_title'),
    body: h('div', { class: 'stack' }, current.el, next.el, m.el, again.el, error, note),
    footer: [button(t('cancel'), { onClick: () => dialog.close() }), submitButton],
  });
  current.input.focus();
}
