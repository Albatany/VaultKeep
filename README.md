<div align="center">

<img src="assets/icon.png" alt="VaultKeep logo" width="96" height="96">

# VaultKeep

A local, encrypted, offline password manager for Windows, macOS and Linux.

Your passwords sit in one encrypted file on your own computer. There is no account, no server, no sync and no tracking.

[![License: MIT](https://img.shields.io/badge/license-MIT-14b8a6)](LICENSE)
[![Electron 45](https://img.shields.io/badge/Electron-45-47848f)](https://www.electronjs.org/)
![Platforms](https://img.shields.io/badge/platforms-Windows%20%7C%20macOS%20%7C%20Linux-3b4a54)

English | [Bahasa Indonesia](README.id.md)

<br>

<img src="docs/screenshots/en/vault.png" alt="VaultKeep in the dark theme: a list of five entries on the left and the details of one entry on the right, with its username, hidden password, a one-time code with a countdown, and tags" width="49%">
<img src="docs/screenshots/en/vault-light.png" alt="The same window in the light theme with a violet accent" width="49%">

<sub>The data in these pictures is made up. VaultKeep fetches each site's own logo when you are online; these pictures were taken offline, so they show letter tiles.</sub>

</div>

<br>

> [!WARNING]
> **Nobody can recover a forgotten master password, including the developer.** VaultKeep has no account, no server and no reset by email. Your vault is one encrypted file on your computer, and the master password is the only key to it.
>
> Reinstalling the app does not help. The vault file stays on your disk when you uninstall, and the new copy of the app asks for the same master password. The lock screen has one way out, **Forgot your master password?**, and it erases the vault so you can start a new one. Everything stored in it is lost.
>
> Write your master password on paper and keep the paper somewhere safe. Save an encrypted backup now and then (Settings > Your data > Encrypted backup).

## What it does

| Area | What you get |
| --- | --- |
| Passwords | Name, website, username, password, notes, up to 8 tags and a favorite star for each entry. Search covers names, sites, usernames and tags. |
| One-time codes | Paste the secret key or the `otpauth://` link from a site's two-factor setup. VaultKeep shows the current code with a countdown (TOTP, RFC 6238). |
| Generator | Random characters (up to 128, with or without look-alikes such as 0 and O) or a passphrase of 3 to 12 words from the EFF long list. |
| Health | Flags weak and reused passwords on your computer. A button checks them against known breaches without sending the password (see Questions). |
| Site logos | Each site's own icon, fetched from the site itself and stored inside the encrypted vault. Turn it off in Settings. |
| Moving data | Import CSV files from Chrome, Firefox, Edge, Bitwarden, LastPass, 1Password and KeePass. Save an encrypted backup. Vaults made with VaultKeep v1 upgrade in place. |
| Locking | Locks after 1 to 30 minutes of inactivity (there is no "never"), when you minimize the window, and when the computer sleeps. |
| Look | Dark, light or system theme, four accent colors, English and Indonesian. |

## A look inside

Click a picture for the full-size version.

<table>
  <tr>
    <td width="50%" valign="top">
      <a href="docs/screenshots/en/setup.png"><img src="docs/screenshots/en/setup.png" alt="First launch: a ring that fills as the master password is typed, with two password fields, a checkbox and a Create vault button"></a>
      <br><sub><b>First launch.</b> The ring fills as you type. The button works once the password passes the notch and you confirm that a lost password cannot be recovered.</sub>
    </td>
    <td width="50%" valign="top">
      <a href="docs/screenshots/en/unlock.png"><img src="docs/screenshots/en/unlock.png" alt="The lock screen: an empty ring with a padlock, a master password field, an Unlock button and a Forgot your master password link"></a>
      <br><sub><b>The lock screen.</b> The master password is the only way in. Wrong guesses are slowed down from the third one.</sub>
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <a href="docs/screenshots/en/generator.png"><img src="docs/screenshots/en/generator.png" alt="The New password dialog with the generator open: random characters, a length slider, character types and a suggested password with its strength in bits"></a>
      <br><sub><b>A new entry.</b> The generator makes random characters or a passphrase and shows how strong the result is, in bits.</sub>
    </td>
    <td width="50%" valign="top">
      <a href="docs/screenshots/en/attention.png"><img src="docs/screenshots/en/attention.png" alt="The Needs attention list with two entries, each warned that its password is reused and easy to guess, and a button to check against known breaches"></a>
      <br><sub><b>Needs attention.</b> Weak and reused passwords are found on your computer. The breach check sends only a short hash prefix, and only when you press the button.</sub>
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <a href="docs/screenshots/en/settings.png"><img src="docs/screenshots/en/settings.png" alt="Settings: theme, accent color, language, auto-lock time, clipboard timer and the master password"></a>
      <br><sub><b>Settings.</b> Theme, accent color, language, auto-lock time and clipboard timer.</sub>
    </td>
    <td width="50%" valign="top">
      <a href="docs/screenshots/en/forgot.png"><img src="docs/screenshots/en/forgot.png" alt="The Reset the vault dialog: a forgotten master password cannot be recovered, and the vault is erased once the word ERASE is typed"></a>
      <br><sub><b>Forgot the master password?</b> The only way out erases the vault, and it asks you to type ERASE first.</sub>
    </td>
  </tr>
</table>

## Getting started

1. Install VaultKeep or run it from source (below).
2. On first launch the app asks you to create a master password. Everyone who installs VaultKeep makes their own: the program ships with no vault and no default password.
3. The ring on the screen fills as you type. It has to pass the notch (about 56 bits, and at least 12 characters) before the button unlocks. **Suggest a passphrase** picks six random words, about 77 bits, which is a good choice if you can write it down.
4. Add your first entry, or import a CSV file from your browser.

## Download

Prebuilt installers are attached to each release on the [Releases](../../releases) page.

| System | File | Notes |
| --- | --- | --- |
| Windows (x64) | `VaultKeep-<version>-win-x64-setup.exe`, or `-portable.exe` | Not code-signed. SmartScreen warns on the first run: More info, then Run anyway. |
| macOS | `.dmg` or `.zip`, x64 for Intel and arm64 for Apple Silicon | Not signed or notarized. macOS asks you to confirm the first launch. |
| Linux (x64) | `.AppImage` or `.deb` | The AppImage needs `libfuse2` on Debian and Kali. The `.deb` installs with `sudo apt install ./file.deb`. |

Check a download before you open it: `sha256sum -c SHA256SUMS.txt` (macOS: `shasum -a 256 -c SHA256SUMS.txt`). For releases built by this repository's workflow, `gh attestation verify <file> --repo albatany/vaultkeep` proves where the file came from. [docs/BUILD.md](docs/BUILD.md) has the step-by-step version for each system, and it also shows how to build the installers yourself.

## Run it from source

You need [Node.js](https://nodejs.org/) 22 or newer and Git.

```bash
git clone https://github.com/albatany/vaultkeep.git
cd vaultkeep
npm install
npm start
```

To build the installers, run the command for the system you are on. Each one writes its files to `dist/`.

```bash
npm run dist:win     # Windows: setup and portable .exe
npm run dist:mac     # macOS: .dmg and .zip for Intel and Apple Silicon
npm run dist:linux   # Linux: .AppImage and .deb
```

## How your vault is protected

- The vault is encrypted with AES-256-GCM. The key comes from your master password through scrypt, which needs 128 MiB of memory for every guess. Guessing offline is slow, and it is hard to speed up with graphics cards.
- Any change to the file, including its header, makes it fail to open. A wrong password and a damaged file look the same on purpose.
- The key and the decrypted data exist only in the program's main process, and only while the vault is unlocked. The window receives names and usernames for the list. A password reaches the window only when you press Show.
- Copying happens in the main process too. The clipboard is cleared after 10 to 60 seconds (20 by default) and when you lock or quit, unless you copied something else in the meantime.
- The window cannot reach the internet, open other pages or run code from anywhere except the app itself. A strict content security policy, Chromium's sandbox and a checked messaging layer enforce that.
- Failed unlock attempts are slowed down from the third one on, by the main process.
- You can open a vault file without VaultKeep: [docs/verify-vault.py](docs/verify-vault.py) decrypts it with standard Python tools, so your data is never tied to this program.

None of this makes a vault unbreakable. Malware that runs on your computer as you, someone sitting at your unlocked computer, and a weak master password all get around it. [SECURITY.md](SECURITY.md) lists what is defended, what is not, and the known limits.

## Built with

| Part | What is used |
| --- | --- |
| Language | JavaScript (ES modules). Python 3 appears only in the optional `docs/verify-vault.py`. |
| App shell | [Electron](https://www.electronjs.org/) 45, which bundles Chromium 156 and Node.js 24 |
| Interface | Plain HTML, CSS and JavaScript. No framework, no bundler and no runtime dependencies. |
| Cryptography | Node's built-in `node:crypto`: scrypt, AES-256-GCM and HMAC. |
| Fonts | Bricolage Grotesque, Instrument Sans and JetBrains Mono, bundled (SIL Open Font License). |
| Packaging | [electron-builder](https://www.electron.build/): NSIS and portable (Windows), DMG and ZIP (macOS), AppImage and deb (Linux). |
| Tests | `node:test` for units, [Playwright](https://playwright.dev/) to drive the real app. |
| Automation | GitHub Actions on Linux, Windows and macOS. |

## Your data on disk

| System | Folder |
| --- | --- |
| Windows | `%APPDATA%\VaultKeep` |
| macOS | `~/Library/Application Support/VaultKeep` |
| Linux | `~/.config/VaultKeep` |

Settings > Your data > Vault folder opens it. These are the files that matter:

| File | What it holds |
| --- | --- |
| `vault.vk` | The encrypted vault. This is the file to back up. |
| `vault.vk.bak` | The version before the last save, also encrypted. It is deleted when you change the master password. |
| `state.json` | The count of failed unlock attempts. |
| `prefs.json` | Theme, language and other settings. It holds nothing secret. |

The folder also contains Chromium's own support files. Uninstalling the program leaves the folder alone, on purpose, so that a reinstall never deletes a vault.

## Keyboard shortcuts

On macOS use ⌘ where the table says Ctrl.

| Keys | Action |
| --- | --- |
| Ctrl F | Search |
| Ctrl N | New password |
| Ctrl L | Lock |
| Ctrl Shift C | Copy the password of the selected entry |
| Ctrl Shift U | Copy its username |
| Esc | Close a dialog or clear the search |

## Questions

<details>
<summary>Is it unbreakable?</summary>

No, and be careful with any tool that says so. The cryptography is standard and used in the usual way, but the weakest part is the master password you choose. Someone who copies your vault file can try passwords on their own hardware for as long as they like. scrypt makes each try expensive, and a long random passphrase makes the number of tries impossible. Malware that runs on your computer while the vault is open can see what you see. [SECURITY.md](SECURITY.md) has the details.

</details>

<details>
<summary>I forgot my master password. Can it be reset?</summary>

The vault cannot be opened without it, and nobody can open it for you. The only option is the **Forgot your master password?** link on the lock screen. It asks you to type ERASE, deletes the vault and lets you create a new one. Every password stored in the old vault is gone. Backups you saved earlier still need the master password they were made with.

</details>

<details>
<summary>Does it connect to the internet?</summary>

Only for two things, and you control both. The first is site logos: the app asks each website for its own icon, and you can switch that off in Settings > Privacy. The second is the breach check, which runs only when you press the button. It sends the first five characters of each password's SHA-1 hash to [Have I Been Pwned](https://haveibeenpwned.com/Passwords), and the service answers with every hash that starts the same way, so it never learns the password or the full hash. There is no account, no telemetry and no update check. The window itself cannot make network requests.

</details>

<details>
<summary>Why does Windows or macOS warn me when I open it?</summary>

The installers are not code-signed. Signing needs a paid certificate issued to a named publisher, and this project does not have one. Windows SmartScreen shows "Windows protected your PC" (choose More info, then Run anyway). macOS Gatekeeper asks you to approve the app in System Settings > Privacy & Security. Compare the download with `SHA256SUMS.txt` first. [docs/BUILD.md](docs/BUILD.md) walks through both.

</details>

<details>
<summary>How do I move my vault to another computer?</summary>

Save an encrypted backup (Settings > Your data > Encrypted backup), copy the `.vk` file across, and on the new computer choose **Restore from a backup** on the first screen. You need the master password the backup was made with.

</details>

<details>
<summary>Is there sync, a browser extension or a phone app?</summary>

No. VaultKeep stays on one computer on purpose, because every sync service and every browser connection is one more place a vault can leak. To use the same vault on two computers, copy a backup yourself.

</details>

<details>
<summary>Why can I import a CSV file but not export one?</summary>

A CSV file holds every password as plain text, and leaked exports are one of the most common ways password vaults get exposed. VaultKeep reads CSV files so you can move in, and it never writes one. Use the encrypted backup to move out. After an import, delete the CSV file.

</details>

<details>
<summary>Has it been audited?</summary>

No outside security professional has reviewed it. It was written against a written threat model, and automated tests drive the real application to check the behavior described here. The author also ran a structured source review with an AI assistant. It found two real problems, which are fixed, and its [report](docs/security-audit/REPORT.md) says plainly what that single-reviewer pass did not cover. Read [SECURITY.md](SECURITY.md) before you trust it with anything you cannot replace.

</details>

## Tests

```bash
npm test                  # unit tests
npm run contrast          # text contrast in every theme (WCAG 2.2 AA)
npm run test:e2e          # drives the real app with Playwright; needs a display
npm run test:packaged -- dist/linux-unpacked/vaultkeep   # smoke test of a built app
```

On a Linux machine without a screen, put `xvfb-run -a` in front of the end-to-end commands.

## Project layout

```
main.js        main process: window, messaging, locking, clipboard
preload.cjs    the small, frozen bridge between the window and the main process
src/           vault format, entries, one-time codes, CSV, icons, breach check, input checks
renderer/      the interface (HTML, CSS, JavaScript) and the password strength estimate
test/          unit tests and end-to-end tests
scripts/       screenshots, word lists and the contrast check
docs/          BUILD.md, verify-vault.py and the pictures used here
```

## License and credits

MIT License. Copyright © 2026 Albatany. See [LICENSE](LICENSE).

The passphrase word list is the EFF Large Wordlist (CC BY 3.0 US). The fonts use the SIL Open Font License. The strength meter learns from word lists derived from zxcvbn-ts, Mark Burnett's leaked-password data and OpenSubtitles. [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) has the full list and licenses.

<div align="center">

<sub>© 2026 Albatany</sub>

</div>
