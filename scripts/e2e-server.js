// Test-only server. Never deployed; no provider credentials, writes or app account.
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { resolve, extname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { handle } from '../lib/app.js';

const root = fileURLToPath(new URL('../public/', import.meta.url));
const config = JSON.parse(await readFile(new URL('../vercel.json', import.meta.url), 'utf8'));
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2', '.png': 'image/png', '.ico': 'image/x-icon', '.txt': 'text/plain' };
export function localRequestAllowed(path, method) {
  return ['GET', 'HEAD'].includes(method) && (!path.startsWith('/api')
    || ['/api/status', '/api/health', '/api/account', '/api/owner/leads'].includes(path));
}
export function createE2EServer() {
  return http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url, 'http://127.0.0.1');
      if (!localRequestAllowed(url.pathname, req.method)) { res.writeHead(403); res.end(); return; }
      // Match deployed security headers on local assets too. HTTP loopback cannot
      // verify transport security; Secure-cookie login stays in HTTPS preview tests.
      for (const { key, value } of config.headers[0].headers) res.setHeader(key, value);
      if (url.pathname.startsWith('/api/')) {
        const response = await handle(new Request(url, { method: req.method }));
        res.writeHead(response.status, Object.fromEntries(response.headers));
        res.end(req.method === 'HEAD' ? undefined : Buffer.from(await response.arrayBuffer()));
        return;
      }
      const path = resolve(root, '.' + (url.pathname === '/' ? '/index.html' : decodeURIComponent(url.pathname)));
      if (!path.startsWith(root)) { res.writeHead(403); res.end(); return; }
      const content = await readFile(path);
      res.setHeader('Content-Type', types[extname(path)] || 'application/octet-stream');
      res.writeHead(200); res.end(req.method === 'HEAD' ? undefined : content);
    } catch { res.writeHead(404); res.end('Not found'); }
  });
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  // The parent supplies a minimal environment; additionally refuse configured
  // provider state rather than claiming that live-connected checks are isolated.
  if (Object.keys(process.env).some(key => /^(APP_URL|SUPABASE_|PAYPAL_|AI_|BREVO_|EMAIL_|YAHOO_|WIDGET_|CHECKOUT_|PASSWORD_RECOVERY_|VERCEL)/.test(key))) {
    process.exitCode = 1;
  } else {
    const server = createE2EServer();
    server.listen(0, '127.0.0.1', () => process.send?.({ port: server.address().port }));
    const shutdown = () => {
      server.closeAllConnections();
      server.close(() => { if (process.connected) process.disconnect(); });
    };
    process.once('disconnect', shutdown);
    process.once('SIGTERM', shutdown);
  }
}
