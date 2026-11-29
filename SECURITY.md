# Security

VaultKeep is a local password manager. This page says what it protects, how, and where that protection stops. Read it before you trust the program with anything you cannot replace.

## Report a vulnerability

Please report privately and not in a public issue. On GitHub, open the repository's **Security** tab and choose **Report a vulnerability**. (The owner of the repository has to turn on private vulnerability reporting in the repository settings first.) Include the version (Settings > About), your operating system and the steps to reproduce it. Please keep the details private until a fixed release is out.

Only the latest release gets fixes. There is no bug bounty.

## Review status

No outside security professional has audited VaultKeep. The author ran a source review of every part of the program with an AI assistant (Claude) using a structured security-audit method; the report is in [docs/security-audit](docs/security-audit/REPORT.md). It found two real problems, both fixed and covered by tests (see "Network use" and "Password strength estimate" below). That review was a single pass by one reviewer, so no second reviewer checked its findings, and it ran on Linux only. It is not a substitute for an outside audit. The program was also written against the threat model below, and automated tests cover it: unit tests for the vault format, entry rules, one-time codes, CSV import and the strength estimate, and end-to-end tests that start the real Electron app and check the behavior described on this page (the window's lockdown, the clipboard wipe, idle and minimize locking, backup and restore, the v1 upgrade). Tests show that the cases someone thought of behave as intended. They cannot show that nothing is missing.

## Threat model

### What it is built to resist

| Situation | What stands in the way |
| --- | --- |
| Someone gets a copy of `vault.vk` (a stolen laptop, a backup drive, a synced folder, malware that only copies files) | The file is AES-256-GCM ciphertext. The key comes from the master password through scrypt with 128 MiB of memory per guess. The attacker has to guess the master password. |
| Someone edits the file, or swaps its settings for weaker ones | The whole header (format name, scrypt settings, salt) is authenticated together with the data. Any change makes the file fail to open. |
| A flaw in the window, such as a script smuggled in through an imported entry | The window never holds the key or the vault. It receives names and usernames, and asks for one secret at a time. It has a strict content security policy, no network access, Chromium's sandbox and validated messages. |
| A hostile CSV file or backup | CSV files are limited to 8 MiB and 5,000 rows, backups to 70 MiB, text fields to fixed lengths. The scrypt settings read from a file are bounded, so a crafted file cannot make the app allocate gigabytes. The strength estimate reads at most the first 256 characters of a password, and the weak-password check only the first 64, so a file full of very long passwords cannot freeze the program. |
| Someone at your keyboard for a short time | Auto-lock, lock on minimize, a growing delay after wrong passwords, and (Windows and macOS) a window hidden from screenshots and screen sharing. |
| A password left on the clipboard | It is cleared after a delay, and when you lock or quit. |
| A repackaged or modified program | Electron fuses switch off ways to turn the binary into a general Node.js or to load code from outside the app package. Downloads can be verified (see below). |

### What it cannot protect against

- Malware running as you, or as an administrator, on your computer. Keyloggers, screen readers, debuggers, programs that read another program's memory and a replaced copy of VaultKeep all fall here. While the vault is unlocked, anything that can read the program's memory can read the vault, and a keylogger sees the master password as you type it.
- Someone using your computer while the vault is unlocked.
- A weak, guessable or reused master password. The strength meter helps, but it is an estimate (see below).
- Phishing. VaultKeep never fills in web forms, so it cannot be tricked into filling a fake page, but you can still copy a password into one.
- Memory left behind on disk. The key lives in the program's memory, and the operating system may write memory to a swap or hibernation file. Turn on full-disk encryption.
- An older copy of the vault put back in place of the current one. The file carries no version counter, so a rolled-back file opens normally.
- Flaws in Electron, Chromium and the other software VaultKeep is built from. Chromium's security fixes arrive with new Electron releases, so keep VaultKeep updated by installing new releases.

## The vault file (format VKV2)

`vault.vk` is a JSON file with these fields:

| Field | Content |
| --- | --- |
| `magic` | `VKV2` |
| `kdf` | `alg` (`scrypt`), `N`, `r`, `p` and a random `salt` (32 bytes, base64) |
| `iv` | A random 12-byte nonce, new for every save |
| `tag` | The 16-byte GCM authentication tag |
| `ct` | The encrypted payload |

How the key and the ciphertext are made:

1. The master password is normalized to Unicode NFKC and encoded as UTF-8.
2. `key = scrypt(password, salt, N = 2^17, r = 8, p = 1)`, 32 bytes. Each derivation needs about 128 MiB of memory. This is the minimum scrypt setting in the OWASP Password Storage Cheat Sheet. OWASP prefers Argon2id, but Electron's BoringSSL does not include it, and VaultKeep avoids runtime dependencies on purpose.
3. The payload is `{ v, entries, icons }` as JSON. It holds every field of every entry, including names and websites, and the cached site icons. All of it is encrypted.
4. `ct, tag = AES-256-GCM(key, iv, payload)`, with the additional authenticated data `VKV2|scrypt|N|r|p|<salt as lowercase hex>`.

There is no separate password check value. A wrong password and a modified file both fail the GCM tag, and the program (like an attacker) cannot tell them apart.

What a person holding only the file can learn: that it is a VaultKeep vault, its scrypt settings, its size (which gives a rough idea of how much it holds) and when it last changed.

A fresh random nonce is used for every save. With random 96-bit nonces, AES-GCM stays safe for up to about 2^32 saves under one key. A key is replaced whenever the master password changes or the vault is upgraded to a newer cost, and a normal vault is saved a few thousand times at most.

Saves are atomic: the new file is written next to the vault, flushed to disk, and renamed over it. The previous version is kept as `vault.vk.bak`. Changing the master password deletes the `.bak`, because it is encrypted under the old password. Files and the data folder are created with owner-only permissions (0600 and 0700) on systems that support them.

Opening a vault whose scrypt cost is lower than the current one re-encrypts it at the current cost, with a new salt.

You can check all of this yourself. [docs/verify-vault.py](docs/verify-vault.py) decrypts a vault with Python's `hashlib` and the `cryptography` package and nothing else, which shows that the file is plain standard cryptography and that your data is not locked to this program.

### Upgrading from v1

VaultKeep v1 stored `vault.dat` with scrypt N = 2^14 and no header authentication. The upgrade reads it once, writes a v2 vault, checks that the new file opens with the same number of entries, and only then overwrites and deletes the v1 file. Copies of a v1 file that you made yourself stay as weak as they were.

## How the program is put together

**One place holds the secrets.** The Electron main process holds the key and the decrypted vault. The window is a separate Chromium process. For the list it receives metadata: name, website, username, tags and flags. It never receives one-time-code secrets. It gets a password only when you press Show, and notes only when you open them or the editor. Copying to the clipboard happens in the main process, so a copied password never passes through the window.

**The window is locked down.**

- Context isolation and Chromium's sandbox are on, Node integration is off, and `<webview>` is disabled. Developer tools are off in packaged builds.
- The page loads from a custom `app://vault/` protocol that serves only files inside `renderer/` and rejects any path that escapes it.
- Every response carries this content security policy: `default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' data:; font-src 'self'; connect-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'; object-src 'none'`. No inline script, no eval and no connection to any server is allowed.
- The window's session cancels every request except `app://vault/` and `data:`, even if the policy were bypassed. Permission requests (camera, microphone, geolocation, notifications, clipboard reading and so on) are denied.
- Navigation, redirects, new windows and webviews are blocked.
- The window talks to the main process through one small bridge. It exposes a fixed, frozen list of calls, one for each action, and nothing generic.

**Every message is checked.** Each handler in the main process verifies that the call comes from VaultKeep's own window, from its top frame, on the `app://vault` origin. It takes one plain object, validates every field it uses (types, lengths, allowed values) and answers with a result or an error code. Stack traces and messages never go back to the window. A weak master password is refused again in the main process, because the page is not trusted to enforce the rule.

**Links are filtered.** "Open website" hands only plain `http` and `https` addresses without embedded credentials to the operating system. Other schemes (`file:`, `javascript:`, `mailto:`, custom protocol handlers) are refused.

**The program is hardened as a package.** Electron fuses are set at build time: `RunAsNode` off, the `NODE_OPTIONS` variable off, `--inspect` and similar flags off, load the app only from the `.asar` archive, `.asar` integrity checking on Windows and macOS (Electron does not enforce it on Linux), and extra privileges for `file://` pages off. A packaged build ignores the `VAULTKEEP_TEST` variable that the test suite uses to lower the scrypt cost. A second copy of the program does not start: it focuses the window of the first.

**The sandbox is visible.** The Linux AppImage launcher turns the sandbox off by itself when the system cannot run it (see [docs/BUILD.md](docs/BUILD.md)). When Chromium's sandbox is off, VaultKeep shows a warning on the lock screen and a row in Settings > About.

## Behavior you can rely on

| Event | What happens |
| --- | --- |
| Lock (button, Ctrl L, idle, minimize, sleep, window closed, quit) | The key is zeroed, the decrypted data, the health results, the undo buffer and the breach results are dropped, and the clipboard is wiped if it still holds something VaultKeep copied. |
| Idle | The vault locks after 1, 2, 5, 10, 15 or 30 minutes without activity in the window (5 by default). There is no "never". The timer is checked every 5 seconds. |
| Minimize | Locks the vault. On by default, and you can turn it off. |
| Sleep, screen lock | Locks when the computer suspends. On Windows and macOS it also locks when the screen locks. |
| Copy a password or a one-time code | The main process writes it to the clipboard and clears it after 10, 20, 30 or 60 seconds (20 by default), but only if the clipboard still holds that value. Something you copied in the meantime is left alone. Quitting waits (up to 2 seconds) for the wipe. |
| Wrong master password | Nothing happens for the first two. From the third on, the next attempt is delayed 1 second, then 2, 4, 8 and so on, up to 5 minutes. The main process enforces the delay, and the counter survives a restart. |
| Delete an entry | It disappears at once and can be undone for 15 seconds. After that the copy in memory is dropped. |
| Forgot your master password | The only way forward is to erase. The user types ERASE, then the vault, its backup, temporary and counter files, and any v1 vault are overwritten with random bytes and deleted. Overwriting is best effort on SSDs and copy-on-write filesystems. It matters little, because what was erased is ciphertext whose key was forgotten. |

## Password strength estimate

The meter and the master-password rule use `renderer/shared/strength.js`. It is a smaller cousin of zxcvbn. It looks for the cheapest way to explain a password as a sequence of guessable pieces: a word from a frequency-ranked list (English and Indonesian words, 20,000 leaked passwords), a year, a run of digits, a repeat, a keyboard or alphabet run, or a character substitution such as `@` for `a`. A word costs about log2(rank) + 3 bits, a leaked password log2(rank) + 1 bits, and any character it cannot explain costs log2 of the size of the alphabet the whole password uses. A word that is on no list is priced by how word-like it looks (a letter-trigram model learned from the lists), at 14 + 2 × its length in bits, as if it came from a dictionary of about a billion words and names.

A master password needs at least 12 characters and an estimate of at least 56 bits. Some measured examples from this code:

| Password | Estimate |
| --- | --- |
| `password123` | 8.6 bits |
| `correct horse battery staple` | 14 bits (the phrase is on the list of well-known ones) |
| `Summer2026!` | 14 bits |
| `Tr0ub4dor&3` | 54 bits (refused as a master password) |
| `my dog ate my homework` | 70 bits |
| Six random words from the passphrase generator | about 76 bits (the real entropy is 77.5 bits) |
| 16 random characters from the generator | about 100 bits |

Known limits, so that you do not over-trust the number:

- It is tuned for English and Indonesian. Words from other languages are priced as unknown words or as random letters.
- A familiar sentence made of common words is overrated. "my dog ate my homework" scores 70 bits, but a person who guesses sentences would reach it much faster. Only random choice is safe, which is why the setup screen offers a generated passphrase.
- How much to charge for a word that appears on no list is a judgement call, not a measurement.
- It models how people choose passwords. An attacker whose guessing order differs from the model can do better or worse than the estimate says.
- Only the first 256 characters are rated (the weak-password flag in the list uses the first 64), because the work grows with the square of the length and an import can bring 5,000 passwords of 1,000 characters. A longer password is rated by its start alone, which errs toward "weaker". Measured on the development machine, rating 5,000 such passwords takes 5 to 8 seconds once per unlock (before the limit: about seven minutes, at every unlock and every save), and 5,000 ordinary passwords take about a second.

For scale: on the machine used to develop VaultKeep, one guess costs about 0.3 seconds on one core. Suppose an attacker ran a million guesses in parallel (very generous, since each needs 128 MiB of memory). A password that is really worth 56 bits would hold for about 340 years on average, and a six-word passphrase for hundreds of millions of years. Both figures assume the estimate is right about how the password was chosen, which is the weak point. For a master password, use the suggested passphrase or a longer one.

## Network use

VaultKeep makes two kinds of network request, both from the main process through a separate in-memory session (nothing is cached to disk), and never from the window.

**Site icons** (on by default, Settings > Privacy). For each website in the vault, the app requests `https://<site>/favicon.ico`, then `https://<site>/apple-touch-icon.png` if that fails. It asks the site itself and never a third-party icon service, which would learn your list of sites. Only public-looking DNS names are contacted: IP addresses, single-word hosts, names written with a trailing dot and local suffixes such as `.local`, `.lan`, `.internal` and `.localdomain` are skipped, so the app does not go looking for devices on your network. The network session also cancels, before it is sent, every request that is not plain `https` on the standard port to such a name, and that includes each redirect a site answers with. A reply is accepted only if it is at most 64 KiB and its first bytes say PNG, ICO, JPEG, GIF or WebP. SVG is refused because it can carry script. The site, and anyone watching your network, can see that this computer asked for that site's icon.

**Breach check** (only when you press the button). For each distinct password, VaultKeep sends the first 5 hexadecimal characters of its SHA-1 hash to `https://api.pwnedpasswords.com/range/`, with padding enabled so the size of the answer reveals nothing. The service returns every hash suffix that shares the prefix, and the comparison happens on your computer. SHA-1 is used only because that service is keyed by it. The password and the full hash never leave the computer.

There is no telemetry, no crash reporting, no account and no update check.

## Verify a download

Releases built by this repository's workflow come with `SHA256SUMS.txt` and a build provenance attestation.

```bash
sha256sum -c SHA256SUMS.txt                    # macOS: shasum -a 256 -c SHA256SUMS.txt
gh attestation verify <file> --repo albatany/vaultkeep
```

The checksum shows the file arrived intact. The attestation shows it was produced by the workflow in this repository from a specific commit. (GitHub offers attestations for public repositories.) The workflow uses only GitHub's own actions, each pinned to a full commit hash, and Dependabot proposes updates to them. Builds are not bit-for-bit reproducible, so the strongest check is to read the source and build it yourself, which [docs/BUILD.md](docs/BUILD.md) explains.

The installers are not code-signed. Windows SmartScreen and macOS Gatekeeper will warn the first time. That is expected, and it is also a reason to verify the checksum.

## Known limitations

- The unlock delay is friction against someone at the keyboard. `state.json` is not authenticated, and someone with access to the folder can reset the counter. They do not need to: with the file in hand, offline guessing is what scrypt is for. Restoring a backup shows the same delay in the window but does not enforce it in the main process.
- `vault.vk.bak` keeps the version before the last save, under the same master password, until the next password change. Backups you exported earlier keep the password they were made with.
- Memory hygiene is best effort. The key and the buffers that hold the decrypted payload are zeroed on lock. JavaScript strings (a decrypted password, the master password you typed) cannot be wiped and stay until the garbage collector reuses the memory.
- Clipboard managers and system clipboard history can keep a copy that VaultKeep cannot erase. Windows clipboard history (Win+V) and macOS Universal Clipboard are not mitigated. On Windows this is untested.
- Hiding the window from screenshots works on Windows and macOS only. It has no effect on Linux.
- The `.asar` integrity fuse is enforced on Windows and macOS only.
- The icon filter works on names, not on DNS answers. A public-looking name that someone has pointed at an address inside your network is still tried over `https`. It can only work if the device there presents a valid certificate for that name, and the reply is kept only if it is a small image. The app does not resolve names itself to check. A name that your router answers but that is on no list is not caught either. To make no icon requests at all, turn icons off in Settings > Privacy.
- The redirect check relies on Electron showing each redirect hop to the session's request filter. A test (`test/e2e-hardening.mjs`) pins that behavior for the Electron version in use. It has only been run on Linux so far.
- The Windows and macOS builds and the end-to-end suite were developed and run on Linux. The workflow smoke-tests the packaged app on Windows and macOS, but those two checks do not yet fail the build. Expect platform-specific rough edges the first time.
- The estimator is a heuristic (see above).
- On Linux, the AppImage needs `libfuse2`. When the system cannot run Chromium's sandbox, the AppImage launcher continues without it and the app says so. Ubuntu 24.04 and newer restrict unprivileged user namespaces with AppArmor, and the `.deb` ships a profile for that; see [docs/BUILD.md](docs/BUILD.md).
- Someone who can start the program as you can pass Chromium flags such as `--remote-debugging-port`. That falls under malware running as you, which is out of scope.

## Dependencies

VaultKeep has no runtime dependencies beyond Electron itself. `npm audit --omit=dev` reports 0 vulnerabilities. `npm audit` reports 6 moderate advisories, all one issue (a denial of service in `minimatch`, GHSA-g3hv-75wg-m249) inside electron-builder's dependency chain. That code runs on the machine that builds the installers and is not part of the program you run. It goes away when electron-builder updates the package.

Dependabot opens weekly pull requests for npm packages and for the pinned GitHub Actions. Merge the Electron ones promptly, because they carry Chromium's security fixes.

© 2026 Albatany
