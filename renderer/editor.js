// Add or edit an entry in a side sheet, with the password generator.
import { h } from './dom.js';
import { icon } from './icons.js';
import { t } from './i18n.js';
import { button, checkbox, field, meter, openDialog, passwordField, segmented, select, textInput, uid } from './components.js';
import { generatePassphrase, generatePassword, passphraseBits } from './shared/generator.js';
import { estimate } from './shared/strength.js';
import { toast } from './toast.js';

const hostFrom = (url) => {
  try {
    return new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(url) ? url : `https://${url}`).hostname.replace(/^www\./, '');
  } catch {
    return '';
  }
};

function generatorPanel(onUse) {
  const opts = { mode: 'random', length: 20, lower: true, upper: true, digits: true, symbols: true, readable: false, words: 5, separator: '-', capitalize: false };
  let current = '';
  const preview = h('output', { class: 'gen__preview', 'aria-live': 'polite' });
  const bits = h('span', { class: 'muted' });
  const body = h('div', { class: 'gen__opts' });

  function regenerate() {
    current = opts.mode === 'random' ? generatePassword(opts) : generatePassphrase(opts);
    preview.textContent = current;
    bits.textContent = t('strength_bits', { n: Math.round(opts.mode === 'random' ? estimate(current).bits : passphraseBits(opts.words)) });
  }

  const slider = (label, key, min, max) => {
    const value = h('span', { class: 'gen__value' }, String(opts[key]));
    const input = h('input', { type: 'range', class: 'range', min, max, value: opts[key], 'aria-label': label });
    input.addEventListener('input', () => {
      opts[key] = Number(input.value);
      value.textContent = input.value;
      regenerate();
    });
    return h('div', { class: 'gen__row' }, h('span', {}, label), input, value);
  };
  const classBox = (key, label) => {
    const box = checkbox({
      label,
      checked: opts[key],
      onChange: (on) => {
        opts[key] = on;
        if (!['lower', 'upper', 'digits', 'symbols'].some((k) => opts[k])) {
          opts[key] = true; // at least one kind of character must stay selected
          box.input.checked = true;
        }
        regenerate();
      },
    });
    return box.el;
  };

  function drawOptions() {
    if (opts.mode === 'random') {
      body.replaceChildren(
        slider(t('gen_length'), 'length', 8, 64),
        h('div', { class: 'gen__classes' }, classBox('lower', t('gen_lower')), classBox('upper', t('gen_upper')), classBox('digits', t('gen_digits')), classBox('symbols', t('gen_symbols'))),
        checkbox({ label: t('gen_readable'), checked: opts.readable, onChange: (on) => { opts.readable = on; regenerate(); } }).el,
      );
    } else {
      body.replaceChildren(
        slider(t('gen_words'), 'words', 4, 10),
        h(
          'div',
          { class: 'gen__row' },
          h('span', {}, t('gen_separator')),
          select({ label: t('gen_separator'), options: [{ value: '-', label: '-' }, { value: '.', label: '.' }, { value: '_', label: '_' }, { value: ' ', label: '␣' }, { value: '', label: '—' }], value: opts.separator, onChange: (v) => { opts.separator = v; regenerate(); } }),
        ),
        checkbox({ label: t('gen_capitalize'), checked: opts.capitalize, onChange: (on) => { opts.capitalize = on; regenerate(); } }).el,
      );
    }
    regenerate();
  }

  const el = h(
    'div',
    { class: 'gen', hidden: true },
    segmented({
      label: t('editor_generate'),
      options: [{ value: 'random', label: t('gen_random') }, { value: 'passphrase', label: t('gen_passphrase') }],
      value: opts.mode,
      onChange: (mode) => {
        opts.mode = mode;
        drawOptions();
      },
    }),
    body,
    h('div', { class: 'gen__out' }, preview, bits),
    h('div', { class: 'gen__actions' }, button(t('gen_again'), { kind: 'quiet', iconName: 'refresh', onClick: regenerate }), button(t('gen_use'), { kind: 'secondary', iconName: 'check', onClick: () => onUse(current) })),
  );
  drawOptions();
  return {
    el,
    toggle() {
      el.hidden = !el.hidden;
      if (!el.hidden) regenerate();
      return !el.hidden;
    },
    hide() {
      el.hidden = true;
    },
  };
}

