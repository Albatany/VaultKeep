# Security review of VaultKeep 2.0.0

**Run status: incomplete.** One reviewer, an AI assistant, read the code alone in a single pass. Nobody independent checked the findings, and the audit method's own schema validators were not available. [Coverage and limits](#coverage-and-limits) lists the gaps. This is not an outside audit.

| | |
| --- | --- |
| Reviewed | VaultKeep 2.0.0 source, 69 files, content hash `737a3bed232420a7cff7c4dd8276ca83035599c1289e6af638d649f082f7e0b4`. The project is not a git repository, so the SHA-256 of the sorted per-file SHA-256 list stands in for a commit. |
| Method | The `security-audit` skill: reconnaissance, hunting by coverage unit, candidate validation, structured output, report. Profile `standard`. The two evidence harnesses that load the original project code ran inside a sandbox: no network, no capabilities, read-only source, 20 s CPU limit. Two probes of Electron's own behavior (they load no project code) and the project's own tests after the fixes ran normally. |
| Date | 2026-11-29 |
| Result | 2 confirmed findings, both low severity, both fixed after the reviewed snapshot. 8 hypotheses rejected. 2 need validation on a different setup. |

## Confirmed findings

| ID | Finding | Severity | Status |
| --- | --- | --- | --- |
| VK-001 | Site-icon requests could reach local names, plain `http` and redirect targets | Low | Fixed, regression tests added |
| VK-002 | A file full of long passwords could freeze the program for minutes | Low | Fixed, regression tests added |

**VK-001.** `SECURITY.md` said that only public DNS names are contacted "so the app does not poke at devices on your network". Three things made that untrue. A name written with a trailing dot (`router.lan.`, `localhost.`) slipped past the suffix list. Redirects were followed by the platform without any check of where they led. And the after-the-fact check on the final URL did nothing in Electron 45, because `session.fetch` reports an empty `res.url`. A site in the vault, or a hostile import, could therefore have the app send a blind GET, over plain `http` as well, to an address inside the user's network. The site cannot read the answer; the app keeps it only if it is a small image. Low severity: it needs a hostile site in the vault and a device that acts on unauthenticated GET requests, and nothing is disclosed.

**VK-002.** Rating a password costs time that grows with the square of its length. An import may bring 5,000 entries with passwords of up to 1,024 characters, and the program rates all of them in the main process at every unlock and every save. Measured: 84 ms for one password made of one repeated character, and 31 s for 300 of them, so about seven to nine minutes for 5,000. During that time the window gets no answers and the idle auto-lock cannot fire. Nothing is lost or disclosed, and the version from before the import is kept in `vault.vk.bak` until the next save, which is why this is low and not higher. It needs the person to import a hostile CSV (or a crafted backup, and to type its password).

Details, evidence and the fixes are in [FINDINGS-DETAIL.md](FINDINGS-DETAIL.md).

## Rejected hypotheses

| ID | Hypothesis | Why it was rejected |
| --- | --- | --- |
| VK-R01 | Script injection into the window through entry fields, imported data, icons or translations | A search of `renderer/` for HTML-parsing and code-running sinks (`innerHTML`, `outerHTML`, `insertAdjacentHTML`, `document.write`, `eval`, `new Function`, `srcdoc`, `javascript:`, assignments to `href` or `src`) found none. The CSP forbids inline script, and an end-to-end check shows inline handlers do nothing. Icons are `data:` URIs of sniffed raster types; SVG is refused. |
| VK-R02 | Another window or frame driving the vault over IPC | Every handler runs through `handle()`, which checks the sender window, the main frame and the `app://vault` origin. An end-to-end check loads a foreign window with the same preload and gets no answer. |
| VK-R03 | Reading files outside `renderer/` through the `app://` protocol | `resolveAppPath` rejects traversal; 12 hostile paths are unit-tested, and an end-to-end check tries dot-dot variants against the live handler. |
| VK-R04 | Weakening the key stretching by editing the vault header | The header (`VKV2`, algorithm, N, r, p, salt) is the GCM additional data, so a change fails authentication. Read-time bounds cap N, r, p, salt, iv, tag and size. Covered by `vault.test.js` ("every byte that matters is authenticated", "a crafted file cannot make us allocate huge memory"). Putting back an older vault is documented as out of scope. |
| VK-R05 | Using `VAULTKEEP_TEST` to weaken a packaged install | `TEST` is `!app.isPackaged && env === '1'`. The packaged-app smoke test checks that a packaged build ignores the variable and uses scrypt N = 2^17. |
| VK-R06 | Restoring a backup over an existing vault | `restore:pick` and `restore:apply` both refuse when a vault exists. |
| VK-R07 | Workflow injection or an over-scoped token in CI | `.github/workflows/build.yml` defaults to `contents: read`. Write scopes exist only on the release job. Actions are pinned to full commits, checkout does not persist credentials, the tag name reaches the script through an environment variable, and there is no `pull_request_target`. |
| VK-R08 | Formula injection through a CSV export | There is no CSV export. The program only reads CSV. |

