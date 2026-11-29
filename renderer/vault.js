// The unlocked view: sidebar (views and tags), the list, and the details of the selected entry.
import { h } from './dom.js';
import { icon, logo } from './icons.js';
import { getLang, t } from './i18n.js';
import { createDial } from './dial.js';
import { app, store } from './store.js';
import { button, iconButton } from './components.js';
import { openChangePasswordDialog, runImport } from './dialogs.js';
import { openEditor } from './editor.js';
import { openSettings } from './settings.js';
import { toast } from './toast.js';

const ui = {
  items: [],
  filter: 'all', // 'all' | 'favorites' | 'attention' | 'tag:<name>'
  query: '',
  selectedId: null,
  checking: false,
  revealed: false,
  notesShown: false,
  timers: new Set(),
  stop: null, // AbortController for the keyboard shortcuts
  nodes: {},
};

const flagged = (item) => item.weak || item.reused || item.breached > 0;
const severity = (item) => (item.breached > 0 ? 3 : 0) + (item.reused ? 2 : 0) + (item.weak ? 1 : 0);

function later(fn, ms) {
  const id = setTimeout(() => {
    ui.timers.delete(id);
    fn();
  }, ms);
  ui.timers.add(id);
  return id;
}
function every(fn, ms) {
  const id = setInterval(fn, ms);
  ui.timers.add(id);
  return id;
}
function stopTimer(id) {
  clearTimeout(id);
  clearInterval(id);
  ui.timers.delete(id);
}

export function teardownVault() {
  for (const id of ui.timers) {
    clearTimeout(id);
    clearInterval(id);
  }
  ui.timers.clear();
  ui.stop?.abort();
  ui.stop = null;
  ui.items = [];
  ui.selectedId = null;
  ui.query = '';
  ui.filter = 'all';
  ui.revealed = false;
  ui.notesShown = false;
  ui.nodes = {};
}

// ---- helpers ------------------------------------------------------------------------------------

function timeAgo(timestamp) {
  const formatter = new Intl.RelativeTimeFormat(getLang(), { numeric: 'auto' });
  const seconds = (timestamp - Date.now()) / 1000;
  const abs = Math.abs(seconds);
  if (abs < 60) return formatter.format(0, 'second');
  for (const [unit, size] of [['year', 31536000], ['month', 2592000], ['day', 86400], ['hour', 3600], ['minute', 60]]) {
    if (abs >= size) return formatter.format(Math.round(seconds / size), unit);
  }
  return '';
}

const hueOf = (text) => [...text].reduce((sum, ch) => (sum * 31 + ch.charCodeAt(0)) % 360, 7);

function avatar(item, size = 'md') {
  const box = h('span', { class: `avatar avatar--${size}` });
  const letter = () => {
    box.replaceChildren((item.title || item.host || '?').trim().charAt(0).toUpperCase());
    box.classList.add('avatar--letter');
    box.style.setProperty('--hue', String(hueOf(item.host || item.title)));
  };
  if (item.icon) {
    const img = h('img', { src: item.icon, alt: '', draggable: 'false' });
    img.addEventListener('error', letter, { once: true });
    box.append(img);
  } else letter();
  return box;
}

function visibleItems() {
  const q = ui.query.trim().toLowerCase();
  let items = ui.items.filter((item) => {
    if (ui.filter === 'favorites' && !item.favorite) return false;
    if (ui.filter === 'attention' && !flagged(item)) return false;
    if (ui.filter.startsWith('tag:') && !item.tags.includes(ui.filter.slice(4))) return false;
    if (!q) return true;
    return [item.title, item.host, item.username, ...item.tags].some((value) => value.toLowerCase().includes(q));
  });
  const collator = new Intl.Collator(getLang(), { sensitivity: 'base', numeric: true });
  items = items.sort((a, b) => (ui.filter === 'attention' ? severity(b) - severity(a) : 0) || collator.compare(a.title, b.title));
  return items;
}

const selected = () => ui.items.find((item) => item.id === ui.selectedId) ?? null;

async function refresh(selectId) {
  const r = await window.vk.list({});
  if (!r.ok) return;
  ui.items = r.items;
  if (selectId !== undefined) ui.selectedId = selectId;
  if (ui.selectedId && !ui.items.some((item) => item.id === ui.selectedId)) ui.selectedId = null;
  renderAll();
}

