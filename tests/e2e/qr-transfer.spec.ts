import { expect, test } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { addItem, onboard, sql, synced, wipe } from './helpers';

test.beforeEach(wipe);
test('TEST-QR-001/002/005/008/009 címke PNG letöltése, beolvasása képből, törölt és idegen kód', async ({
  page,
}) => {
  await onboard(page);
  await addItem(page, 'Polcos tárgy', 3);
  await synced(page);
  const id = (await sql<{ id: string }>("select id from public.locations where code = 'B1-P1'"))[0]!.id;
  await page.goto(`/cimkek?hely=${id}`);
  for (const size of ['50×30', '30×30']) {
    await page.goto(`/cimkek?hely=${id}`);
    await page.getByRole('button', { name: size }).click();
    const [dl] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('button', { name: 'PNG' }).click(),
    ]);
    const png = readFileSync(await dl.path());
    await page.goto('/qr');
    await page
      .getByLabel('QR-kód beolvasása képből')
      .setInputFiles({ name: 'c.png', mimeType: 'image/png', buffer: png });
    const sheet = page.getByRole('dialog', { name: '1. polc · B1-P1' });
    await expect(sheet.getByRole('button', { name: /^Polcos tárgy/ }).first()).toBeVisible();
    await expect(page.getByRole('button', { name: 'Új beolvasás', includeHidden: true })).toBeVisible(); // a kamera leállt
  }
  // Mélyhivatkozás a telefon kamerájából.
  await page.goto(`/q/${id}`);
  await expect(page).toHaveURL(new RegExp(`/hely/${id}`));
  await page.goto('/q/00000000-0000-4000-8000-000000000000');
  await expect(page.getByRole('heading', { name: 'Ez a hely nem található' })).toBeVisible();
  // Kézi azonosító.
  await page.goto('/qr');
  await page.getByRole('button', { name: 'Kézi' }).click();
  await page.getByLabel('Azonosító').fill('nincs-ilyen');
  await page.getByRole('button', { name: 'Keresés', exact: true }).click();
  await expect(page.getByRole('alert').filter({ hasText: 'Nincs ilyen azonosító' })).toBeVisible();
});
test('TEST-QR-005/006 PDF valós méretek: címkeoldal és A4 ív', async ({ page }) => {
  await onboard(page);
  await page.goto('/cimkek');
  await page.getByRole('button', { name: 'Teljes garázs' }).click();
  const pdf = async () => {
    const [dl] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('button', { name: /^PDF/ }).click(),
    ]);
    const { PDFDocument } = await import('pdf-lib');
    return PDFDocument.load(readFileSync(await dl.path()));
  };
  const a4 = await pdf();
  expect(a4.getPageCount()).toBe(2); // 42 címke, 3 × 8 fér egy lapra
  expect(a4.getPage(0).getWidth()).toBeCloseTo((210 * 72) / 25.4, 1);
  await page.getByRole('button', { name: 'Címkénként egy oldal' }).click();
  const single = await pdf();
  expect(single.getPageCount()).toBe(42);
  expect(single.getPage(0).getWidth()).toBeCloseTo((50 * 72) / 25.4, 1);
  expect(single.getPage(0).getHeight()).toBeCloseTo((30 * 72) / 25.4, 1);
});
test('TEST-QR-010 két azonosítós mozgatás', async ({ page }) => {
  await onboard(page);
  await addItem(page, 'Tipli', 20);
  await page.goto('/qr');
  await page.getByRole('button', { name: 'Mozgatás' }).click();
  for (const code of ['B1-P1', 'J3-P2']) {
    await page.getByRole('button', { name: 'Kézi' }).click();
    await page.getByLabel('Azonosító').fill(code);
    await page.getByRole('button', { name: 'Keresés', exact: true }).click();
  }
  const d = page.getByRole('dialog', { name: 'Mit viszünk át?' });
  await d.getByLabel('Tipli', { exact: true }).fill('15');
  await d.getByRole('button', { name: '1 tárgy áthelyezése' }).click();
  await synced(page);
  expect(
    await sql(
      'select l.code, s.quantity from public.inventory_stock s join public.locations l on l.id = s.location_id order by 1',
    ),
  ).toEqual([
    { code: 'B1-P1', quantity: 5 },
    { code: 'J3-P2', quantity: 15 },
  ]);
});
test('TEST-QR-011 sorozatos beolvasás pakoláshoz', async ({ page }) => {
  await onboard(page);
  await addItem(page, 'Új doboz csavar', 6, 'VAR');
  await page.goto('/qr');
  await page.getByRole('button', { name: 'Sorozat' }).click();
  await page.getByRole('switch', { name: /^Pakolás/ }).click();
  await page.getByRole('button', { name: 'Kézi' }).click();
  for (const [code, n] of [
    ['B1-P1', '2'],
    ['B2-P4', '4'],
  ] as const) {
    await page.getByLabel('Azonosító').fill(code);
    await page.getByRole('button', { name: 'Keresés', exact: true }).click();
    const d = page.getByRole('dialog', { name: 'Mit viszünk át?' });
    await d.getByLabel('Új doboz csavar', { exact: true }).fill(n);
    await d.getByRole('button', { name: '1 tárgy áthelyezése' }).click();
    await expect(d).toBeHidden();
  }
  await synced(page);
  expect(
    await sql(
      'select l.code, s.quantity from public.inventory_stock s join public.locations l on l.id = s.location_id order by 1',
    ),
  ).toEqual([
    { code: 'B1-P1', quantity: 2 },
    { code: 'B2-P4', quantity: 4 },
  ]);
});
test('TEST-ADV-009..013 import hibajavítással, export képletvédelemmel és visszaolvasással', async ({
  page,
}) => {
  await onboard(page);
  await addItem(page, 'Meglévő csavar', 10);
  await page.goto('/adatok');
  const csv =
    '\uFEFFMegnevezés;db;Helykód;Kategória;Címkék\r\nMeglévő csavar;5;B1-P1;;\r\n=1+1;2;J1-P1;Szerszámok;új címke\r\nRossz sor;két;Sehol;;\r\n;1;B1-P2;;\r\n';
  await page
    .getByLabel('CSV vagy Excel fájl kiválasztása')
    .setInputFiles({ name: 'keszlet.csv', mimeType: 'text/csv', buffer: Buffer.from(csv) });
  await page.getByRole('button', { name: 'Előnézet' }).click();
  await expect(page.getByText('2 hibás')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Előbb javítsd a hibás sorokat' })).toBeDisabled();
  await page.getByLabel('4. sor: darab').fill('7');
  await page.getByRole('button', { name: /Legyen mind itt/ }).click();
  await page.getByRole('dialog').getByLabel('Hely keresése').fill('B3-P1');
  await page.getByRole('dialog').getByRole('listitem').getByRole('button').first().click();
  await page.getByLabel('Művelet').last().selectOption('skip');
  await page.getByRole('button', { name: '3 sor importálása' }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Importálás' }).click();
  await expect(page.getByText('3 sor importálva')).toBeVisible();
  await synced(page);
  expect(
    await sql(
      'select i.name, s.quantity from public.inventory_stock s join public.items i on i.id = s.item_id order by 1',
    ),
  ).toEqual(
    expect.arrayContaining([
      { name: 'Meglévő csavar', quantity: 15 },
      { name: '=1+1', quantity: 2 },
      { name: 'Rossz sor', quantity: 7 },
    ]),
  );
  const [c] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'CSV', exact: true }).click(),
  ]);
  const text = readFileSync(await c.path(), 'utf8');
  expect(text.startsWith('\uFEFFNév;Darab;Hely')).toBe(true);
  expect(text).toContain("\r\n'=1+1;2;");
  const [x] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: /^Excel \(/ }).click(),
  ]);
  const { readSheet } = await import('read-excel-file/node');
  const rows = await readSheet(readFileSync(await x.path()));
  expect(rows.map((r) => r[0])).toContain("'=1+1");
  expect(rows.find((r) => r[0] === 'Meglévő csavar')![1]).toBe(15);
});
