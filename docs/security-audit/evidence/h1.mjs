// C1: does the favicon host filter keep the app away from local names? Pure functions + a recording fake fetch; no network.
import { isPublicHost, fetchIcon } from '/mnt/target/src/favicon.js';
import { hostOf } from '/mnt/target/src/entries.js';

const typed = [
  'github.com', 'https://xn--e1afmkfd.xn--p1ai/',                       // controls: public
  'router.lan', 'https://localhost/', 'printer.local', 'https://192.168.0.1/', 'https://[::1]/', // controls: blocked
  'router.lan.', 'https://router.lan./admin', 'http://localhost./', 'nas.home.', 'git.corp.', 'wiki.intranet.', 'x.internal.', 'printer.local.',
  'https://foo.localhost./', 'https://127.0.0.1./', 'https://127.1/', 'https://2130706433/', 'https://0x7f.0.0.1/',
  'https://a..b/', 'https://.router.lan/', 'https://a_b.lan./',
];
console.log('typed in entry'.padEnd(34), 'hostOf'.padEnd(22), 'isPublicHost');
for (const t of typed) {
  const h = hostOf(t);
  console.log(JSON.stringify(t).padEnd(34), JSON.stringify(h).padEnd(22), h ? isPublicHost(h) : '(no host)');
}

// What would the app ask the platform to request for a name that passes the filter?
const seen = [];
const recorder = async (u, init) => { seen.push({ url: u, redirect: init.redirect }); return { ok: false }; };
for (const h of ['router.lan.', 'localhost.', 'router.lan']) {
  seen.length = 0;
  const r = await fetchIcon(h, recorder, 1000);
  console.log(`fetchIcon(${JSON.stringify(h)}) -> ${r}; requested: ${seen.map((s) => `${s.url} [redirect:${s.redirect}]`).join(' , ') || '(nothing)'}`);
}
// A redirect is followed by the platform BEFORE fetchIcon sees the final URL.
seen.length = 0;
const redirecting = async (u, init) => { seen.push({ url: u, redirect: init.redirect }); return { ok: true, url: 'https://192.168.0.1/favicon.ico', body: null }; };
const r2 = await fetchIcon('public-site.com', redirecting, 1000);
console.log(`fetchIcon("public-site.com") with a response whose final url is a private IP -> ${r2}; fetch was called with redirect:${seen[0]?.redirect} (final-URL check happens after the request was already sent)`);
