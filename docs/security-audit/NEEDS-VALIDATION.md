# Needs validation

These two hypotheses are blocked by facts that are not in this source tree. They carry no severity. Each comes with a plan that stays on a machine you control.

## VK-NV01: a public-looking name pointed at an address inside the network

- **Hypothesis.** Someone who controls DNS for a name that passes `isPublicHost` (any ordinary-looking domain) points it at an address on the user's network. The program then sends an `https` GET to that address, because the filter judges names and not DNS answers.
- **Why it is blocked.** Whether the request can succeed depends on the user's DNS setup, and on whether the device presents a certificate that is valid for the name. Both are deployment facts. Chromium rejects a certificate that is not valid for the name, which stops almost every device, but this review could not check it.
- **What is known from source.** The request is `https` only, on the default port, without cookies or credentials. The reply is kept only if it is a PNG, ICO, JPEG, GIF or WebP of at most 64 KiB. The sender of the redirect or the DNS record learns nothing about the answer.
- **Plan to validate, on a lab machine.** Give a test name an address on a private lab network through a local DNS zone or a hosts-file entry. Run a small HTTPS server there with a certificate from a lab CA that the lab machine trusts. Add an entry for the test name, enable icons, unlock, and read the server's access log. A logged request means the hypothesis holds. To close it, resolve the name in the main process, refuse private and loopback answers, and connect to the address that was checked, so that the answer cannot change between the check and the request.
- **Until then.** The limitation is stated in `SECURITY.md`, and Settings > Privacy turns icon requests off.

## VK-NV02: redirect hops reaching the request filter on Windows and macOS

- **Hypothesis.** The fix for VK-001 relies on Electron calling the network session's `onBeforeRequest` filter for each redirect hop. It was shown on Linux with Electron 45.4.1. On other systems, or after an Electron upgrade, a hop could bypass the filter.
- **Why it is blocked.** Nothing was run on Windows or macOS here, and the CI workflow runs the end-to-end suites on Linux only. On the other two systems it runs only the packaged-app smoke test.
- **Plan to validate.** On a Windows and on a macOS machine, run `npm install` and `npm run test:e2e`. The check named "assumption behind that filter" and the one named "the network session ... refuses http, odd ports, IP addresses and local names" must both pass. They use local servers only. To keep the result current, add the end-to-end suites to the Windows and macOS jobs in `.github/workflows/build.yml`.
