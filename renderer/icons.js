// A small set of line icons (24x24 grid, drawn for this app). Each is one path.
import { svg } from './dom.js';

const PATHS = {
  search: 'M11 4.5a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13zM16 16l4.5 4.5',
  plus: 'M12 5v14M5 12h14',
  copy: 'M9 9.5A1.5 1.5 0 0 1 10.5 8h7A1.5 1.5 0 0 1 19 9.5v9a1.5 1.5 0 0 1-1.5 1.5h-7A1.5 1.5 0 0 1 9 18.5zM5 15V6.5A1.5 1.5 0 0 1 6.5 5H14',
  eye: 'M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12zM12 9.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5z',
  'eye-off': 'M4 4l16 16M9.9 6A9.6 9.6 0 0 1 12 5.5C18 5.5 21.5 12 21.5 12a16 16 0 0 1-3 3.8M6.2 8A16 16 0 0 0 2.5 12S6 18.5 12 18.5a9.4 9.4 0 0 0 3-.5M10 10a2.5 2.5 0 0 0 3.5 3.5',
  star: 'M12 3.8l2.5 5.2 5.7.8-4.1 4 1 5.7-5.1-2.7-5.1 2.7 1-5.7-4.1-4 5.7-.8z',
  edit: 'M4 20l1-4L16.5 4.5a2.1 2.1 0 0 1 3 3L8 19zM14.5 6.5l3 3',
  trash: 'M5 7h14M10 7V5h4v2M7 7l1 12.5h8L17 7M10 11v5M14 11v5',
  lock: 'M6 11h12v9H6zM8.5 11V8a3.5 3.5 0 0 1 7 0v3',
  external: 'M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5',
  check: 'M5 12.5l4.5 4.5L19 7.5',
  x: 'M6 6l12 12M18 6L6 18',
  back: 'M15 5l-7 7 7 7',
  alert: 'M12 4l9 16H3zM12 10v4M12 17v.5',
  refresh: 'M20 11a8 8 0 0 0-14-4.5L4 9M4 4v5h5M4 13a8 8 0 0 0 14 4.5L20 15M20 20v-5h-5',
  tag: 'M3.5 12.5v-8a1 1 0 0 1 1-1h8l8 8-9 9zM8 8h.01',
  shield: 'M12 3l7.5 3v5.5c0 4.5-3.2 8-7.5 9.5-4.3-1.5-7.5-5-7.5-9.5V6z',
  download: 'M12 4v11M7.5 10.5L12 15l4.5-4.5M5 20h14',
  upload: 'M12 15V4M7.5 8.5L12 4l4.5 4.5M5 20h14',
  folder: 'M3.5 7a1 1 0 0 1 1-1H10l2 2.5h7.5a1 1 0 0 1 1 1V18a1 1 0 0 1-1 1h-15a1 1 0 0 1-1-1z',
  sliders: 'M5 7h8M17 7h2M5 17h2M11 17h8M15 4.5v5M9 14.5v5',
  dice: 'M6 4.5h12A1.5 1.5 0 0 1 19.5 6v12a1.5 1.5 0 0 1-1.5 1.5H6A1.5 1.5 0 0 1 4.5 18V6A1.5 1.5 0 0 1 6 4.5zM9 9h.01M15 9h.01M12 12h.01M9 15h.01M15 15h.01',
  clock: 'M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16zM12 8v4.5l3 1.5',
  user: 'M12 4a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM4.5 20a7.5 7.5 0 0 1 15 0',
  globe: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM3 12h18M12 3c2.5 2.5 3.5 5.5 3.5 9s-1 6.5-3.5 9c-2.5-2.5-3.5-5.5-3.5-9s1-6.5 3.5-9z',
  note: 'M6 4h12v16H6zM9 9h6M9 13h6M9 17h3',
  inbox: 'M4 13l2.5-7.5h11L20 13M4 13v5.5A1.5 1.5 0 0 0 5.5 20h13a1.5 1.5 0 0 0 1.5-1.5V13M4 13h4.5l1 2.5h5l1-2.5H20',
};

export function icon(name, { size = 18, filled = false } = {}) {
  return svg(
    'svg',
    { class: filled ? 'ic ic--filled' : 'ic', width: size, height: size, viewBox: '0 0 24 24', 'aria-hidden': 'true', focusable: 'false' },
    svg('path', { d: PATHS[name] ?? PATHS.alert }),
  );
}

export const iconNames = Object.keys(PATHS);

// The app mark: a miniature of the dial, with the top tick in the accent color.
export function logo(size = 24) {
  const ticks = Array.from({ length: 12 }, (_, i) => svg('line', { class: i === 0 ? 'logo__tick logo__tick--top' : 'logo__tick', x1: 0, y1: -6.6, x2: 0, y2: -10.6, transform: `rotate(${i * 30})` }));
  return svg('svg', { class: 'logo', width: size, height: size, viewBox: '-12 -12 24 24', 'aria-hidden': 'true', focusable: 'false' }, ...ticks, svg('circle', { class: 'logo__dot', r: 2.4 }));
}