export async function openEditor({ id, onSaved }) {
  let existing = null;
  if (id) {
    const r = await window.vk.edit({ id });
    if (!r.ok) return;
    existing = r.entry;
  }
  let removeTotp = false;
  const errors = {};
  const errorFor = (name) => (errors[name] = h('p', { class: 'field__error', role: 'alert' }));

  const url = textInput({ id: uid('url'), value: existing?.url ?? '', placeholder: t('editor_url_ph'), onInput: () => { title.placeholder = hostFrom(url.value) || t('editor_title_ph'); } });
  const title = textInput({ id: uid('title'), value: existing?.title ?? '', placeholder: t('editor_title_ph') });
  const username = textInput({ id: uid('user'), value: existing?.username ?? '', autocomplete: 'off' });
  const m = meter();
  const gen = generatorPanel((value) => {
    password.input.value = value;
    password.setVisible(true);
    m.update(value);
    gen.hide();
  });
  const password = passwordField({ label: t('field_password'), autocomplete: 'new-password', placeholder: existing ? t('editor_password_keep') : '', onInput: (v) => m.update(v) });
  const totp = passwordField({ label: t('field_totp'), autocomplete: 'off', placeholder: existing?.hasTotp ? t('editor_totp_keep') : '', hint: existing?.hasTotp ? null : t('editor_totp_hint') });
  const notes = h('textarea', { id: uid('notes'), class: 'textarea', rows: 4, spellcheck: 'false' });
  notes.value = existing?.notes ?? '';
  const tags = textInput({ id: uid('tags'), value: existing?.tags.join(', ') ?? '', placeholder: 'work, bank' });
  const favorite = checkbox({ label: t('editor_favorite'), checked: existing?.favorite ?? false });

  const generate = button(t('editor_generate'), { kind: 'quiet', iconName: 'dice', onClick: () => gen.toggle() });
  const removeButton = existing?.hasTotp
    ? button(t('editor_totp_remove'), {
        kind: 'quiet',
        iconName: 'trash',
        onClick: () => {
          removeTotp = true;
          totp.input.value = '';
          totp.input.disabled = true;
          removeButton.replaceWith(h('p', { class: 'note' }, t('editor_totp_removed')));
        },
      })
    : null;
  const save = button(t('save'), { kind: 'primary', type: 'submit' });

  async function submit() {
    for (const p of Object.values(errors)) p.textContent = '';
    const entry = {
      title: title.value.trim(),
      url: url.value.trim(),
      username: username.value.trim(),
      notes: notes.value,
      tags: tags.value.split(',').map((s) => s.trim()).filter(Boolean),
      favorite: favorite.input.checked,
    };
    if (existing) entry.id = existing.id;
    if (password.value()) entry.password = password.value();
    if (removeTotp) entry.totp = '';
    else if (totp.value().trim()) entry.totp = totp.value().trim();
    if (!existing && !entry.password) {
      errors.password.textContent = t('error_required');
      password.input.focus();
      return;
    }
    save.disabled = true;
    const r = await window.vk.save({ entry });
    save.disabled = false;
    if (r.ok) {
      dialog.close();
      toast(t('saved_toast'));
      onSaved?.(r.id);
      return;
    }
    const target = { title, url, username, password: password.input, totp: totp.input, notes, tags }[r.field] ?? title;
    const messages = {
      password: entry.password ? t('error_long') : t('error_required'),
      title: entry.title || entry.url ? t('error_long') : t('error_required'),
      totp: t('error_totp'),
      tags: t('error_tags'),
    };
    (errors[r.field] ?? errors.title).textContent = messages[r.field] ?? t('error_long');
    target.focus();
  }

  const form = h(
    'form',
    { class: 'editor', novalidate: true, onsubmit: (event) => { event.preventDefault(); submit(); } },
    field(t('field_website'), url, { id: url.id }),
    field(t('field_title'), title, { id: title.id }),
    errorFor('title'),
    field(t('field_username'), username, { id: username.id }),
    password.el,
    errorFor('password'),
    h('div', { class: 'editor__strength' }, m.el, generate),
    gen.el,
    totp.el,
    removeButton,
    errorFor('totp'),
    field(t('field_notes'), notes, { id: notes.id }),
    field(t('field_tags'), tags, { id: tags.id, hint: t('editor_tags_hint') }),
    errorFor('tags'),
    favorite.el,
  );
  form.addEventListener('keydown', (event) => {
    if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
      event.preventDefault();
      submit();
    }
  });
  save.addEventListener('click', (event) => {
    event.preventDefault();
    submit();
  });

  const dialog = openDialog({
    title: existing ? t('editor_edit') : t('editor_new'),
    variant: 'sheet',
    body: form,
    footer: [button(t('cancel'), { onClick: () => dialog.close() }), save],
  });
  void icon;
  (existing ? title : url).focus();
}
