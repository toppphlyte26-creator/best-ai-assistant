import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { resolve, extname } from 'node:path';
import { handle } from './lib/app.js';
const root = resolve('public');
http.createServer(async (req,res) => {
 try {
  const url = new URL(req.url, 'http://localhost:3000');
  if (url.pathname.startsWith('/api/')) {
   const data = []; for await (const chunk of req) data.push(chunk);
   const response = await handle(new Request(url, { method: req.method, headers: req.headers, ...(['GET','HEAD'].includes(req.method) ? {} : { body: Buffer.concat(data) }) }));
   res.writeHead(response.status,Object.fromEntries(response.headers)); res.end(Buffer.from(await response.arrayBuffer())); return;
  }
  const file = resolve(root, '.' + (url.pathname === '/' ? '/index.html' : url.pathname));
  if (!file.startsWith(root + '/')) { res.writeHead(403); res.end(); return; }
  const types = {'.html':'text/html','.js':'text/javascript','.css':'text/css','.woff2':'font/woff2'};
  res.setHeader('Content-Type',types[extname(file)] || 'text/plain'); res.end(await readFile(file));
 } catch {res.writeHead(404);res.end('Not found');}
}).listen(3000,()=>console.log('Local static/demo server: http://localhost:3000 (Secure login cookies require HTTPS in deployment)'));
