(() => {
  // ---------- state ----------
  let entries = [];
  let editingId = null; // null = adding a new entry
  let vaultExistsAlready = false;

  // ---------- element refs ----------
  const lockScreen = document.getElementById('lock-screen');
  const appScreen = document.getElementById('app-screen');
  const lockIcon = document.getElementById('lock-icon');
  const lockTitle = document.getElementById('lock-title');
  const lockSub = document.getElementById('lock-sub');
  const lockForm = document.getElementById('lock-form');
  const masterInput = document.getElementById('master-password');
  const masterConfirm = document.getElementById('master-password-confirm');
  const lockSubmit = document.getElementById('lock-submit');
  const lockError = document.getElementById('lock-error');
  const lockHint = document.getElementById('lock-hint');

  const searchInput = document.getElementById('search-input');
  const addBtn = document.getElementById('add-btn');
  const lockBtn = document.getElementById('lock-btn');
  const entriesGrid = document.getElementById('entries-grid');
  const emptyState = document.getElementById('empty-state');
  const cardTemplate = document.getElementById('entry-card-template');

  const overlay = document.getElementById('overlay');
  const drawer = document.getElementById('drawer');
  const drawerTitle = document.getElementById('drawer-title');
  const drawerClose = document.getElementById('drawer-close');
  const entryForm = document.getElementById('entry-form');
  const fSite = document.getElementById('f-site');
  const fUsername = document.getElementById('f-username');
  const fPassword = document.getElementById('f-password');
  const fNotes = document.getElementById('f-notes');
  const togglePw = document.getElementById('toggle-pw');
  const cancelBtn = document.getElementById('cancel-btn');
  const deleteBtn = document.getElementById('delete-btn');

  const genLength = document.getElementById('gen-length');
  const genLengthLabel = document.getElementById('gen-length-label');
  const genUpper = document.getElementById('gen-upper');
  const genNumbers = document.getElementById('gen-numbers');
  const genSymbols = document.getElementById('gen-symbols');
  const genBtn = document.getElementById('gen-btn');

  const toast = document.getElementById('toast');

  // ---------- helpers ----------
  function showToast(msg) {
    toast.textContent = msg;
    toast.classList.remove('hidden');
    clearTimeout(showToast._t);
    showToast._t = setTimeout(() => toast.classList.add('hidden'), 2200);
  }

  function hostnameFrom(site) {
    let s = site.trim();
    if (!s) return '';
    if (!/^https?:\/\//i.test(s)) s = 'https://' + s;
    try { return new URL(s).hostname.replace(/^www\./, ''); }
    catch { return site.trim(); }
  }

  function initialsAvatar(text) {
    const letter = (text || '?').trim().charAt(0).toUpperCase() || '?';
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="20" height="20">
      <rect width="20" height="20" rx="4" fill="#2e3440"/>
      <text x="50%" y="55%" text-anchor="middle" dy=".1em" font-family="Space Grotesk, sans-serif"
        font-size="11" fill="#4fd1c5">${letter}</text>
    </svg>`;
    return 'data:image/svg+xml;base64,' + btoa(svg);
  }

  function generatePassword(len, upper, numbers, symbols) {
    const lower = 'abcdefghijklmnopqrstuvwxyz';
    const upperChars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
    const numberChars = '0123456789';
    const symbolChars = '!@#$%^&*()-_=+[]{}';
    let pool = lower;
    if (upper) pool += upperChars;
    if (numbers) pool += numberChars;
    if (symbols) pool += symbolChars;

    const bytes = new Uint32Array(len);
    crypto.getRandomValues(bytes);
    let pass = Array.from(bytes, (b) => pool[b % pool.length]).join('');

    // guarantee at least one of each selected category
    const cats = [lower, upper && upperChars, numbers && numberChars, symbols && symbolChars].filter(Boolean);
    const chars = pass.split('');
    cats.forEach((cat, i) => {
      if (i < chars.length) {
        const r = new Uint32Array(1); crypto.getRandomValues(r);
        chars[i] = cat[r[0] % cat.length];
      }
    });
    return chars.join('');
  }

  // ---------- lock / setup screen ----------
  async function initLockScreen() {
    vaultExistsAlready = await window.vaultAPI.exists();
    if (vaultExistsAlready) {
      lockTitle.textContent = 'Unlock VaultKeep';
      lockSub.textContent = 'Enter your master password to continue.';
      lockSubmit.textContent = 'Unlock';
      masterConfirm.classList.add('hidden');
      lockHint.textContent = 'Forgot it? There is no reset, that is what real encryption means.';
    } else {
      lockTitle.textContent = 'Create your vault';
      lockSub.textContent = 'Choose a master password. This is the only key to everything you store.';
      lockSubmit.textContent = 'Create vault';
      masterConfirm.classList.remove('hidden');
      lockHint.textContent = 'Use something long and memorable — a short phrase beats a short password. Write it down somewhere safe outside this app.';
    }
    masterInput.value = '';
    masterConfirm.value = '';
    lockError.textContent = '';
    masterInput.focus();
  }

  lockForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    lockError.textContent = '';
    const pw = masterInput.value;

    if (!vaultExistsAlready) {
      if (pw.length < 8) { lockError.textContent = 'Use at least 8 characters.'; return; }
      if (pw !== masterConfirm.value) { lockError.textContent = 'Passwords do not match.'; return; }
      const res = await window.vaultAPI.setup(pw);
      if (!res.ok) { lockError.textContent = res.error; return; }
      entries = res.entries;
      enterApp();
    } else {
      const res = await window.vaultAPI.unlock(pw);
      if (!res.ok) { lockError.textContent = res.error; masterInput.value = ''; masterInput.focus(); return; }
      entries = res.entries;
      enterApp();
    }
  });

  function enterApp() {
    lockIcon.classList.add('unlocked');
    setTimeout(() => {
      lockScreen.classList.add('hidden');
      appScreen.classList.remove('hidden');
      lockIcon.classList.remove('unlocked');
      renderEntries();
    }, 260);
  }

  async function returnToLock() {
    appScreen.classList.add('hidden');
    lockScreen.classList.remove('hidden');
    closeDrawer();
    await initLockScreen();
  }

  lockBtn.addEventListener('click', async () => {
    await window.vaultAPI.lock();
    returnToLock();
  });

  window.vaultAPI.onLocked(() => {
    showToast('Vault locked due to inactivity');
    returnToLock();
  });

  // ---------- rendering entries ----------
  function renderEntries() {
    const query = searchInput.value.trim().toLowerCase();
    const filtered = entries.filter((e) =>
      !query || e.site.toLowerCase().includes(query) || e.username.toLowerCase().includes(query)
    );

    entriesGrid.innerHTML = '';
    emptyState.classList.toggle('hidden', entries.length !== 0);

    filtered
      .slice()
      .sort((a, b) => a.site.localeCompare(b.site))
      .forEach((entry) => {
        const node = cardTemplate.content.cloneNode(true);
        const card = node.querySelector('.entry-card');
        const img = node.querySelector('.entry-favicon');
        const host = hostnameFrom(entry.site);

        img.src = host ? `https://www.google.com/s2/favicons?sz=64&domain=${encodeURIComponent(host)}` : initialsAvatar(entry.site);
        img.onerror = () => { img.onerror = null; img.src = initialsAvatar(entry.site); };

        node.querySelector('.entry-site').textContent = entry.site;
        node.querySelector('.entry-username').textContent = entry.username || '(no username)';

        node.querySelector('.copy-user').addEventListener('click', async () => {
          if (!entry.username) { showToast('No username to copy'); return; }
          await window.vaultAPI.copyTemp(entry.username, 20);
          showToast('Username copied, clears in 20s');
        });
        node.querySelector('.copy-pass').addEventListener('click', async () => {
          await window.vaultAPI.copyTemp(entry.password, 20);
          showToast('Password copied, clears in 20s');
        });
        node.querySelector('.edit-entry').addEventListener('click', () => openDrawer(entry));

        entriesGrid.appendChild(node);
      });
  }

  searchInput.addEventListener('input', renderEntries);

  // ---------- drawer ----------
  function openDrawer(entry) {
    editingId = entry ? entry.id : null;
    drawerTitle.textContent = entry ? 'Edit password' : 'Add password';
    deleteBtn.classList.toggle('hidden', !entry);
    fSite.value = entry ? entry.site : '';
    fUsername.value = entry ? entry.username : '';
    fPassword.value = entry ? entry.password : '';
    fPassword.type = 'password';
    fNotes.value = entry ? entry.notes : '';
    overlay.classList.remove('hidden');
    drawer.classList.add('open');
    setTimeout(() => fSite.focus(), 200);
  }

  function closeDrawer() {
    drawer.classList.remove('open');
    overlay.classList.add('hidden');
    editingId = null;
  }

  addBtn.addEventListener('click', () => openDrawer(null));
  drawerClose.addEventListener('click', closeDrawer);
  cancelBtn.addEventListener('click', closeDrawer);
  overlay.addEventListener('click', closeDrawer);

  togglePw.addEventListener('click', () => {
    fPassword.type = fPassword.type === 'password' ? 'text' : 'password';
  });

  genLength.addEventListener('input', () => {
    genLengthLabel.textContent = `${genLength.value} chars`;
  });
  genBtn.addEventListener('click', () => {
    fPassword.type = 'text';
    fPassword.value = generatePassword(
      Number(genLength.value),
      genUpper.checked,
      genNumbers.checked,
      genSymbols.checked
    );
  });

  entryForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const payload = {
      site: fSite.value.trim(),
      username: fUsername.value.trim(),
      password: fPassword.value,
      notes: fNotes.value.trim(),
    };
    if (!payload.site || !payload.password) return;

    const res = editingId
      ? await window.vaultAPI.update(editingId, payload)
      : await window.vaultAPI.add(payload);

    if (!res.ok) { showToast(res.error || 'Something went wrong'); return; }
    entries = res.entries;
    closeDrawer();
    renderEntries();
    showToast(editingId ? 'Saved' : 'Password added');
  });

  deleteBtn.addEventListener('click', async () => {
    if (!editingId) return;
    const ok = confirm('Are you sure you want to delete this password? This cannot be undone.');
    if (!ok) return;
    const res = await window.vaultAPI.remove(editingId);
    if (!res.ok) { showToast(res.error || 'Something went wrong'); return; }
    entries = res.entries;
    closeDrawer();
    renderEntries();
    showToast('Deleted');
  });

  initLockScreen();
})();