## Needs validation

Two hypotheses depend on facts outside this source tree, so they carry no severity. See [NEEDS-VALIDATION.md](NEEDS-VALIDATION.md).

- **VK-NV01.** A public-looking name that someone points at an address inside your network is still tried over `https`.
- **VK-NV02.** The redirect check relies on Electron showing each redirect hop to the request filter. It was shown on Linux only.

## Coverage and limits

| Unit | Files | Checked | Outcome |
| --- | --- | --- | --- |
| U01 vault format and crypto | `src/vault.js` | AAD coverage, read bounds, nonce per save, atomic write and `.bak`, erase, restore, v1 migration | No finding |
| U02 IPC and state machine | `main.js` handlers, `src/guards.js` | Sender checks, phase gating, unlock backoff in main, create and restore refusing when a vault exists | No finding (the master-password check there called the unbounded estimator: VK-002) |
| U03 window and protocol | `main.js`, `preload.cjs`, `renderer/index.html` | webPreferences, frozen bridge, CSP, request allowlist, navigation and permission handlers, path containment | No finding |
| U04 renderer | `renderer/*.js` | Sink search, i18n, icon data URIs, secrets in the DOM | No finding |
| U05 clipboard and secret lifetime | `main.js`, `src/vault.js` | Clear-only-if-unchanged, wipe on lock and quit, what lock drops | No finding |
| U06 network | `src/favicon.js`, `src/breach.js`, session setup | Host filter, redirects, size cap, MIME sniffing, what the breach check sends | VK-001 |
| U07 import and parsers | `src/csv.js`, `src/entries.js`, `src/totp.js`, `src/prefs.js` | Size and row caps, field caps, prototype-safe maps, host normalisation, cost of rating | VK-002 |
| U08 packaging and CI | `electron-builder.yml`, workflow, Dependabot, fuses | File allowlist, fuse list, token scopes, pinning, test-mode gating | No finding |

`npm audit --omit=dev` was re-run on 2026-11-29: 0 vulnerabilities. `npm audit` still reports the 6 moderate advisories in electron-builder's chain that `SECURITY.md` describes.

What this review did not do:

- **No second pair of eyes.** The skill calls for fresh hunter and verifier agents and a coverage critic. Two attempts to run them hit an API usage limit, so one reviewer did all eight units inline. Nobody independent verified the two findings or the eight rejections, and a hunter could have found something this reviewer did not.
- **No validators.** The skill's companion files (`report-schema.json`, `validate-findings.cjs`, `validate-coverage-ledger.cjs` and the reference documents) were not present, so `findings.json` follows the field names in the skill text and has not been schema-checked.
- **No fuzzing.** The vault parser, CSV reader and TOTP parser were read, not fuzzed.
- **Linux only.** Nothing was run on Windows or macOS: content protection, `.asar` integrity validation and the installers are unchecked.
- **No real network.** Real sites and the real breach service were not contacted. The fix for VK-001 was checked against local servers only, so whether icons still load for ordinary sites is confirmed by the design and the unit tests, not by a live run.
- **The fixes were not re-reviewed.** They were checked by the project's own tests (see below) and by nothing else.

## How the fixes were checked

The regression tests were written first and failed on the original code:

- Unit tests: 87 before, 93 after. The new ones cover trailing-dot and other spellings of local names, the request rule (`allowedNetRequest`), the cost of rating long passwords, and the health flags following a replaced entry.
- End-to-end: the hardening suite went from 13 to 15 checks. One check sends requests through the real network session to a loopback server and to local names and expects every one to be blocked before it is sent. With the filter removed from `main.js` that check failed; with it restored it passes. The second check pins the Electron behavior the fix relies on.
- All suites after the fixes: unit 93/93, end-to-end 53/53, hardening 15/15, contrast 376 pairs with none below target.

The harness scripts and their output from the original code are in [evidence/](evidence/). They import the original sources from a sandbox path, so they show what was found and cannot be re-run against the fixed tree.