function select(id) {
  if (ui.selectedId === id) return;
  ui.selectedId = id;
  ui.revealed = false;
  ui.notesShown = false;
  renderList();
  renderDetail();
  ui.nodes.root?.classList.toggle('vault--detail', Boolean(id));
}

async function copy(field) {
  const item = selected();
  if (!item) return;
  const r = await window.vk.copy({ id: item.id, field });
  if (!r.ok) {
    toast(t('nothing_to_copy'), { tone: 'danger' });
    return;
  }
  toast(field === 'username' ? t('copied_username') : field === 'password' ? t('copied_password', { n: r.clearInSec }) : t('copied_totp', { n: r.clearInSec }));
}

function edit(id) {
  openEditor({ id, onSaved: (savedId) => refresh(savedId) });
}

async function remove(item) {
  const r = await window.vk.remove({ id: item.id });
  if (!r.ok) return;
  ui.selectedId = null;
  ui.nodes.root?.classList.remove('vault--detail');
  await refresh();
  toast(t('deleted_toast', { name: item.title }), {
    action: {
      label: t('undo'),
      run: async () => {
        const u = await window.vk.undo({});
        if (u.ok) {
          await refresh(u.id);
          toast(t('restored_toast'));
        }
      },
    },
  });
}

// ---- sidebar ------------------------------------------------------------------------------------

function navButton(key, label, iconName, count) {
  return h(
    'button',
    { type: 'button', class: 'nav', 'aria-current': String(ui.filter === key), onclick: () => setFilter(key) },
    icon(iconName, { size: 17 }),
    h('span', { class: 'nav__label' }, label),
    count ? h('span', { class: 'nav__count' }, String(count)) : null,
  );
}

function setFilter(key) {
  ui.filter = key;
  ui.selectedId = ui.selectedId && visibleItems().some((i) => i.id === ui.selectedId) ? ui.selectedId : null;
  renderAll();
}

function renderSidebar() {
  const tags = new Map();
  for (const item of ui.items) for (const tag of item.tags) tags.set(tag, (tags.get(tag) ?? 0) + 1);
  const attention = ui.items.filter(flagged).length;
  ui.nodes.side.replaceChildren(
    ...[
    h('div', { class: 'wordmark side__brand' }, logo(22), h('span', {}, 'VaultKeep')),
    h(
      'nav',
      { class: 'side__nav', 'aria-label': 'Views' },
      navButton('all', t('nav_all'), 'inbox', ui.items.length),
      navButton('favorites', t('nav_favorites'), 'star', ui.items.filter((i) => i.favorite).length),
      navButton('attention', t('nav_attention'), 'alert', attention),
    ),
    tags.size
      ? h('div', { class: 'side__tags' }, h('h3', { class: 'side__heading' }, t('nav_tags')), ...[...tags].sort((a, b) => a[0].localeCompare(b[0])).map(([tag, count]) => navButton(`tag:${tag}`, tag, 'tag', count)))
      : null,
    h(
      'div',
      { class: 'side__foot' },
      button(t('lock'), { kind: 'quiet', iconName: 'lock', className: 'side__btn', onClick: () => window.vk.lock({}) }),
      button(t('settings'), { kind: 'quiet', iconName: 'sliders', className: 'side__btn', onClick: () => openSettings({ onChange: () => refresh() }) }),
      h('p', { class: 'side__copy' }, t('copyright')),
    ),
    ].filter(Boolean), // replaceChildren would turn a null into the text "null"
  );
}

// ---- list ---------------------------------------------------------------------------------------

function titleOfFilter() {
  if (ui.filter === 'favorites') return t('nav_favorites');
  if (ui.filter === 'attention') return t('nav_attention');
  if (ui.filter.startsWith('tag:')) return ui.filter.slice(4);
  return t('nav_all');
}

