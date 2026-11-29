// Small reusable widgets: buttons, fields, the strength meter, switches, segmented controls and dialogs.
import { h } from './dom.js';
import { icon } from './icons.js';
import { t } from './i18n.js';
import { estimate, LABELS } from './shared/strength.js';

let counter = 0;
export const uid = (prefix = 'id') => `${prefix}${++counter}`;

export function button(label, { kind = 'secondary', onClick, type = 'button', iconName, disabled = false, title, className = '' } = {}) {
  return h(
    'button',
    { type, class: `btn btn--${kind}${className ? ` ${className}` : ''}`, onclick: onClick, disabled, title },
    iconName ? icon(iconName, { size: 16 }) : null,
    label ? h('span', {}, label) : null,
  );
}

export function iconButton(name, label, onClick, { className = '', pressed } = {}) {
  return h(
    'button',
    { type: 'button', class: `icon-btn${className ? ` ${className}` : ''}`, 'aria-label': label, title: label, 'aria-pressed': pressed === undefined ? undefined : String(pressed), onclick: onClick },
    icon(name),
  );
}

export function field(label, control, { hint, error, id } = {}) {
  return h('div', { class: 'field' }, h('label', { for: id }, label), control, hint ? h('p', { class: 'note' }, hint) : null, error ? h('p', { class: 'field__error', role: 'alert' }, error) : null);
}

export function textInput({ id = uid('in'), value = '', placeholder = '', type = 'text', autocomplete = 'off', onInput, mono = false } = {}) {
  const input = h('input', { id, type, class: mono ? 'input input--mono' : 'input', value, placeholder, autocomplete, spellcheck: 'false', autocapitalize: 'off' });
  if (onInput) input.addEventListener('input', () => onInput(input.value));
  return input;
}

// A password input with a show/hide button. `value()` is read when needed; nothing is stored here.
export function passwordField({ label, autocomplete = 'off', placeholder = '', onInput, onEnter, hint } = {}) {
  const id = uid('pw');
  const input = h('input', { id, type: 'password', class: 'input input--mono', autocomplete, placeholder, spellcheck: 'false', autocapitalize: 'off' });
  input.addEventListener('input', () => onInput?.(input.value));
  input.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') onEnter?.();
  });
  const toggle = h('button', { type: 'button', class: 'icon-btn pw__toggle' });
  const setVisible = (show) => {
    input.type = show ? 'text' : 'password';
    toggle.setAttribute('aria-pressed', String(show));
    toggle.setAttribute('aria-label', show ? t('hide') : t('show'));
    toggle.title = show ? t('hide') : t('show');
    toggle.replaceChildren(icon(show ? 'eye-off' : 'eye'));
  };
  toggle.addEventListener('click', () => setVisible(input.type === 'password'));
  setVisible(false);
  return { el: field(label, h('div', { class: 'pw' }, input, toggle), { id, hint }), input, setVisible, value: () => input.value };
}

export function meter() {
  const segments = [0, 1, 2, 3].map(() => h('span', { class: 'meter__seg' }));
  const name = h('strong', {});
  const bits = h('span', { class: 'muted' });
  const el = h('div', { class: 'meter', 'aria-live': 'polite' }, h('div', { class: 'meter__bar', 'aria-hidden': 'true' }, segments), h('div', { class: 'meter__label' }, name, bits));
  return {
    el,
    update(password) {
      const empty = !password;
      const { bits: b, score } = estimate(password ?? '');
      segments.forEach((segment, i) => {
        segment.className = !empty && i < Math.max(1, score) ? `meter__seg meter__seg--${score}` : 'meter__seg';
      });
      name.textContent = empty ? '' : t(`strength_${LABELS[score]}`);
      bits.textContent = empty ? '' : t('strength_bits', { n: Math.round(b) });
    },
  };
}

export function switchRow({ label, note, checked, onChange }) {
  const id = uid('sw');
  const input = h('input', { id, type: 'checkbox', role: 'switch', class: 'switch__input', checked });
  input.addEventListener('change', () => onChange(input.checked));
  return h(
    'div',
    { class: 'setting' },
    h('div', { class: 'setting__text' }, h('label', { for: id }, label), note ? h('p', { class: 'note' }, note) : null),
    h('span', { class: 'switch' }, input, h('span', { class: 'switch__track', 'aria-hidden': 'true' })),
  );
}

export function checkbox({ label, checked = false, onChange }) {
  const id = uid('cb');
  const input = h('input', { id, type: 'checkbox', class: 'check__input', checked });
  input.addEventListener('change', () => onChange?.(input.checked));
  return { el: h('div', { class: 'check' }, input, h('label', { for: id }, label)), input };
}

export function segmented({ label, options, value, onChange }) {
  const buttons = options.map((option) => {
    const b = h('button', { type: 'button', role: 'radio', class: option.swatch ? `seg__btn seg__btn--swatch seg__btn--${option.value}` : 'seg__btn', 'aria-checked': String(option.value === value) }, option.swatch ? h('span', { class: 'seg__dot', 'aria-hidden': 'true' }) : null, h('span', {}, option.label));
    b.addEventListener('click', () => {
      buttons.forEach((other) => other.setAttribute('aria-checked', String(other === b)));
      onChange(option.value);
    });
    return b;
  });
  return h('div', { class: 'seg', role: 'radiogroup', 'aria-label': label }, buttons);
}

export function select({ label, options, value, onChange }) {
  const el = h('select', { class: 'select', 'aria-label': label }, options.map((o) => h('option', { value: String(o.value), selected: o.value === value }, o.label)));
  el.addEventListener('change', () => onChange(options.find((o) => String(o.value) === el.value).value));
  return el;
}

// Native <dialog>: focus is trapped, Escape closes it, and the page behind is inert.
export function openDialog({ title, body, footer, variant = 'modal', onClose }) {
  const titleId = uid('dlg');
  const dlg = h('dialog', { class: `dlg dlg--${variant}`, 'aria-labelledby': titleId });
  dlg.append(
    h('div', { class: 'dlg__head' }, h('h2', { id: titleId, class: 'dlg__title' }, title), iconButton('x', t('close'), () => dlg.close())),
    h('div', { class: 'dlg__body' }, body),
    footer ? h('div', { class: 'dlg__foot' }, footer) : null,
  );
  document.body.append(dlg);
  dlg.addEventListener('close', () => {
    dlg.remove();
    onClose?.();
  });
  dlg.addEventListener('mousedown', (event) => {
    if (event.target === dlg) dlg.close(); // a click on the dimmed area outside the panel
  });
  dlg.showModal();
  return { dlg, close: () => dlg.close() };
}

export const closeAllDialogs = () => document.querySelectorAll('dialog[open]').forEach((d) => d.close());
