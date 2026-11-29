# Findings in detail

Both findings are confirmed, with a demonstrated local result. Severity follows the anchors of the audit method: a real boundary violation with a narrow result and uncommon preconditions is low.

## VK-001: site-icon requests were not kept away from local names, plain `http` and redirect targets

| | |
| --- | --- |
| Severity | Low (likelihood low, impact low) |
| Unit | U06 network, icons and breach check |
| Lower-trust principal | The operator of any website whose address is in the vault, or the author of an imported CSV or backup that puts such an address there |
| Input | A host name in an entry (`hostOf(entry.url)`), and the HTTP redirect responses of that host |
| Intended control | `isPublicHost` in `src/favicon.js`, and the claim in `SECURITY.md` that only public DNS names are contacted "so the app does not poke at devices on your network" |
| Boundary crossed | From remote or imported data to requests that the program makes from inside the user's network |
| Result | The main process sends a GET to a name or address that the filter was meant to exclude. The sender cannot read the answer. The program keeps it only if it is a PNG, ICO, JPEG, GIF or WebP of at most 64 KiB, and shows it as the site's icon. |

### Evidence

All of it was produced locally; no real server was contacted.

1. **Trailing dot.** Harness `evidence/h1.mjs` (output in `evidence/h1.out`) ran the original `hostOf` and `isPublicHost` over typed addresses, in a sandbox:

   | Typed | Host after `hostOf` | `isPublicHost` |
   | --- | --- | --- |
   | `router.lan` | `router.lan` | false |
   | `router.lan.` | `router.lan.` | **true** |
   | `http://localhost./` | `localhost.` | **true** |
   | `nas.home.`, `git.corp.`, `printer.local.`, `x.internal.` | same | **true** |
   | `https://foo.localhost./` | `foo.localhost.` | **true** |
   | `https://a..b/` | `a..b` | **true** |
   | `https://127.0.0.1./`, `https://127.1/`, `https://2130706433/`, `https://0x7f.0.0.1/`, `https://[::1]/` | IP forms, normalised by the URL parser | false |

   With a recording fake in place of the network, `fetchIcon("router.lan.")` asked for `https://router.lan./favicon.ico` and then `https://router.lan./apple-touch-icon.png`, both with `redirect: 'follow'`. The suffix test needs a dot before `lan` and a string end after it, so a trailing dot defeats it, and a name that ends in a dot still resolves to the same place.
2. **Redirects.** A probe in the real Electron 45.4.1 (`evidence/electron-redirect-probe.txt`; it loads no project code) fetched a loopback URL that answers `302`. With `redirect: 'follow'` the server logged the second request, and `response.url` was an empty string and `redirected` was false. `fetchIcon` only rejects a final URL when `res.url` is non-empty, so in this Electron its second look at the final URL never runs. Redirects to `http:` and to private addresses were followed without any check. `redirect: 'manual'` and `'error'` both throw without exposing the `Location` header, so the target cannot be inspected from `fetch`.
3. **A filter that does see each hop.** A second probe (`evidence/electron-webrequest-probe.txt`) put `webRequest.onBeforeRequest` on a session. It was called for the first request and for the redirect target, and cancelling the second made the fetch fail with `ERR_BLOCKED_BY_CLIENT` before the server saw it.

### Root cause

Two separate gaps. The name filter was a pair of regular expressions that did not treat a trailing dot or an empty label as part of a name. The redirect "check" was written for a fetch that reports the final URL, and it ran after the request had already been sent.

### Fix (applied after the reviewed snapshot)

- `src/favicon.js`: `isPublicHost` now matches a strict list of labels (letters, digits and inner hyphens, 1 to 63 characters, no empty label), refuses an all-numeric last label, and adds `.localdomain` to the suffix list. `fetchIcon`'s comment now says where redirects are really checked.
- `src/guards.js`: `allowedNetRequest(url)` accepts only `https:`, the default port, no credentials in the URL, and a host that passes `isPublicHost`.
- `main.js`: the network session (`vk-net`, used for icons and for the breach check) cancels every request that fails `allowedNetRequest`. Electron calls the filter for each redirect hop, so a site cannot bounce the app to `http:`, to an IP address or to a local name.
- `SECURITY.md`: the network section and the known limitations now say what the filter does and does not do.

