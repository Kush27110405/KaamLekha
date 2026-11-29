import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const root = new URL('./public/', import.meta.url);
const routes = new Map([
  ['/', ['index.html', 'text/html; charset=utf-8']],
  ['/style.css', ['style.css', 'text/css; charset=utf-8']],
  ['/app.mjs', ['app.mjs', 'text/javascript; charset=utf-8']],
  ['/engine.mjs', ['engine.mjs', 'text/javascript; charset=utf-8']],
]);

http.createServer(async (req, res) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Cache-Control', 'no-store');
  if (!['GET', 'HEAD'].includes(req.method)) {
    res.writeHead(405); return res.end('Method not allowed');
  }
  const pathname = new URL(req.url, 'http://localhost').pathname;
  if (pathname === '/health') {
    res.writeHead(200, {'Content-Type': 'application/json'});
    return res.end('{"status":"ok","app":"KaamLekha"}');
  }
  const route = routes.get(pathname);
  if (!route) { res.writeHead(404); return res.end('Not found'); }
  try {
    const bytes = await readFile(fileURLToPath(new URL(route[0], root)));
    res.writeHead(200, {'Content-Type': route[1]});
    res.end(req.method === 'HEAD' ? undefined : bytes);
  } catch {
    res.writeHead(500); res.end('Unable to serve application');
  }
}).listen(3000, '0.0.0.0', () => console.log('KaamLekha ready at http://localhost:3000'));
