// A dist kiszolgálása a vercel.json szabályaival egyező fejlécekkel (CSP is), hogy a teszt az éleshez hasonlítson.
import { createReadStream, existsSync, readFileSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join, posix } from 'node:path';
const PORT = Number(process.env.PORT ?? 4173);
const root = process.env.DIST ?? 'dist';
const api = process.env.VITE_SUPABASE_URL ?? 'http://127.0.0.1:54321';
const cfg = JSON.parse(readFileSync('vercel.json', 'utf8'));
const base = Object.fromEntries(cfg.headers[0].headers.map((h) => [h.key, h.value]));
base['Content-Security-Policy'] = base['Content-Security-Policy']
  .replace('wss://*.supabase.co', `wss://*.supabase.co ${api} ${api.replace('http', 'ws')}`)
  .replace('; upgrade-insecure-requests', '');
delete base['Strict-Transport-Security'];
const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.json': 'application/json',
  '.webmanifest': 'application/manifest+json',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.glb': 'model/gltf-binary',
};
createServer((req, res) => {
  const path = posix
    .normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname).replaceAll('\\', '/'))
    .replace(/^(\.\.[/\\])+/, '');
  let file = join(root, path);
  const isAsset = /^\/(assets|icons|models|fonts)\/|^\/(sw\.js|precache\.json|manifest\.webmanifest)$/.test(
    path,
  );
  if (!existsSync(file) || statSync(file).isDirectory()) {
    if (isAsset) {
      res.writeHead(404, base);
      return res.end('404');
    }
    file = join(root, 'index.html');
  }
  res.writeHead(200, {
    ...base,
    'Content-Type': TYPES[extname(file)] ?? 'application/octet-stream',
    'Cache-Control': path.startsWith('/assets/') ? 'public, max-age=31536000, immutable' : 'no-cache',
  });
  createReadStream(file).pipe(res);
}).listen(PORT, '127.0.0.1', () => console.log(`http://127.0.0.1:${PORT}`));
