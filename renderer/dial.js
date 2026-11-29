// The vault dial: a ring of tick marks, like the dial of a combination lock. It is used as
//  - the password strength gauge when creating a vault (1 tick = 1 bit, a notch marks the required minimum),
//  - the "working" indicator while the vault key is derived (a short comet of lit ticks circles the ring),
//  - the wrong-password delay (the ring drains while you wait),
//  - the countdown for one-time codes (1 tick = 1 second).
import { h, svg } from './dom.js';

const VIEW = 108; // the drawing is -108..108 in both directions
const RING = 100; // outer radius of the ticks

export function createDial({ ticks = 90, labels = [], gate = null, compact = false } = {}) {
  const step = 360 / ticks;
  const minorLength = compact ? 15 : 9;
  const majorLength = compact ? 15 : 17;

  const base = svg('g', { class: 'dial__ticks' });
  const lines = [];
  for (let i = 0; i < ticks; i++) {
    const major = !compact && i % 10 === 0;
    const length = major ? majorLength : minorLength;
    const line = svg('line', {
      class: major ? 'tick tick--major' : 'tick',
      x1: 0,
      y1: -(RING - length),
      x2: 0,
      y2: -RING,
      transform: `rotate(${(i * step).toFixed(3)})`,
    });
    line.style.setProperty('--i', String(i)); // used to stagger the "open" animation
    lines.push(line);
    base.append(line);
  }

  const sweep = svg('g', { class: 'dial__sweep' });
  const trail = compact ? 0 : 16;
  for (let k = 0; k < trail; k++) {
    sweep.append(
      svg('line', {
        class: 'tick tick--sweep',
        x1: 0,
        y1: -(RING - majorLength),
        x2: 0,
        y2: -RING,
        opacity: (1 - k / trail).toFixed(2),
        transform: `rotate(${(-k * step).toFixed(3)})`,
      }),
    );
  }

  const marks = svg('g', { class: 'dial__marks' });
  if (!compact) {
    for (const { at, text } of labels) {
      const angle = ((at * step - 90) * Math.PI) / 180;
      marks.append(svg('text', { class: 'dial__num', x: (Math.cos(angle) * 76).toFixed(2), y: (Math.sin(angle) * 76).toFixed(2), 'text-anchor': 'middle', 'dominant-baseline': 'central' }, text));
    }
    if (gate !== null) marks.append(svg('path', { class: 'dial__gate', d: 'M-3.8 -107.5L3.8 -107.5L0 -101z', transform: `rotate(${(gate * step).toFixed(3)})` }));
    marks.append(svg('path', { class: 'dial__pointer', d: 'M-3.8 -107.5L3.8 -107.5L0 -101z' }));
  }

  const center = h('div', { class: 'dial__center' });
  const root = h('div', { class: compact ? 'dial dial--compact' : 'dial' }, svg('svg', { viewBox: `${-VIEW} ${-VIEW} ${VIEW * 2} ${VIEW * 2}`, 'aria-hidden': 'true', focusable: 'false' }, base, sweep, marks), center);

  const lit = new Array(ticks).fill('');
  return {
    el: root,
    center,
    // setLit(36) lights the first 36 ticks. tone is a name ('accent' | 'warn' | 'danger') or a function of the tick index.
    setLit(count, tone = 'accent') {
      const toneOf = typeof tone === 'function' ? tone : () => tone;
      for (let i = 0; i < ticks; i++) {
        const want = i < count ? toneOf(i) : '';
        if (lit[i] === want) continue;
        if (lit[i]) lines[i].classList.remove(`on--${lit[i]}`);
        if (want) lines[i].classList.add(`on--${want}`);
        lit[i] = want;
      }
    },
    // 'idle' | 'busy' (comet circles) | 'open' (the ring lights up) | 'error' (one shake)
    setState(name) {
      root.classList.toggle('dial--busy', name === 'busy');
      root.classList.toggle('dial--open', name === 'open');
      if (name === 'error') {
        root.classList.remove('dial--error');
        void root.getBoundingClientRect(); // restart the animation if it is already running
        root.classList.add('dial--error');
        root.addEventListener('animationend', () => root.classList.remove('dial--error'), { once: true });
      }
    },
  };
}
