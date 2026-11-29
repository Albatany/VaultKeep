// Entry validation, the metadata the UI may see, and password health.
import crypto from 'node:crypto';
import { estimate } from '../renderer/shared/strength.js';
import { normalizeTotp } from './totp.js';

export const WEAK_BITS = 40;

export function hostOf(url) {
  try {
    const u = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(url) ? url : 'https://' + url);
    return u.hostname.replace(/^www\./, '').toLowerCase();
  } catch {
    return '';
  }
}

const MAX = { title: 120, url: 2048, username: 256, password: 1024, notes: 10_000, totp: 1024 };

// Returns { ok: true, entry } or { ok: false, field }. Too-long input is rejected, never silently cut:
// a truncated password would be saved and then fail at the website.
export function sanitizeEntry(input, existing = null, now = Date.now()) {
  const f = {};
  for (const [key, max] of Object.entries(MAX)) {
    const v = input?.[key] ?? '';
    if (typeof v !== 'string' || v.length > max) return { ok: false, field: key };
    f[key] = v;
  }
  f.title = f.title.trim();
  f.url = f.url.trim();
  f.username = f.username.trim();
  if (!f.password) return { ok: false, field: 'password' };
  if (!f.title) f.title = hostOf(f.url);
  if (!f.title) return { ok: false, field: 'title' };
  if (f.totp.trim()) {
    try {
      f.totp = normalizeTotp(f.totp);
    } catch {
      return { ok: false, field: 'totp' };
    }
  } else f.totp = '';
  const rawTags = Array.isArray(input?.tags) ? input.tags : [];
  f.tags = [...new Set(rawTags.map((t) => String(t).trim().toLowerCase()).filter(Boolean))];
  if (f.tags.length > 8 || f.tags.some((t) => t.length > 24)) return { ok: false, field: 'tags' };
  f.favorite = input?.favorite === true;
  return { ok: true, entry: { id: existing?.id ?? crypto.randomUUID(), ...f, createdAt: existing?.createdAt ?? now, updatedAt: now } };
}

// Passwords, TOTP secrets and notes never leave the main process in a list; they are fetched one at a time.
export function toMeta(e, icons, health) {
  const host = hostOf(e.url);
  // own properties only: a site named "constructor" must not pick up Object.prototype.constructor
  const icon = Object.hasOwn(icons, host) && typeof icons[host] === 'string' ? icons[host] : '';
  return {
    id: e.id,
    title: e.title,
    url: e.url,
    host,
    username: e.username,
    tags: e.tags,
    favorite: e.favorite,
    hasTotp: Boolean(e.totp),
    hasNotes: Boolean(e.notes),
    updatedAt: e.updatedAt,
    icon: icon || null, // '' in the vault means "looked, found nothing"
    weak: health[e.id]?.weak ?? false,
    reused: health[e.id]?.reused ?? false,
    breached: health[e.id]?.breached ?? null, // null = not checked, 0 = not found in known breaches, n = seen n times
  };
}

// A password is judged by its first 64 characters. An import can bring 5,000 entries of 1,000 characters each, and this runs in
// the main process at every unlock and save: rating all of it took about seven minutes. 64 characters is far past the 40 bits
// that "weak" is measured against, so a long password is only ever marked weak if its beginning is.
const HEALTH_CHARS = 64;

// Rating is the slow part, and every save runs this over the whole vault. Entries are replaced, never edited in place, so
// an entry object that was rated before is rated the same now. A WeakMap keeps no entry, and no password, alive.
const rated = new WeakMap();

export function analyzeHealth(entries) {
  const byPassword = new Map();
  for (const e of entries) byPassword.set(e.password, (byPassword.get(e.password) ?? 0) + 1);
  const out = Object.create(null); // keyed by id: no inherited properties
  for (const e of entries) {
    let weak = rated.get(e);
    if (weak === undefined) rated.set(e, (weak = estimate(e.password.slice(0, HEALTH_CHARS)).bits < WEAK_BITS));
    out[e.id] = { weak, reused: byPassword.get(e.password) > 1 };
  }
  return out;
}
