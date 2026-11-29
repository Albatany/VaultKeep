// CSV import from other password managers and browsers (Chrome, Firefox, Bitwarden, LastPass, 1Password, KeePass).
// Import only: exporting plaintext passwords is the single most common way vaults get leaked, so there is no CSV export.

export function parseCsv(text) {
  if (text.charCodeAt(0) === 0xfeff) text = text.slice(1); // byte-order mark from Excel
  const rows = [];
  let row = [];
  let field = '';
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c !== '"') field += c;
      else if (text[i + 1] === '"') {
        field += '"';
        i++;
      } else quoted = false;
    } else if (c === '"' && field === '') quoted = true; // a quote only opens a field at its start
    else if (c === ',') {
      row.push(field);
      field = '';
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(field);
      field = '';
      rows.push(row);
      row = [];
    } else field += c;
  }
  if (field !== '' || row.length) {
    row.push(field);
    rows.push(row);
  }
  return rows.filter((r) => r.some((f) => f.trim() !== ''));
}

const HEADERS = {
  title: ['name', 'title', 'login_name', 'account', 'site name'],
  url: ['url', 'login_uri', 'website', 'web site', 'site', 'uri', 'login url'],
  username: ['username', 'login_username', 'login name', 'user', 'login', 'user name', 'email'],
  password: ['password', 'login_password', 'pass'],
  notes: ['notes', 'note', 'extra', 'comments', 'comment'],
  totp: ['totp', 'login_totp', 'otp', 'otpauth'],
  tags: ['folder', 'grouping', 'tags', 'group', 'category'],
  favorite: ['favorite', 'fav'],
};

// Returns { items } ready for sanitizeEntry, or { items: [], error }.
export function mapRows(rows) {
  if (rows.length < 2) return { items: [], error: 'empty' };
  const head = rows[0].map((h) => h.trim().toLowerCase());
  const col = {};
  for (const [field, names] of Object.entries(HEADERS)) {
    const i = head.findIndex((h) => names.includes(h));
    if (i >= 0) col[field] = i;
  }
  if (col.password === undefined) return { items: [], error: 'no_password_column' };
  const typeCol = head.indexOf('type'); // Bitwarden also exports notes, cards and identities
  const items = [];
  for (const r of rows.slice(1)) {
    if (typeCol >= 0 && r[typeCol]?.trim() && r[typeCol].trim().toLowerCase() !== 'login') continue;
    const get = (f) => (col[f] === undefined ? '' : (r[col[f]] ?? ''));
    const tag = get('tags').trim().slice(0, 24);
    items.push({
      title: get('title'),
      url: get('url'),
      username: get('username'),
      password: get('password'),
      notes: get('notes'),
      totp: get('totp'),
      tags: tag ? [tag] : [],
      favorite: ['1', 'true', 'yes'].includes(get('favorite').trim().toLowerCase()),
    });
  }
  return { items };
}