function renderListHead() {
  const input = h('input', { class: 'search__input', type: 'text', role: 'searchbox', value: ui.query, placeholder: t('search_placeholder'), 'aria-label': t('search_placeholder'), autocomplete: 'off', spellcheck: 'false' });
  const clearButton = iconButton('x', t('close'), () => {
    input.value = '';
    onSearch('');
    input.focus();
  }, { className: 'search__clear' });
  clearButton.hidden = !ui.query;
  const onSearch = (value) => {
    ui.query = value;
    clearButton.hidden = !value;
    renderList();
  };
  input.addEventListener('input', () => onSearch(input.value));
  ui.nodes.search = input;
  ui.nodes.listHead.replaceChildren(
    h('div', { class: 'list__title-row' }, h('h2', { class: 'list__title' }, titleOfFilter()), button(t('add'), { kind: 'primary', iconName: 'plus', className: 'btn--compact', onClick: () => edit(null) })),
    h('div', { class: 'search' }, icon('search', { size: 16 }), input, clearButton),
  );
}

function renderAttentionTools() {
  const box = ui.nodes.tools;
  if (ui.filter !== 'attention' || !ui.items.length) {
    box.replaceChildren();
    return;
  }
  const run = button(ui.checking ? t('health_checking') : t('health_check'), {
    kind: 'secondary',
    iconName: 'shield',
    disabled: ui.checking,
    onClick: async () => {
      ui.checking = true;
      renderAttentionTools();
      const r = await window.vk.breachCheck({});
      ui.checking = false;
      if (r.ok) {
        toast(t('health_result', { n: r.checked, m: r.found }));
        await refresh();
      } else {
        toast(r.error === 'network' ? t('health_fail') : t('generic_error'), { tone: 'danger' });
        renderAttentionTools();
      }
    },
  });
  box.replaceChildren(run, h('p', { class: 'note' }, t('health_note')));
}

function row(item) {
  const issues = [item.breached > 0 ? t('badge_breached') : null, item.reused ? t('badge_reused') : null, item.weak ? t('badge_weak') : null].filter(Boolean);
  return h(
    'li',
    {},
    h(
      'button',
      { type: 'button', class: 'row', 'data-id': item.id, 'aria-current': String(item.id === ui.selectedId), onclick: () => select(item.id) },
      avatar(item),
      h('span', { class: 'row__text' }, h('span', { class: 'row__title' }, item.title), h('span', { class: 'row__sub' }, item.username || item.host)),
      h(
        'span',
        { class: 'row__flags' },
        issues.length ? h('span', { class: 'row__alert', title: issues.join(', ') }, icon('alert', { size: 15 }), h('span', { class: 'sr-only' }, issues.join(', '))) : null,
        item.favorite ? h('span', { class: 'row__star', title: t('nav_favorites') }, icon('star', { size: 14, filled: true })) : null,
      ),
    ),
  );
}

function renderList() {
  const items = visibleItems();
  renderAttentionTools();
  const box = ui.nodes.items;
  if (!items.length) {
    let body;
    if (!ui.items.length) {
      body = h(
        'div',
        { class: 'empty' },
        icon('inbox', { size: 30 }),
        h('h3', { class: 'empty__title' }, t('list_empty_title')),
        h('p', {}, t('list_empty_body')),
        h('div', { class: 'empty__actions' }, button(t('add'), { kind: 'primary', iconName: 'plus', onClick: () => edit(null) }), button(t('list_empty_import'), { kind: 'secondary', iconName: 'upload', onClick: importCsv })),
      );
    } else {
      const text = ui.query ? t('list_nomatch', { q: ui.query }) : ui.filter === 'attention' ? t('attention_empty') : t('list_nothing');
      body = h('div', { class: 'empty' }, h('p', {}, text));
    }
    box.replaceChildren(body);
    return;
  }
  box.replaceChildren(h('ul', { class: 'list__ul' }, items.map(row)));
}

const importCsv = () => runImport(() => refresh());

// ---- detail -------------------------------------------------------------------------------------

function sheetRow(label, ...value) {
  return h('div', { class: 'sheet__row' }, h('dt', {}, label), h('dd', {}, ...value));
}

function passwordRow(item) {
  const text = h('span', { class: 'secret' }, '•'.repeat(12));
  let hideTimer = null;
  const toggle = iconButton('eye', t('detail_reveal'), async () => {
    if (ui.revealed) return conceal();
    const r = await window.vk.reveal({ id: item.id, field: 'password' });
    if (!r.ok) return;
    ui.revealed = true;
    text.textContent = r.value;
    text.classList.add('secret--shown');
    toggle.replaceChildren(icon('eye-off'));
    toggle.setAttribute('aria-label', t('detail_conceal'));
    toggle.title = t('detail_conceal');
    hideTimer = later(conceal, 20_000);
  });
  function conceal() {
    stopTimer(hideTimer);
    ui.revealed = false;
    text.textContent = '•'.repeat(12);
    text.classList.remove('secret--shown');
    toggle.replaceChildren(icon('eye'));
    toggle.setAttribute('aria-label', t('detail_reveal'));
    toggle.title = t('detail_reveal');
  }
  return sheetRow(t('field_password'), text, h('span', { class: 'sheet__tools' }, toggle, iconButton('copy', t('copy'), () => copy('password'))));
}

