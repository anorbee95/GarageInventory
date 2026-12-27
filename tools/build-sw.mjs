// A kész dist alapján verziózott precache listát és service workert készít.
import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';
const dist = process.argv[2] ?? 'dist';
const walk = (d) =>
  readdirSync(d, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? walk(join(d, e.name)) : [join(d, e.name)],
  );
const js = walk(join(dist, 'assets'))
  .filter((f) => f.endsWith('.js'))
  .map((f) => readFileSync(f, 'utf8'))
  .join('');
const build = /\b((?:[0-9a-f]{7,12}|nogit)-\d{14}|test-[\w-]+-\d+)\b/.exec(js)?.[1];
if (!build) throw new Error('A build azonosító nem található a csomagban');
const files = walk(dist)
  .map((f) => `/${relative(dist, f).replaceAll('\\', '/')}`)
  .filter(
    (f) =>
      !/^\/(sw\.js|precache\.json)$/.test(f) && !/(cyrillic|greek|vietnamese)/.test(f) && !f.endsWith('.map'),
  )
  .sort();
const size = files.reduce((n, f) => n + statSync(join(dist, f)).size, 0);
writeFileSync(
  join(dist, 'sw.js'),
  readFileSync('src/sw/sw.js', 'utf8')
    .replace('__BUILD__', build)
    .replace('__FILES__', JSON.stringify(files)),
);
writeFileSync(join(dist, 'precache.json'), JSON.stringify({ build, files }));
console.log(`Service worker: ${build}, ${files.length} fájl, ${(size / 1e6).toFixed(2)} MB`);
