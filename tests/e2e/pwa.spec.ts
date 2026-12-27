import { execFileSync } from 'node:child_process';
import { cpSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { spawn } from 'node:child_process';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { expect, test } from '@playwright/test';
import { addItem, onboard, outbox, synced, wipe } from './helpers';

test.beforeEach(wipe);
/** Két egymást követő kiadás ugyanazon a címen: a hash-elt fájlnevek és a build azonosító is különbözik. */
function release(from: string, to: string, tag: string) {
  cpSync(from, to, { recursive: true });
  const assets = join(to, 'assets');
  const rename = new Map(
    readdirSync(assets)
      .filter((f) => f.endsWith('.js'))
      .map((f) => [f, f.replace(/-([\w-]{8})\.js$/, `-${tag}$1.js`)]),
  );
  const old = JSON.parse(readFileSync(join(to, 'precache.json'), 'utf8')) as { build: string };
  const fix = (s: string) =>
    [...rename]
      .reduce((x, [a, b]) => x.replaceAll(a, b), s)
      .replaceAll(old.build, `test-${tag}-99999999999999`);
  for (const [a, b] of rename) {
    writeFileSync(join(assets, b), fix(readFileSync(join(assets, a), 'utf8')));
    if (a !== b) rmSync(join(assets, a));
  }
  writeFileSync(join(to, 'index.html'), fix(readFileSync(join(to, 'index.html'), 'utf8')));
  execFileSync('node', ['tools/build-sw.mjs', to]);
}
test('TEST-PWA-001/002/003 manifest, ikonok, viewport és mezőméret', async ({ page, request }) => {
  const m = await (await request.get('/manifest.webmanifest')).json();
  expect(m).toMatchObject({ name: 'Garage Pro', display: 'standalone', lang: 'hu' });
  for (const i of m.icons as { src: string }[])
    expect((await request.get(i.src)).headers()['content-type']).toBe('image/png');
  expect(m.shortcuts.map((s: { url: string }) => s.url)).toEqual(['/qr', '/?uj=targy', '/kereses?fokusz=1']);
  await page.goto('/');
  const v = await page.locator('meta[name=viewport]').getAttribute('content');
  expect(v).toContain('viewport-fit=cover');
  expect(v).not.toMatch(/user-scalable|maximum-scale/);
  const size = await page.getByLabel('E-mail-cím').evaluate((e) => parseFloat(getComputedStyle(e).fontSize));
  expect(size).toBeGreaterThanOrEqual(16);
});
test('TEST-PWA-007/009, TEST-QA-009 frissítés jóváhagyással, dirty űrlap, megmaradó outbox, eltűnt hash-elt modul', async ({
  browser,
}) => {
  const root = mkdtempSync(join(tmpdir(), 'gip-rel-'));
  cpSync('dist', join(root, 'live'), { recursive: true });
  release('dist', join(root, 'v2'), 'v2');
  const srv = spawn('node', ['tools/static-server.mjs'], {
    env: { ...process.env, PORT: '4199', DIST: join(root, 'live') },
    stdio: 'ignore',
  });
  try {
    await new Promise((r) => setTimeout(r, 800));
    const page = await (
      await browser.newContext({ baseURL: 'http://127.0.0.1:4199', locale: 'hu-HU' })
    ).newPage();
    await onboard(page);
    await page.waitForFunction(() => navigator.serviceWorker.controller !== null);
    // Új kiadás kerül a helyére, a régi hash-elt fájlok eltűnnek.
    rmSync(join(root, 'live'), { recursive: true });
    cpSync(join(root, 'v2'), join(root, 'live'), { recursive: true });
    await page.goto('/beallitasok'); // a régi shell a saját cache-éből továbbra is működik
    await expect(page.getByRole('heading', { name: 'Beállítások' })).toBeVisible();
    await expect(page.getByText('Új verzió érhető el.')).toBeVisible({ timeout: 30_000 });
    await page.route('**/rest/v1/rpc/apply_operations', (r) => r.abort());
    await addItem(page, 'Frissítés előtti', 1);
    await page.getByRole('button', { name: 'Hozzáadás', exact: true }).click();
    await page
      .getByRole('button', { name: /^Új tárgy/ })
      .last()
      .click();
    await page.getByRole('dialog').getByLabel('Név').fill('Félbehagyott');
    // Nyitott, módosított űrlapnál nem töltődik újra magától.
    await page.waitForTimeout(1500);
    await expect(page.getByRole('dialog').getByLabel('Név')).toHaveValue('Félbehagyott');
    await page.getByRole('dialog').getByRole('button', { name: 'Bezárás' }).click();
    await page.getByRole('alertdialog').getByRole('button', { name: 'Elvetés' }).click();
    await page.getByRole('button', { name: 'Frissítés', exact: true }).click();
    await expect(page.getByText('build: test-v2-99999999999999')).toBeVisible({ timeout: 30_000 });
    expect((await outbox(page)).length).toBeGreaterThan(0); // a függő művelet túlélte
    await page.unroute('**/rest/v1/rpc/apply_operations');
    await page.reload();
    await synced(page);
    await page.context().close();

    // Service worker nélküli régi lap: a hiányzó modul egyszer tölt újra, utána érthető hiba.
    const bare = await (
      await browser.newContext({ baseURL: 'http://127.0.0.1:4199', locale: 'hu-HU', serviceWorkers: 'block' })
    ).newPage();
    await bare.route('**/assets/classify-*.js', (r) => r.fulfill({ status: 404 }));
    await wipe();
    await onboard(bare);
    let loads = 0;
    bare.on('load', () => loads++);
    await bare.goto('/besorolas');
    await expect(bare.getByRole('alert')).toContainText('A helyben mentett adataid megvannak');
    expect(loads).toBe(2); // az eredeti betöltés + egyetlen helyreállítás
    await bare.context().close();
  } finally {
    srv.kill();
    rmSync(root, { recursive: true, force: true });
  }
});
test('TEST-PWA-008/010 offline előkészítés és diagnosztika érzékeny adat nélkül', async ({ page }) => {
  await onboard(page, 'Titkosnév');
  await addItem(page, 'Titkostárgy', 1);
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null);
  await page.goto('/beallitasok');
  await page.getByRole('button', { name: 'Offline előkészítés' }).click();
  await expect(page.getByText('Minden készen áll az offline használatra.')).toBeVisible();
  await page.goto('/diagnosztika');
  await expect(page.getByText('aktív', { exact: true })).toBeVisible();
  const text = await page.locator('main').innerText();
  expect(text).not.toMatch(/Titkos|example\.test/);
  expect(text).toContain('WebGL2');
});
test('TEST-PWA-011 telepítési útmutató iPhone-on, telepített módban rejtve; TEST-UX-011 kereshető súgó és újraindítható bemutató; TEST-PWA-005 paletta és nagy betű', async ({
  page,
}) => {
  await onboard(page);
  await page.goto('/beallitasok');
  await expect(page.getByText('Főképernyőhöz adás')).toBeVisible();
  await page.getByRole('button', { name: 'Forest Green' }).click();
  await page.getByRole('switch', { name: 'Nagy betűméret' }).click();
  await expect(page.locator('html')).toHaveAttribute('data-palette', 'forest');
  await expect(page.locator('html')).toHaveAttribute('data-large', 'true');
  await synced(page);
  await page.addInitScript(() => Object.defineProperty(navigator, 'standalone', { value: true }));
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Megjelenés' })).toBeVisible();
  await expect(page.locator('html')).toHaveAttribute('data-palette', 'forest'); // szinkronizált személyes beállítás
  await expect(page.getByRole('heading', { name: 'Telepítés' })).toHaveCount(0);
  await page.goto('/sugo');
  await page.getByLabel('Keresés a súgóban').fill('utkozes');
  await expect(page.getByText('Mi az ütközés?')).toBeVisible();
  await expect(page.getByText('QR-címkék nyomtatása')).toHaveCount(0);
  await page.getByRole('button', { name: 'Bemutató újra' }).click();
  await expect(page.getByRole('dialog', { name: 'Üdv a Garage Próban!' })).toBeVisible();
});
