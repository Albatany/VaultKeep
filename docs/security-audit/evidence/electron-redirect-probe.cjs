// How does Electron's session.fetch treat redirects? (development probe, not target code)
const { app, session } = require('electron');
const http = require('node:http');
app.whenReady().then(async () => {
  const ses = session.fromPartition('probe');
  let port = 0;
  const srv = http.createServer((req, res) => {
    if (req.url === '/redir') { res.writeHead(302, { Location: '/target' }); res.end(); }
    else if (req.url === '/redir-abs') { res.writeHead(301, { Location: `http://127.0.0.1:${port}/target` }); res.end(); }
    else if (req.url === '/redir-chain') { res.writeHead(307, { Location: '/redir' }); res.end(); }
    else { res.writeHead(200, { 'content-type': 'text/plain' }); res.end('hello ' + req.url); }
  });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  port = srv.address().port;
  const hits = [];
  srv.on('request', (req) => hits.push(req.url));
  for (const path of ['/redir', '/redir-abs', '/redir-chain']) {
    for (const mode of ['follow', 'manual', 'error']) {
      hits.length = 0;
      try {
        const r = await ses.fetch(`http://127.0.0.1:${port}${path}`, { redirect: mode });
        const body = await r.text();
        console.log(`${path} redirect:${mode} -> status=${r.status} type=${r.type} redirected=${r.redirected} url=${r.url.replace(String(port), 'PORT')} location=${r.headers.get('location')} body=${JSON.stringify(body.slice(0, 20))} server-saw=${JSON.stringify(hits)}`);
      } catch (e) {
        console.log(`${path} redirect:${mode} -> threw ${e.name}: ${e.message} server-saw=${JSON.stringify(hits)}`);
      }
    }
  }
  srv.close();
  app.quit();
});
