# 🔐 VaultKeep

**A simple, local-first password manager for people who just want their passwords in one safe place: no cloud, no accounts, no nonsense.**

VaultKeep is a lightweight desktop app for storing and organizing your website logins behind a single master password. Everything lives encrypted on your own machine.

<img width="1066" height="713" alt="Screenshot 2026-07-24 213711" src="https://github.com/user-attachments/assets/8acfc194-9ba0-488c-88a6-8566e7eb130d" />


---

## ✨ Features

- **One master password**, set it on first launch, unlock the vault with it every time after
- **Add & organize logins**, save a website, username, and password for as many sites as you like
- **Automatic site logos**, VaultKeep fetches each site's logo from its URL when you add an entry, so your vault is easy to scan visually
- **Built-in password generator**, spin up strong, random passwords on the spot
- **Password strength meter**, see at a glance whether a saved password is weak or strong
- **Auto-lock on idle**, after 5 minutes of inactivity, VaultKeep automatically logs you out and returns to the login screen
- **Minimal, modern UI**, clean and distraction-free, built to get in, find a password, and get out

> Entries are added manually "VaultKeep" doesn't import or auto-capture logins from your browser. That's by design: nothing touches your vault except you.

<img width="1066" height="713" alt="Screenshot 2026-07-24 213728" src="https://github.com/user-attachments/assets/381b82d0-8225-48d8-9e98-1c25723d9594" />


---

## 🔒 Security

VaultKeep is built to be **zero-knowledge**: your master password is never stored anywhere, in any form.

- **Key derivation:** [`scrypt`](https://en.wikipedia.org/wiki/Scrypt) — turns your master password into an encryption key. Scrypt is deliberately slow and memory-hard, which makes brute-forcing it expensive even if someone gets hold of your vault file.
- **Encryption:** **AES-256-GCM** — encrypts your stored entries and also verifies the data hasn't been tampered with.
- **Local-only storage:** your vault never leaves your device. There's no server, no sync, no account.

This means there is genuinely no "forgot password" option — see the disclaimer below.

*VaultKeep is a personal project and hasn't been through a formal third-party security audit. It's built with strong, well-known primitives (scrypt + AES-256-GCM), but "no professional audit yet" is worth knowing before you trust it with anything critical.*

---

## 🛠️ Built With

- **JavaScript / Node.js**
- **Electron** *(desktop app shell update this line if your packaging differs)*
- JSON-based local storage for the encrypted vault

---

## 🚀 Getting Started

### [Option A] Run from source

```bash
# Clone the repo
git clone https://github.com/<AceBreaker-Cell>/vaultkeep.git
cd vaultkeep

# Install dependencies
npm install

# Launch the app
npm start
```

### [Option B] Download a build

If you've published a packaged installer/executable, grab it from the [Releases](../../releases) page and run it like any other app.

---

## 📖 Usage

1. **First launch** → you'll be asked to create your master password. This is the only key to your vault, so pick something strong and memorable.
2. **Every launch after that** → enter your master password to unlock and view your saved entries.
3. **Adding a password** → hit **Add**, fill in the website, username, and password (or generate one), and VaultKeep will pull in the site's logo automatically.
4. **Idle timeout** → step away for 5 minutes and VaultKeep locks itself and drops you back to the login screen.

---

## ⚠️ Important: About Your Master Password

**If you lose your master password, your vault cannot be recovered.**

There is no reset link, no backup key, and no way for anyone — including the developer — to unlock it for you. This is intentional: it's the same zero-knowledge design that keeps your passwords safe from everyone *but* you. Losing the master password means losing access to everything stored inside.

**One important correction, since it trips people up:**

Your vault file is stored outside the app's install folder, at:

```
%APPDATA%\vaultkeep
```

*(On Windows, that expands to something like `C:\Users\[Username]\AppData\Roaming\vaultkeep`.)*

It lives there specifically so that updating the app never wipes your saved passwords. A side effect of that is:

- **Uninstalling and reinstalling VaultKeep does *not* reset it.** Your old vault is still sitting in `%APPDATA%\vaultkeep`, so on next launch you'll be asked to unlock it — not create a new one.
- **To truly start over**, you need to manually delete the vault file/folder at the path above, *then* relaunch the app to create a fresh vault.

Only do this if you're certain you no longer need what's inside — once it's deleted, it's gone for good.

---

## 🙋 Author

Built solo by **AceBreaker "Albatany"**.