function totpRow(item) {
  const code = h('span', { class: 'totp__code' }, '··· ···');
  const holder = h('span', { class: 'totp__ring' });
  let dial = null;
  let period = 30;
  let endAt = 0;
  let ticker = null;

  async function load() {
    const r = await window.vk.totp({ id: item.id });
    if (!r.ok) {
      code.textContent = '—';
      return;
    }
    period = r.period;
    endAt = Date.now() + r.remaining * 1000;
    const half = Math.ceil(r.code.length / 2);
    code.textContent = `${r.code.slice(0, half)} ${r.code.slice(half)}`;
    if (!dial) {
      dial = createDial({ ticks: Math.min(period, 60), compact: true });
      holder.replaceChildren(dial.el);
    }
    tick();
  }
  function tick() {
    const left = Math.max(0, (endAt - Date.now()) / 1000);
    if (!dial) return;
    dial.setLit(Math.ceil((left * Math.min(period, 60)) / period), left <= 5 ? 'warn' : 'accent');
    dial.center.textContent = String(Math.ceil(left));
    if (left <= 0) load();
  }
  ticker = every(tick, 250);
  void ticker;
  load();
  return sheetRow(t('field_totp'), h('span', { class: 'totp' }, holder, code), h('span', { class: 'sheet__tools' }, iconButton('copy', t('copy'), () => copy('totp'))));
}

function notesRow(item) {
  const body = h('span', { class: 'notes' });
  const show = button(t('detail_notes_show'), {
    kind: 'quiet',
    iconName: 'eye',
    onClick: async () => {
      if (ui.notesShown) {
        ui.notesShown = false;
        body.replaceChildren(show);
        show.querySelector('span').textContent = t('detail_notes_show');
        return;
      }
      const r = await window.vk.reveal({ id: item.id, field: 'notes' });
      if (!r.ok) return;
      ui.notesShown = true;
      body.replaceChildren(h('span', { class: 'notes__text' }, r.value), h('button', { type: 'button', class: 'link', onclick: () => { ui.notesShown = false; body.replaceChildren(show); } }, t('detail_notes_hide')));
    },
  });
  body.append(show);
  return sheetRow(t('field_notes'), body);
}

function healthLines(item) {
  const lines = [];
  if (item.breached > 0) lines.push(['danger', t('health_breached', { n: item.breached.toLocaleString(getLang()) })]);
  if (item.reused) lines.push(['warn', t('health_reused')]);
  if (item.weak) lines.push(['warn', t('health_weak')]);
  return lines;
}

