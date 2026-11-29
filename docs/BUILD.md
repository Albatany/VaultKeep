# Building and installing VaultKeep

This page covers running VaultKeep from source, building the installers (`.exe`, `.dmg`, `.AppImage`, `.deb`), testing a build, and what each operating system asks of an app that is not code-signed.

Back to the [README](../README.md) or [README.id.md](../README.id.md).

## What has been tested where

| System | Run from source | Installers built | Tests |
| --- | --- | --- | --- |
| Linux x64 (Debian family) | Yes | AppImage and deb | Unit, end-to-end, hardening, and a smoke test of the packaged app |
| Windows 11 | Not run yet | Not built yet | Not run yet |
| macOS (Intel, Apple Silicon) | Not run yet | Not built yet | Not run yet |

The Windows and macOS rows are empty because the author's workspace was a Linux machine. The code is written for all three systems, and the [workflow](../.github/workflows/build.yml) builds and tests all three on GitHub's own runners, but nobody has watched the result on a real Windows or macOS machine yet. The hints for those two systems below come from the tools' documentation, not from a run. If something differs on your machine, believe your machine.

## What you need

- **Node.js 22 or newer.** `node -v` must print `v22` or higher. Electron carries its own Node, so this one only runs npm, the tests and the packager.
- **Git.**
- **Internet on the first run.** `npm install` downloads Electron (about 100 MB). The first build downloads packaging tools into `~/.cache/electron-builder` (`%LOCALAPPDATA%\electron-builder\Cache` on Windows).
- **Disk space.** About 400 MB for `node_modules`, and up to 0.5 GB in `dist/` for each system you build for.

## Run from source

Works the same on every system:

```bash
git clone https://github.com/albatany/vaultkeep.git
cd vaultkeep
npm install
npm start
```

`npm start` opens the real app with your real data folder (see "Your data on disk" in the README). To experiment without touching a vault you use, start it with another data folder: `npm start -- --user-data-dir=/some/empty/folder`.

## Windows 11

Open PowerShell:

```powershell
winget install OpenJS.NodeJS.LTS
winget install Git.Git
# close PowerShell and open a new one so it finds node and git, then:
git clone https://github.com/albatany/vaultkeep.git
cd vaultkeep
npm install
npm start          # run from source
npm run dist:win   # build the installers
```

