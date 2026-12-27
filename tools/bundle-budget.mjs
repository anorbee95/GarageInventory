// Csomagméret-korlát a tényleges dist alapján (gzip, kB).
import { readdirSync, readFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
const LIMITS = { index: 380, scene: 310, labels: 560, scanner: 140, dashboard: 125, '*': 60 };
let bad = 0;
for (const f of readdirSync('dist/assets').filter((f) => /\.(js|css)$/.test(f))) {
  const kb = gzipSync(readFileSync(`dist/assets/${f}`)).length / 1024;
  const name = f.replace(/-[\w-]{8}\.(js|css)$/, '');
  const max = f.endsWith('.css') ? 20 : (LIMITS[name] ?? LIMITS['*']);
  if (kb > max) bad++;
  if (kb > 20 || kb > max)
    console.log(
      `${kb > max ? 'TÚL NAGY' : 'ok      '} ${name.padEnd(12)} ${kb.toFixed(0).padStart(5)} / ${max} kB`,
    );
}
process.exit(bad ? 1 : 0);
