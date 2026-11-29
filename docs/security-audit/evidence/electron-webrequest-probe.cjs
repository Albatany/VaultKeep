// Does session.webRequest.onBeforeRequest see every hop of a session.fetch (including redirects), and can it cancel one? (development probe)
const { app, session } = require('electron');
const http = require('node:http');
app.whenReady().then(async () => {
  const ses = session.fromPartition('probe2');
  let port = 0;
  const srv = http.createServer((req, res) => {
    if (req.url === '/redir') { res.writeHead(302, { Location: `http://localhost:${port}/target` }); res.end(); }
    else { res.writeHead(200, { 'content-type': 'text/plain' }); res.end('hello ' + req.url); }
  });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  port = srv.address().port;
  const seen = [];
  const hits = [];
  srv.on('request', (req) => hits.push(req.url));
  ses.webRequest.onBeforeRequest((details, cb) => {
    seen.push(details.url.replace(String(port), 'PORT'));
    cb({ cancel: new URL(details.url).hostname === 'localhost' }); // allow 127.0.0.1, block "localhost" (the redirect target)
  });
  for (const [label, url] of [['direct allowed', `http://127.0.0.1:${port}/ok`], ['direct blocked', `http://localhost:${port}/ok`], ['redirect to blocked host', `http://127.0.0.1:${port}/redir`]]) {
    seen.length = 0; hits.length = 0;
    try {
      const r = await ses.fetch(url, { redirect: 'follow' });
      console.log(`${label}: status=${r.status} body=${JSON.stringify((await r.text()).slice(0, 20))} onBeforeRequest-saw=${JSON.stringify(seen)} server-saw=${JSON.stringify(hits)}`);
    } catch (e) {
      console.log(`${label}: threw ${e.message} onBeforeRequest-saw=${JSON.stringify(seen)} server-saw=${JSON.stringify(hits)}`);
    }
  }
  srv.close();
  app.quit();
});