### Regression tests

- `test/network.test.js`: trailing-dot and other spellings of local names, the whole `hostOf` then `isPublicHost` path, and `fetchIcon` making no call for them.
- `test/guards.test.js`: `allowedNetRequest` accepts the icon and breach URLs and refuses `http:`, odd ports, IP addresses, local names, credentials and other schemes.
- `test/e2e-hardening.mjs`: the real `vk-net` session refuses six kinds of request before sending them and never reaches a local server (this check failed with the filter removed). A second check pins the redirect-hop behavior of Electron that the fix relies on.

### Residual risk

The filter judges names, not DNS answers. A public-looking name pointed at an address inside the network is still tried over `https`, and a name that a router answers but that is on no list is not caught (see VK-NV01). Turning icons off in Settings removes all icon requests.

## VK-002: a file full of long passwords could freeze the program for minutes

| | |
| --- | --- |
| Severity | Low (likelihood low, impact low) |
| Unit | U07 import and parsers, with U02 for the master-password path |
| Lower-trust principal | The author of a CSV file that the person imports, or of a backup whose password the person types. A compromised window could also send long strings to the master-password handlers. |
| Input | Up to 5,000 entries (the import cap) with passwords of up to 1,024 characters (the field cap) |
| Intended control | The size limits in `data:importCsv` and `sanitizeEntry`, meant to bound the work an import can cause |
| Boundary crossed | From file contents to unbounded CPU use in the main process |
| Result | `analyzeHealth` runs synchronously in the main process at every unlock, every save and after the breach check. While it runs, the main process answers no IPC and the idle auto-lock timer cannot fire. |

### Evidence

Harness `evidence/h2.mjs` (output in `evidence/h2.out`), run in a sandbox on the original code:

| Password | One call to `estimate` |
| --- | --- |
| `a` repeated 1,024 times | 105 ms |
| `1` repeated 1,024 times | 155 ms |
| 1,024 random mixed characters | 41 ms |
| `analyzeHealth` over 10 entries of 1,000 `a` | 842 ms, so about 421 s for 5,000 |

The first call in each row includes JIT warm-up, so the ordinary cost is a little lower. The new unit test measured the original code directly: 300 entries of 1,000 repeated characters took 31 s. The time comes from repeated scans that restart at every position (repeats, digit runs) on top of a per-character cost of roughly 10 to 20 µs.

### Fix (applied after the reviewed snapshot)

- `renderer/shared/strength.js`: `estimate` rates only the first 256 characters. One call is now bounded (a 1,000,000-character string takes about 12 ms). This also covers the master-password handlers in `main.js`, which received unbounded strings from the window.
- `src/entries.js`: `analyzeHealth` rates the first 64 characters of each password, and remembers the rating per entry object in a `WeakMap`, so a save does not re-rate unchanged entries. Entries are replaced and never edited in place, and the map keeps neither entries nor passwords alive.

### Regression tests

- `test/strength.test.js`: four 5,000-character strings rate in under two seconds, a run of one character is still weak, and a strong start is not marked down.
- `test/entries.test.js`: 300 long hostile entries analyse in under five seconds (31 s before), still count as weak, a long random password is not flagged, and a replaced entry is re-rated.

### Residual risk

64 characters is enough to rate any password that is not repetitive, but a long password with a repetitive start is marked weak. After the fix, 5,000 maximum-length hostile entries still take 5 to 8 seconds once per unlock (measured on the development machine), and 5,000 ordinary passwords about a second. Saves reuse the ratings. The estimator is still a heuristic; see `SECURITY.md`.
