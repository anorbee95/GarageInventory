import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { addItem, onboard, sql, wipe } from './helpers';

const PAGES = [
  '/',
  '/kereses',
  '/qr',
  '/tovabbi',
  '/dobozok',
  '/besorolas',
  '/attekintes',
  '/leltar',
  '/kiadott',
  '/cimkek',
  '/adatok',
  '/szerkeszto',
  '/beallitasok',
  '/diagnosztika',
  '/profil',
  '/tagok',
  '/szinkron',
  '/garazs-mod',
  '/sugo',
  '/adatvedelem',
];
test('TEST-PWA-012/QA-011 axe WCAG 2.2 AA minden oldalon, világos és sötét témában, vízszintes túlcsordulás nélkül', async ({
  page,
}) => {
  test.setTimeout(300_000);
  await wipe();
  await onboard(page);
  await page.goto('/adatok');
  await page.getByRole('button', { name: 'Demókészlet betöltése' }).click();
  await expect(page.getByText('Demókészlet betöltve')).toBeVisible();
  const id = (await sql<{ id: string }>("select id from public.locations where code = 'B1-P1'"))[0]!.id;
  const bad: string[] = [];
  for (const theme of ['Sötét', 'Világos']) {
    await page.goto('/beallitasok');
    await page.getByRole('button', { name: theme }).click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', theme === 'Sötét' ? 'dark' : 'light');
    await page.waitForTimeout(300);
    for (const p of [...PAGES, `/hely/${id}`]) {
      await page.goto(p);
      await page.locator('h1').first().waitFor({ state: 'attached' });
      await page.waitForTimeout(p === '/' ? 1200 : 250);
      const r = await new AxeBuilder({ page })
        .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
        .analyze();
      for (const v of r.violations)
        bad.push(
          `${theme} ${p}: ${v.id} – ${v.nodes
            .slice(0, 2)
            .map((n) => `${n.html.slice(0, 140)} | ${n.failureSummary?.split('\n')[1]?.trim().slice(0, 160)}`)
            .join(' || ')}`,
        );
      const over = await page.evaluate(() => {
        const m = document.querySelector('main')!;
        const text = [...m.querySelectorAll<HTMLElement>('button, h1, h2')].filter(
          (e) =>
            !e.closest('.no-scrollbar') &&
            e.scrollWidth > e.clientWidth + 1 &&
            getComputedStyle(e).overflow === 'visible',
        ).length;
        return Math.max(
          document.documentElement.scrollWidth - innerWidth,
          m.scrollWidth - m.clientWidth,
          text,
        );
      });
      if (over > 0) bad.push(`${theme} ${p}: vízszintes túlcsordulás ${over}px`);
    }
  }
  expect(bad).toEqual([]);
});
test('TEST-BASE-004 érintési célok legalább 44 px, TEST-PWA-004 fekvő nézet', async ({ page }) => {
  await wipe();
  await onboard(page);
  await addItem(page, 'Kalapács', 1);
  const small: string[] = [];
  for (const p of ['/', '/kereses', '/tovabbi', '/beallitasok', '/besorolas']) {
    await page.goto(p);
    await page.locator('h1').first().waitFor({ state: 'attached' });
    await page.waitForTimeout(500);
    small.push(
      ...(await page.evaluate(
        (path) =>
          [
            ...document.querySelectorAll<HTMLElement>(
              'main button, nav a, nav button, header button, header a',
            ),
          ].flatMap((e) => {
            const r = e.getBoundingClientRect();
            if (!r.width || e.closest('svg')) return [];
            const pad = e.getAttribute('role') === 'switch' ? 12 : 0; // láthatatlan kiterjesztett érintési felület
            return r.height + pad < 43.5 || r.width < 43.5
              ? [
                  `${path} ${e.getAttribute('aria-label') ?? e.textContent?.slice(0, 30)} ${Math.round(r.width)}×${Math.round(r.height)}`,
                ]
              : [];
          }),
        p,
      )),
    );
  }
  expect(small).toEqual([]);
  await page.setViewportSize({ width: 932, height: 430 });
  await page.goto('/');
  await expect(page.getByTestId('garage-3d').locator('canvas')).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});
test('TEST-3D-006/007/012/016 állvány és polc kiválasztása, nézetváltás, kontextusvesztés utáni 2D', async ({
  page,
}) => {
  await wipe();
  await onboard(page);
  await addItem(page, 'Kulcs', 2, 'J2-P3');
  await page.goto('/kereses');
  await page
    .getByRole('listitem')
    .getByRole('button', { name: /^Kulcs/ })
    .first()
    .click();
  await page.getByRole('button', { name: 'Megmutatás a garázsban' }).click();
  await expect(page.getByRole('dialog', { name: '3. polc · J2-P3' })).toBeVisible();
  await page.getByRole('button', { name: 'Útvonal' }).click();
  await expect(page.getByRole('button', { name: 'Útvonal elrejtése' })).toBeVisible();
  await page.goto('/');
  await page.getByRole('button', { name: '2D', exact: true }).click();
  await page.getByRole('button', { name: /^J2 Jobb 2, 1\/5/ }).click();
  await expect(page.getByRole('dialog', { name: 'Jobb 2 · J2' })).toBeVisible();
  await page.getByRole('dialog').getByRole('button', { name: 'Bezárás' }).click();
  await page.getByRole('button', { name: '3D', exact: true }).click();
  const canvas = page.getByTestId('garage-3d').locator('canvas');
  await expect(canvas).toBeVisible();
  await page.waitForTimeout(800);
  for (let i = 0; i < 2; i++) {
    await canvas
      .evaluate(async (c: HTMLCanvasElement) => {
        const ext = c.getContext('webgl2')!.getExtension('WEBGL_lose_context')!;
        ext.loseContext();
        await new Promise((r) => setTimeout(r, 200));
        ext.restoreContext();
        await new Promise((r) => setTimeout(r, 200));
      })
      .catch(() => {});
  }
  await expect(page.getByRole('group', { name: /^Alaprajz/ })).toBeVisible();
});