The build leaves two files in `dist\`:

- `VaultKeep-<version>-win-x64-setup.exe`, an installer that lets you pick a folder and installs for your user only.
- `VaultKeep-<version>-win-x64-portable.exe`, a single file you can run from anywhere, such as a USB stick.

If you see:

- **"running scripts is disabled on this system"** when you run `npm`: PowerShell is blocking `npm.ps1`. Run `Set-ExecutionPolicy -Scope CurrentUser RemoteSigned`, or use Command Prompt instead.
- **"Cannot create symbolic link"** during `npm run dist:win`: the packager unpacked a tool that contains symbolic links, which Windows allows only with Developer Mode. Turn it on (Settings, System, For developers), or start the terminal as administrator once, then run the build again.
- **"Windows protected your PC"** when you open the `.exe`: the build is not signed. Choose More info, then Run anyway. Check the SHA-256 first if you downloaded the file.

Uninstalling removes the program and leaves `%APPDATA%\VaultKeep`, which holds your vault. Delete that folder yourself if you want the vault gone.

## Debian, Kali and other Linux systems

```bash
node -v            # must print v22 or newer
sudo apt install git
git clone https://github.com/albatany/vaultkeep.git
cd vaultkeep
npm install
npm start          # run from source
npm run dist:linux # build the AppImage and the deb
```

If `node -v` prints something older, the version in the system repositories is too old. Install a current LTS from [nodejs.org](https://nodejs.org/en/download), either as a tarball or through a version manager such as nvm. Neither touches the system packages.

Run VaultKeep as your normal user, not as root. Chromium's sandbox refuses to start for root. If you have to (a throwaway root shell on an older Kali image, say), `npm start -- --no-sandbox` works, and the lock screen then says that the sandbox is off.

**Install the deb**

```bash
sudo apt install ./dist/VaultKeep-*-linux-amd64.deb
```

`apt` pulls in the libraries the program lists as dependencies. The deb adds a menu entry and a `vaultkeep` command, and on Ubuntu 24.04 and later it also installs an AppArmor profile so that the sandbox can start. Remove it with `sudo apt remove vaultkeep`. Your vault in `~/.config/VaultKeep` stays.

**Run the AppImage**

```bash
sudo apt install libfuse2      # libfuse2t64 on Debian 13, Ubuntu 24.04 and recent Kali
chmod +x dist/VaultKeep-*.AppImage
./dist/VaultKeep-*.AppImage
```

Without FUSE, `./VaultKeep-*.AppImage --appimage-extract-and-run` runs it anyway.

**Missing libraries.** A normal desktop install has everything Electron needs. On a minimal system, `npm start` or the AppImage can stop with `error while loading shared libraries: libXYZ.so`. Install the package that provides the named file. Installing the deb once pulls in most of them. It does not list the sound library, so if that is the one named, install `libasound2` (`libasound2t64` on newer releases).

**Is the sandbox on?** The lock screen warns when it is off. You can also check from a terminal while VaultKeep is running:

```bash
for p in $(pgrep -f -- '--type=renderer'); do grep -H Seccomp: /proc/$p/status; done
```

`Seccomp: 2` means the renderer runs inside Chromium's sandbox. The command lists every Chromium-based program on the machine, so close browsers first. If the sandbox is off on a Debian-family system, look at these settings:

- `sysctl kernel.unprivileged_userns_clone` should print `1` on kernels that have the setting.
- On Ubuntu 24.04 and later, `sysctl kernel.apparmor_restrict_unprivileged_userns` is `1` by default. The deb ships a profile for that. An AppImage does not, so it falls back to running without the sandbox and says so on the lock screen.

When you run from source and Electron stops with "The SUID sandbox helper binary was found, but is not configured correctly", the quick development fix is:

```bash
sudo chown root:root node_modules/electron/dist/chrome-sandbox
sudo chmod 4755 node_modules/electron/dist/chrome-sandbox
```

Redo it after each `npm install` that updates Electron.

**A blank window in a virtual machine** usually means the virtual GPU is not supported. Start with `--disable-gpu` (`npm start -- --disable-gpu`, or `./VaultKeep-*.AppImage --disable-gpu`).

## macOS

```bash
xcode-select --install        # installs git
brew install node@22          # or the installer from nodejs.org
git clone https://github.com/albatany/vaultkeep.git
cd vaultkeep
npm install
npm start           # run from source
npm run dist:mac    # build for Intel and Apple Silicon
```

`dist/` then holds a `.dmg` and a `.zip` for each of `x64` (Intel) and `arm64` (Apple Silicon).

The build is not signed or notarized, so Gatekeeper blocks the first launch of a copy you downloaded. On recent macOS versions: try to open the app once, then open System Settings, Privacy & Security, scroll to the Security section and choose Open Anyway. The terminal does the same thing:

```bash
xattr -dr com.apple.quarantine /Applications/VaultKeep.app
```

A build you made on your own Mac was never downloaded, so it carries no quarantine flag and opens without this step.

## Tests

```bash
npm test                        # unit tests: crypto, file format, strength meter, import and export
npm run contrast                # text contrast in every theme and accent
xvfb-run -a npm run test:e2e    # drives the real app and checks the hardening (Linux without a screen)
npm run test:e2e                # the same on Windows and macOS, where a window opens briefly
```

The end-to-end tests start the app with `VAULTKEEP_TEST=1`. That switch only works in an unpackaged app. It lowers the scrypt cost, makes one "minute" of auto-lock last a second, and every test gets its own empty data folder. A packaged build ignores it, which the packaged-app test checks.

**Test a build** after `npm run dist:*`. The program to pass depends on the system:

```bash
xvfb-run -a node test/e2e-packaged.mjs dist/linux-unpacked/vaultkeep                        # Linux
node test/e2e-packaged.mjs dist/win-unpacked/VaultKeep.exe                                  # Windows
node test/e2e-packaged.mjs dist/mac-arm64/VaultKeep.app/Contents/MacOS/VaultKeep            # macOS, Apple Silicon
```

It starts the real binary, creates a vault with the real scrypt cost, and checks that the Electron fuses are set. The same command works on an installed program such as `/opt/VaultKeep/vaultkeep`.

## Releases from GitHub

Push a tag that starts with `v` and the workflow builds all three systems, tests them and prepares a **draft** release with the installers, `SHA256SUMS.txt` and a build provenance statement:

```bash
# set "version" in package.json first: the file names are built from it
git tag v2.0.1
git push origin v2.0.1
```

Nothing goes public until you press Publish on the draft. The provenance step (`actions/attest`) needs a public repository, or GitHub Enterprise Cloud for a private one. On a private repository on another plan, remove that step. Anyone can check a download with `gh attestation verify <file> --repo <owner>/<repo>`.

The Windows and macOS packaged-app tests report their result without failing the build (`continue-on-error` in the workflow), because nobody has seen them pass yet. Remove that line once they stay green.

## Making it yours

These values are placeholders. Replace them before you publish builds of your own:

| What | Where |
| --- | --- |
| App id `com.albatany.vaultkeep` | `appId` in `electron-builder.yml` and `APP_ID` in `main.js` (Windows uses it to group taskbar icons and notifications) |
| Repository `albatany/vaultkeep` | `package.json` (`homepage`, `repository`), the badges and links in both READMEs, `SECURITY.md`, the `gh attestation verify` lines |
| Contact `albatany@users.noreply.github.com` | `author.email` in `package.json` and `maintainer` in `electron-builder.yml` |
| Private vulnerability reporting | Turn it on in the repository settings (Settings, Code security). `SECURITY.md` sends reporters there |
| Icon | `build/icon.svg` is the source. Export it as `build/icon.png` (1024 x 1024) and `assets/icon.png` (512 x 512) |

**Code signing** removes the SmartScreen and Gatekeeper warnings. electron-builder signs when a certificate is available: set `CSC_LINK` (the certificate file or its URL) and `CSC_KEY_PASSWORD` before you build. On macOS, delete `identity: null` from the `mac:` block of `electron-builder.yml` and add notarization as described in the [electron-builder code signing guide](https://www.electron.build/code-signing). A certificate costs money and the steps differ by vendor, so they are not part of the workflow here.

## Regenerating generated files

**Screenshots** for the READMEs (`docs/screenshots/en` and `docs/screenshots/id`). The script runs the real app with made-up data:

```bash
xvfb-run -a --server-args="-screen 0 1400x900x24" node scripts/screenshots.mjs   # Linux without a screen
node scripts/screenshots.mjs                                                   # Windows and macOS
```

**Word lists** behind the password strength meter (`renderer/shared/dictionary.js`):

```bash
npm i --no-save @zxcvbn-ts/language-common @zxcvbn-ts/language-en @zxcvbn-ts/language-id
npm run build:dictionary
```

The lists and their licences are credited in [THIRD_PARTY_NOTICES.md](../THIRD_PARTY_NOTICES.md).

---

© 2026 Albatany
