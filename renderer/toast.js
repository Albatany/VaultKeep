// Short messages at the bottom of the window. A toast may carry one action (Undo).
// The host is a popover, which lives in the browser's top layer, so toasts stay visible above open dialogs.
import { h } from './dom.js';

export function toast(message, { action = null, ms = action ? 8000 : 4000, tone = 'neutral' } = {}) {
  const host = document.getElementById('toasts');
  const item = h('div', { class: `toast toast--${tone}` }, h('span', { class: 'toast__text' }, message));
  let timer;
  const dismiss = () => {
    clearTimeout(timer);
    item.classList.add('toast--leaving');
    setTimeout(() => {
      item.remove();
      if (!host.children.length && host.matches(':popover-open')) host.hidePopover();
    }, 160);
  };
  if (action) {
    item.append(
      h('button', {
        type: 'button',
        class: 'toast__action',
        onclick: () => {
          dismiss();
          action.run();
        },
      }, action.label),
    );
  }
  for (const old of host.querySelectorAll('.toast')) if (old.firstChild?.textContent === message) old.remove(); // repeats replace, never stack
  host.append(item);
  while (host.children.length > 3) host.firstElementChild.remove();
  if (host.matches(':popover-open')) host.hidePopover(); // hide and show again to move to the front of the top layer
  host.showPopover();
  timer = setTimeout(dismiss, ms);
  return dismiss;
}
