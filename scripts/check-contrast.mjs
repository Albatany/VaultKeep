// Checks the colour tokens in renderer/app.css against WCAG 2.2 AA for every theme and accent.
// Text needs 4.5:1; icons, borders that identify a control, and chart-like marks need 3:1.
// Run with: node scripts/check-contrast.mjs   (exits 1 when a pair fails)
import fs from 'node:fs';

const css = fs.readFileSync(new URL('../renderer/app.css', import.meta.url), 'utf8');

const tokens = (block) => Object.fromEntries([...block.matchAll(/(--[\w-]+)\s*:\s*(#[0-9a-f]{6})\s*;/gi)].map((m) => [m[1], m[2]]));
const accents = (text) => Object.fromEntries([...text.matchAll(/:root\[data-accent='(\w+)'\]\s*\{([^}]*)\}/g)].map((m) => [m[1], tokens(m[2])]));
function blockAt(text, start) {
  let depth = 0;
  for (let i = text.indexOf('{', start); i < text.length; i++) {
    if (text[i] === '{') depth++;
    else if (text[i] === '}' && --depth === 0) return text.slice(text.indexOf('{', start) + 1, i);
  }
  throw new Error('unbalanced braces');
}

const lightAt = css.indexOf('@media (prefers-color-scheme: light)');
const lightBlock = blockAt(css, lightAt);
const darkCss = css.slice(0, lightAt) + css.slice(lightAt + lightBlock.length + 2);
const dark = { base: tokens(/:root\s*\{([^}]*)\}/.exec(darkCss)[1]), accents: accents(darkCss) };
const light = { base: tokens(/:root\s*\{([^}]*)\}/.exec(lightBlock)[1]), accents: accents(lightBlock) };

const luminance = (hex) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const ratio = (a, b) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};

const hsl = (h, s, l) => {
  s /= 100;
  l /= 100;
  const k = (n) => (n + h / 30) % 12;
  const a = s * Math.min(l, 1 - l);
  const f = (n) => Math.round(255 * (l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)))));
  return `#${[f(0), f(8), f(4)].map((v) => v.toString(16).padStart(2, '0')).join('')}`;
};

// [what it is, foreground token, background tokens, minimum ratio]
const TEXT = 4.5;
const MARK = 3;
const PAIRS = [
  ['body text', '--text', ['--bg', '--surface', '--panel', '--raised'], TEXT],
  ['secondary text', '--muted', ['--bg', '--surface', '--panel', '--raised'], TEXT],
  ['placeholder text', '--faint', ['--raised', '--surface'], TEXT],
  ['error text', '--danger', ['--bg', '--panel', '--raised'], TEXT],
  ['warning text', '--warn', ['--bg', '--panel', '--raised'], TEXT],
  ['success text', '--ok', ['--bg', '--panel', '--raised'], TEXT],
  ['text on accent buttons', '--on-accent', ['--accent'], TEXT],
  ['text on danger buttons', '--on-danger', ['--danger-solid'], TEXT],
  ['accent marks and focus ring', '--accent', ['--bg', '--panel', '--raised'], MARK],
  ['checkbox border, dial notches', '--faint', ['--raised', '--bg'], MARK],
  ['field border', '--field-line', ['--panel', '--surface'], MARK],
  ['unlit dial ticks', '--tick-off', ['--bg'], 1.2], // decorative, so only a faint trace is needed
];

let checks = 0;
const failures = [];
for (const [theme, set] of [['dark', dark], ['light', light]]) {
  for (const accent of ['teal', 'violet', 'amber', 'rose']) {
    const t = { ...dark.base, ...set.base, ...(set.accents[accent] ?? {}) };
    for (const [what, fg, bgs, min] of PAIRS) {
      for (const bg of bgs) {
        if (!t[fg] || !t[bg]) {
          failures.push(`${theme}/${accent}: ${what}: missing token ${!t[fg] ? fg : bg}`);
          continue;
        }
        checks++;
        const r = ratio(t[fg], t[bg]);
        if (r < min) failures.push(`${theme}/${accent}: ${what}: ${fg} ${t[fg]} on ${bg} ${t[bg]} = ${r.toFixed(2)} (needs ${min})`);
      }
    }
  }
  // initials in the list avatars: the colours come from a hue, so try every hue
  const [bgFn, fgFn] = theme === 'dark' ? [[34, 26], [75, 88]] : [[50, 88], [60, 22]];
  for (let hue = 0; hue < 360; hue += 5) {
    checks++;
    const r = ratio(hsl(hue, ...fgFn), hsl(hue, ...bgFn));
    if (r < TEXT) failures.push(`${theme}: avatar initials at hue ${hue} = ${r.toFixed(2)} (needs ${TEXT})`);
  }
}
const unique = [...new Set(failures)];
console.log(`${checks} pairs checked, ${unique.length} below the target.`);
for (const f of unique) console.log('  ' + f);
process.exitCode = unique.length ? 1 : 0;