function renderDetail() {
  const box = ui.nodes.detail;
  for (const id of [...ui.timers]) stopTimer(id); // timers of the previous entry (code ticker, auto-hide)
  const item = selected();
  if (!item) {
    box.replaceChildren(h('div', { class: 'detail__none' }, icon('shield', { size: 34 }), h('p', {}, t('detail_none'))));
    return;
  }
  const lines = healthLines(item);
  box.replaceChildren(
    h(
      'article',
      { class: 'detail__card' },
      h(
        'header',
        { class: 'detail__head' },
        iconButton('back', t('detail_back'), () => {
          ui.selectedId = null;
          ui.nodes.root.classList.remove('vault--detail');
          renderList();
          renderDetail();
        }, { className: 'detail__back' }),
        avatar(item, 'lg'),
        h(
          'div',
          { class: 'detail__id' },
          h('h2', { class: 'detail__title' }, item.title),
          item.url ? h('button', { type: 'button', class: 'link detail__site', onclick: () => window.vk.open({ id: item.id }).then((r) => !r.ok && toast(t('generic_error'), { tone: 'danger' })) }, item.host || item.url, icon('external', { size: 13 })) : null,
        ),
        h(
          'div',
          { class: 'detail__actions' },
          iconButton('star', item.favorite ? t('detail_fav_remove') : t('detail_fav_add'), async () => {
            await window.vk.favorite({ id: item.id, value: !item.favorite });
            await refresh();
          }, { className: item.favorite ? 'is-on' : '', pressed: item.favorite }),
          iconButton('edit', t('edit'), () => edit(item.id)),
          iconButton('trash', t('delete'), () => remove(item)),
        ),
      ),
      lines.length ? h('ul', { class: 'detail__health' }, lines.map(([tone, text]) => h('li', { class: `health health--${tone}` }, icon('alert', { size: 15 }), h('span', {}, text)))) : null,
      h(
        'dl',
        { class: 'sheet' },
        item.username ? sheetRow(t('field_username'), h('span', { class: 'value' }, item.username), h('span', { class: 'sheet__tools' }, iconButton('copy', t('copy'), () => copy('username')))) : null,
        passwordRow(item),
        item.hasTotp ? totpRow(item) : null,
        item.hasNotes ? notesRow(item) : null,
        item.tags.length ? sheetRow(t('field_tags'), h('span', { class: 'chips' }, item.tags.map((tag) => h('span', { class: 'chip' }, tag)))) : null,
      ),
      h('p', { class: 'detail__meta' }, t('detail_updated', { when: timeAgo(item.updatedAt) })),
    ),
  );
}

// ---- assembly -----------------------------------------------------------------------------------

function renderBanner() {
  const box = ui.nodes.banner;
  if (!store.weakMaster) {
    box.replaceChildren();
    box.hidden = true;
    return;
  }
  box.hidden = false;
  box.replaceChildren(icon('alert', { size: 16 }), h('span', {}, t('weakmaster_banner')), button(t('weakmaster_action'), { kind: 'secondary', className: 'btn--compact', onClick: () => openChangePasswordDialog() }));
}

function renderAll() {
  renderSidebar();
  renderListHead();
  renderList();
  renderDetail();
  renderBanner();
}

function onKey(event) {
  const mod = event.ctrlKey || event.metaKey;
  const key = event.key.toLowerCase();
  const modal = document.querySelector('dialog[open]');
  if (mod && key === 'l') {
    event.preventDefault();
    window.vk.lock({});
  } else if (modal) {
    return;
  } else if (mod && key === 'f') {
    event.preventDefault();
    ui.nodes.search?.focus();
    ui.nodes.search?.select();
  } else if (mod && key === 'n') {
    event.preventDefault();
    edit(null);
  } else if (mod && event.shiftKey && key === 'c') {
    event.preventDefault();
    copy('password');
  } else if (mod && event.shiftKey && key === 'u') {
    event.preventDefault();
    copy('username');
  } else if (key === 'escape' && document.activeElement === ui.nodes.search) {
    ui.nodes.search.value = '';
    ui.query = '';
    ui.nodes.search.blur();
    renderListHead();
    renderList();
  } else if ((key === 'arrowdown' || key === 'arrowup') && document.activeElement?.classList.contains('row')) {
    event.preventDefault();
    const rows = [...ui.nodes.items.querySelectorAll('.row')];
    const next = rows[rows.indexOf(document.activeElement) + (key === 'arrowdown' ? 1 : -1)];
    if (next) {
      next.focus();
      select(next.dataset.id);
      ui.nodes.items.querySelector(`.row[data-id="${next.dataset.id}"]`)?.focus();
    }
  }
}

export function showVault(root) {
  teardownVault();
  ui.stop = new AbortController();
  document.addEventListener('keydown', onKey, { signal: ui.stop.signal });
  const side = h('aside', { class: 'side' });
  const banner = h('div', { class: 'banner', role: 'status', hidden: true });
  const listHead = h('header', { class: 'list__head' });
  const tools = h('div', { class: 'list__tools' });
  const items = h('div', { class: 'list__items' });
  const detail = h('section', { class: 'detail', 'aria-live': 'polite' });
  const main = h('div', { class: 'vault__main' }, h('section', { class: 'list' }, listHead, tools, items), detail);
  const rootEl = h('div', { class: 'vault' }, side, h('div', { class: 'vault__body' }, banner, main));
  ui.nodes = { root: rootEl, side, banner, listHead, tools, items, detail };
  root.replaceChildren(rootEl);
  void app;
  refresh();
}
