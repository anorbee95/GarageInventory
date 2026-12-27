// Ticket ↔ követelmény ↔ TÉNYLEGES teszteredmény. Hiányzó vagy sikertelen bizonyítéknál hibával áll le.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
const json = (f) => JSON.parse(readFileSync(f, 'utf8'));
const results = [];
for (const [f, suite] of [
  ['test-results/unit.json', 'egység/komponens'],
  ['test-results/db.json', 'adatbázis/szinkron'],
])
  if (existsSync(f))
    for (const file of json(f).testResults)
      for (const t of file.assertionResults)
        results.push({ suite, title: [...t.ancestorTitles, t.title].join(' > '), ok: t.status === 'passed' });
const walk = (s, path = []) => {
  for (const x of s.suites ?? []) walk(x, [...path, x.title]);
  for (const x of s.specs ?? []) results.push({ suite: 'E2E', title: x.title, ok: x.ok });
};
if (existsSync('test-results/e2e.json')) walk(json('test-results/e2e.json'));
const evidence = json('docs/evidence.json');
const tickets = json('docs/spec/04_tickets/TICKET_INDEX.json');
const now = new Date().toISOString();
const errors = [];
const rows = [];
for (const t of tickets) {
  const e = evidence[t.id];
  if (!e) {
    errors.push(`${t.id}: nincs bizonyíték megadva`);
    continue;
  }
  const found = (e.t ?? [])
    .map((q) => {
      const m = results.filter((r) => r.title.includes(q));
      if (!m.length) errors.push(`${t.id}: nem futott teszt: „${q}”`);
      else if (m.some((r) => !r.ok)) errors.push(`${t.id}: sikertelen: „${q}”`);
      return m;
    })
    .flat();
  t.status = e.s === 'Blokkolt' ? 'Blocked' : e.s === 'Részben' ? 'Partial' : 'Done';
  t.test_status = e.s === 'Blokkolt' ? 'blocked' : e.s === 'Részben' ? 'partial' : 'pass';
  t.evidence = [...new Set(found.map((r) => `${r.suite}: ${r.title}`))];
  if (e.c) t.evidence.push(`ellenőrzés: ${e.c}`);
  if (e.n) t.note = e.n;
  rows.push([
    t.requirement_id,
    t.requirement,
    t.id,
    t.title,
    t.test_id,
    t.status,
    t.test_status,
    t.evidence.join(' | '),
    e.n ?? '',
  ]);
}
const cell = (v) => `"${String(v).replaceAll('"', '""')}"`;
writeFileSync(
  'docs/KOVETELMENY_MATRIX.csv',
  `\uFEFF${[['Követelmény', 'Leírás', 'Ticket', 'Cím', 'Teszt', 'Státusz', 'Teszteredmény', 'Bizonyíték', 'Megjegyzés'], ...rows].map((r) => r.map(cell).join(';')).join('\r\n')}\r\n`,
);
writeFileSync('TICKET_INDEX.json', JSON.stringify(tickets, null, 1));
const by = (s) => tickets.filter((t) => t.status === s).map((t) => t.id);
const sum = Object.fromEntries(
  ['egység/komponens', 'adatbázis/szinkron', 'E2E'].map((s) => [
    s,
    {
      ossz: results.filter((r) => r.suite === s).length,
      sikeres: results.filter((r) => r.suite === s && r.ok).length,
    },
  ]),
);
writeFileSync(
  'PROGRESS_TRACKER.json',
  JSON.stringify(
    {
      specVersion: '1.0',
      appVersion: json('package.json').version,
      updatedAt: now,
      currentPhase: 14,
      nextTicket: 'QA-014',
      completed: by('Done'),
      partial: by('Partial'),
      blocked: by('Blocked'),
      testResults: sum,
      decisions: 'docs/adr/README.md',
      notes:
        'A Partial és Blocked tételek külső környezetet igényelnek, lásd docs/RELEASE_REPORT.md és docs/UAT.md.',
    },
    null,
    2,
  ),
);
console.log(
  `Kész: ${by('Done').length}, részben igazolt: ${by('Partial').length}, blokkolt: ${by('Blocked').length}`,
  JSON.stringify(sum),
);
if (errors.length) {
  console.error(errors.join('\n'));
  process.exit(1);
}
