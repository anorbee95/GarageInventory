// A ténylegesen telepített csomagok licencjegyzéke a lockfile alapján.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
const lock = JSON.parse(readFileSync('package-lock.json', 'utf8')).packages;
const OK =
  /^(MIT|ISC|BSD|Apache-2\.0|0BSD|CC0|OFL|Unlicense|CC-BY-4\.0|BlueOak|MPL-2\.0|Python-2\.0|Zlib|\(MIT|\(Unlicense)/i;
const rows = Object.entries(lock)
  .filter(([p]) => p.startsWith('node_modules/'))
  .map(([p, v]) => {
    let l = v.license;
    if (p.endsWith('webgl-constants')) l = 'MIT'; // a package.json-ból hiányzik, a csomag LICENSE fájlja MIT
    if (!l && existsSync(`${p}/package.json`)) {
      const j = JSON.parse(readFileSync(`${p}/package.json`, 'utf8'));
      l =
        typeof j.license === 'object'
          ? j.license.type
          : (j.license ?? j.licenses?.map((x) => x.type).join(' OR '));
    }
    return {
      name: p.replace(/^.*node_modules\//, ''),
      version: v.version,
      license: l ?? 'ISMERETLEN',
      dev: Boolean(v.dev || v.devOptional),
    };
  })
  .sort((a, b) => a.name.localeCompare(b.name));
const uniq = [...new Map(rows.map((r) => [`${r.name}@${r.version}`, r])).values()];
const table = (list) =>
  [
    '| Csomag | Verzió | Licenc |',
    '|---|---|---|',
    ...list.map((r) => `| ${r.name} | ${r.version} | ${r.license} |`),
  ].join('\n');
const flagged = uniq.filter((r) => !OK.test(r.license));
writeFileSync(
  'docs/LICENCEK.md',
  `# Licencjegyzék\n\nA \`npm run licenses\` parancs állítja elő a lockfile alapján.\n\n## Saját assetek\n\n- 3D modellek (\`public/models\`): saját készítés, a \`tools/build-models.mjs\` állítja elő.\n- Logó és ikonok (\`public/icons\`): saját készítés.\n- Inter betűtípus (\`public/fonts\`, \`@fontsource-variable/inter\`): SIL Open Font License 1.1, © The Inter Project Authors. A PDF-hez használt fájlok magyar karakterkészletre szűkítettek; a licenc szövege: \`public/fonts/OFL.txt\`.\n\n## Az alkalmazásba kerülő csomagok\n\n${table(uniq.filter((r) => !r.dev))}\n\n## Csak fejlesztéshez használt csomagok\n\n${table(uniq.filter((r) => r.dev))}\n`,
);
console.log(
  `${uniq.length} csomag, kézi ellenőrzést igényel: ${flagged.map((r) => `${r.name} (${r.license})`).join(', ') || 'nincs'}`,
);
if (flagged.some((r) => !r.dev)) process.exitCode = 1;
