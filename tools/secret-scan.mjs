// Titok és éles hozzáférés keresése a követett fájlokban és a kész csomagban.
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
const walk = (d) =>
  readdirSync(d).flatMap((f) => {
    const p = join(d, f);
    return ['node_modules', '.git', 'dist', 'coverage', 'test-results'].includes(f) && d === '.'
      ? []
      : statSync(p).isDirectory()
        ? walk(p)
        : [p];
  });
let files;
try {
  files = execFileSync('git', ['ls-files'], { stdio: ['ignore', 'pipe', 'ignore'] })
    .toString()
    .split('\n')
    .filter(Boolean);
} catch {
  files = walk('.');
}
if (existsSync('dist')) files.push(...walk('dist'));
const RULES = [
  [/sb_secret_[A-Za-z0-9_-]{10,}/, 'Supabase titkos kulcs'],
  [/\bre_[A-Za-z0-9]{8,}_[A-Za-z0-9]{10,}/, 'Resend kulcs'],
  [/eyJ[A-Za-z0-9_-]{20,}\.eyJ[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{20,}/, 'JWT'],
  [/-----BEGIN [A-Z ]*PRIVATE KEY-----/, 'privát kulcs'],
  [/\bgh[pousr]_[A-Za-z0-9]{30,}/, 'GitHub token'],
  [/https:\/\/[a-z]{20}\.supabase\.co/, 'éles Supabase projekt'],
];
const hits = [];
for (const f of new Set(files)) {
  if (!existsSync(f) || /\.(png|woff2|ttf|glb)$/.test(f) || f.endsWith('secret-scan.mjs')) continue;
  const s = readFileSync(f, 'utf8');
  for (const [r, n] of RULES) if (r.test(s)) hits.push(`${f}: ${n}`);
  if (f.startsWith('dist/') && /SERVICE_ROLE|SUPABASE_SECRET|RESEND_API/.test(s))
    hits.push(`${f}: szerveroldali változónév a kliensben`);
}
for (const f of files)
  if (/(^|\/)\.env(\.|$)/.test(f) && !/\.env\.(example|test)$/.test(f)) hits.push(`${f}: env fájl`);
console.log(hits.length ? hits.join('\n') : `Titokellenőrzés: ${new Set(files).size} fájl, nincs találat`);
process.exit(hits.length ? 1 : 0);
