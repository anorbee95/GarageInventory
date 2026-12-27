import { expect, test } from '@playwright/test';
import { addItem, invite, onboard, outbox, sql, synced, wipe } from './helpers';

const stock = (name: string) =>
  sql<{ quantity: number; code: string }>(
    'select s.quantity, l.code from public.inventory_stock s join public.items i on i.id = s.item_id join public.locations l on l.id = s.location_id where i.name = $1 order by l.code',
    [name],
  );
test.beforeEach(wipe);

test('TEST-QA-003 teljes készletfolyamat: felvétel, módosítás, mozgatás, kölcsön, archiválás, törlés', async ({
  page,
}) => {
  await onboard(page);
  await addItem(page, 'Csavarhúzó', 5);
  await page.goto('/kereses');
  await page.getByLabel('Keresés a készletben').fill('csavarhuzo'); // ékezet nélkül
  await page.getByRole('button', { name: /Csavarhúzó: eggyel több/ }).click();
  await page.getByRole('button', { name: 'Visszavonás' }).click();
  await page.getByRole('button', { name: /Csavarhúzó: eggyel kevesebb/ }).click();
  await synced(page);
  expect(await stock('Csavarhúzó')).toEqual([{ quantity: 4, code: 'B1-P1' }]);

  await page
    .getByRole('listitem')
    .getByRole('button', { name: /^Csavarhúzó/ })
    .first()
    .click();
  await expect(page.getByRole('heading', { name: 'Csavarhúzó' })).toBeVisible();
  await page.getByRole('button', { name: 'Mozgatás', exact: true }).click();
  let d = page.getByRole('dialog', { name: /Mozgatás/ });
  await d.getByRole('button', { name: 'Hova' }).click();
  await page.getByRole('dialog', { name: 'Hova' }).getByLabel('Hely keresése').fill('J2-P3');
  await page.getByRole('dialog', { name: 'Hova' }).getByRole('listitem').getByRole('button').first().click();
  await d.getByLabel('Mennyit', { exact: true }).fill('3');
  await expect(d.getByText('→')).toHaveCount(2);
  await d.getByRole('button', { name: '3 db áthelyezése' }).click();
  await synced(page);
  expect(await stock('Csavarhúzó')).toEqual([
    { quantity: 1, code: 'B1-P1' },
    { quantity: 3, code: 'J2-P3' },
  ]);

  await page.getByRole('button', { name: 'Kiadás', exact: true }).click();
  d = page.getByRole('dialog', { name: 'Csavarhúzó' });
  await expect(d.getByRole('button', { name: 'Mentés' })).toBeDisabled(); // kölcsönhöz név kell
  await d.getByLabel('Kinek').fill('Szomszéd Béla');
  await d.getByRole('button', { name: 'Mentés' }).click();
  await expect(page.getByText('3 db elérhető')).toBeVisible();
  await expect(page.getByText('Összesen 4 db, ebből 1 kiadva')).toBeVisible();

  // Kölcsönadott tárgy nem törölhető.
  await page.getByRole('button', { name: 'További műveletek' }).click();
  await page.getByRole('button', { name: 'Végleges törlés' }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Végleges törlés' }).click();
  await expect(page.getByText('előbb vedd vissza')).toBeVisible();

  await page.getByRole('button', { name: 'Vissza', exact: true }).click();
  await page
    .getByRole('dialog', { name: 'Visszavétel' })
    .getByRole('button', { name: '1 db visszavétele' })
    .click();
  await expect(page.getByText('4 db elérhető')).toBeVisible();
  await expect(page.getByRole('list').filter({ hasText: 'Visszavéve (Kölcsönben)' })).toBeVisible();

  await page.getByRole('button', { name: 'További műveletek' }).click();
  await page.getByRole('button', { name: 'Végleges törlés' }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Végleges törlés' }).click();
  await synced(page);
  expect(await sql("select kind, item_name from public.item_history where item_name = 'Csavarhúzó'")).toEqual(
    [{ kind: 'deleted', item_name: 'Csavarhúzó' }],
  );
});

test('TEST-INV-006/008 doboz létrehozása, tartalommal mozgatása, foglalt törlés tiltása, üres másolat', async ({
  page,
}) => {
  await onboard(page);
  await page.getByRole('button', { name: 'Új doboz' }).click();
  const d = page.getByRole('dialog', { name: 'Új doboz' });
  await expect(d.getByLabel('Azonosító')).toHaveValue('D001');
  await d.getByLabel('Név').fill('Kábeles doboz');
  await d.getByRole('button', { name: 'Hol van?' }).click();
  await page.getByRole('dialog', { name: 'Hol van?' }).getByLabel('Hely keresése').fill('B2-P2');
  await page
    .getByRole('dialog', { name: 'Hol van?' })
    .getByRole('listitem')
    .getByRole('button')
    .first()
    .click();
  await d.getByRole('button', { name: 'Mentés' }).click();
  await addItem(page, 'HDMI kábel', 4, 'D001');
  await page.goto('/dobozok');
  await page.getByRole('button', { name: /Kábeles doboz/ }).click();
  await page.getByRole('button', { name: 'Törlés' }).click();
  await expect(page.getByText('Foglalt doboz nem törölhető')).toBeVisible();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Rendben' }).click();
  await page.getByRole('button', { name: 'Mozgatás', exact: true }).click();
  const m = page.getByRole('dialog', { name: /Mozgatás: Kábeles/ });
  await m.getByRole('button', { name: 'Hova' }).click();
  await page.getByRole('dialog', { name: 'Hova' }).getByLabel('Hely keresése').fill('J4-P5');
  await page.getByRole('dialog', { name: 'Hova' }).getByRole('listitem').getByRole('button').first().click();
  await m.getByRole('button', { name: 'Doboz áthelyezése' }).click();
  await synced(page);
  expect(
    await sql(
      "select p.code from public.locations l join public.locations p on p.id = l.parent_id where l.code = 'D001'",
    ),
  ).toEqual([{ code: 'J4-P5' }]);
  expect(await stock('HDMI kábel')).toEqual([{ quantity: 4, code: 'D001' }]);
  await page.getByRole('button', { name: 'Üres másolat' }).click();
  await page
    .getByRole('dialog', { name: 'Üres doboz másolása' })
    .getByRole('button', { name: 'Mentés' })
    .click();
  await synced(page);
  expect(await sql("select code from public.locations where kind = 'container' order by code")).toEqual([
    { code: 'D001' },
    { code: 'D002' },
  ]);
});

test('TEST-QA-004 offline: felvétel, újraindítás repülő módban, visszakapcsoláskor pontosan egyszeri szinkron', async ({
  page,
  context,
}) => {
  await onboard(page);
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null);
  await synced(page); // a bevezető műveletei már ne számítsanak bele
  await context.setOffline(true);
  await addItem(page, 'Offline kalapács', 2);
  await page.goto('/kereses?q=kalap%C3%A1cs'); // teljes újratöltés hálózat nélkül
  await expect(page.getByRole('button', { name: /^Offline kalapács/ }).first()).toBeVisible();
  const plus = page.getByRole('button', { name: /Offline kalapács: eggyel több/ });
  await plus.click();
  await expect(plus.locator('xpath=preceding-sibling::*[1]')).toHaveText(/^3/); // a mentés után vált
  await expect(
    page.getByRole('button', { name: /Szinkron állapota: Helyben mentve: \d/ }), // az utolsó hely és kategória is művelet
  ).toBeVisible();
  await page.goto('/leltar'); // lusta modul is cache-ből
  await expect(page.getByRole('heading', { name: 'Leltár' })).toBeVisible();
  await page.goto('/');
  await expect(page.getByTestId('garage-3d').locator('canvas')).toBeVisible(); // 3D offline
  expect(await stock('Offline kalapács')).toEqual([]);
  await context.setOffline(false);
  await synced(page);
  expect(await stock('Offline kalapács')).toEqual([{ quantity: 3, code: 'B1-P1' }]);
  expect(
    await sql("select count(*)::int as n from public.item_history where item_name = 'Offline kalapács'"),
  ).toEqual([{ n: 2 }]);
});

test('TEST-SYNC-014 két felhasználó ütközése és megoldása a felületen', async ({ page, browser }) => {
  await onboard(page);
  await addItem(page, 'Facsavar', 10);
  await synced(page);
  const other = await invite(browser, page, 'bela@example.test', 'editor', 'Béla');
  const id = (await sql<{ id: string }>("select id from public.items where name = 'Facsavar'"))[0]!.id;
  await page.goto(`/targy/${id}`);
  await other.goto(`/targy/${id}`);
  await expect(other.getByText('10 db elérhető')).toBeVisible();
  await page.context().setOffline(true);
  await page.getByRole('button', { name: 'Kivétel: 5 db' }).click();
  await page.getByRole('button', { name: 'Kivétel: 1 db' }).click();
  await other.getByRole('button', { name: 'Kivétel: 5 db' }).click();
  await other.getByRole('button', { name: 'Kivétel: 1 db' }).click();
  await synced(other);
  await page.context().setOffline(false);
  await expect.poll(() => outbox(page)).toEqual(['conflict:insufficient_stock', 'blocked:dependency_failed']);
  await expect(page.getByText('4 db elérhető')).toBeVisible();
  await page.getByRole('button', { name: /1 ütközés|2 ütközés/ }).click();
  await expect(page.getByText('Kértél: 5 db, elérhető: 4 db')).toBeVisible();
  await page.getByLabel('Új mennyiség', { exact: true }).fill('3');
  await page.getByRole('button', { name: 'A sajátom legyen' }).click();
  await synced(page);
  expect(await stock('Facsavar')).toEqual([{ quantity: 0, code: 'B1-P1' }]);
  await other.context().close();
});

test('TEST-AUTH-006/QA-006 megtekintő felülete és visszavont hozzáférés', async ({ page, browser }) => {
  await onboard(page);
  await addItem(page, 'Fúró', 1);
  await synced(page);
  const viewer = await invite(browser, page, 'vera@example.test', 'viewer', 'Vera');
  await expect(viewer.getByRole('button', { name: 'Hozzáadás', exact: true })).toBeDisabled();
  await viewer.goto('/kereses');
  await expect(viewer.getByRole('button', { name: /^Fúró/ }).first()).toBeVisible();
  await expect(viewer.getByRole('button', { name: /eggyel több/ })).toHaveCount(0);
  await viewer.goto('/szerkeszto');
  await expect(viewer.getByText('csak tulajdonos vagy szerkesztő')).toBeVisible();
  await viewer.goto('/adatok');
  await expect(viewer.getByText('csak tulajdonos vagy szerkesztő exportálhatja')).toBeVisible();
  await expect(viewer.getByRole('button', { name: /Excel|CSV/ })).toHaveCount(0);
  await page.goto('/tagok');
  await page.getByRole('button', { name: 'Eltávolítás' }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Eltávolítás' }).click();
  await expect(page.getByText('Tag eltávolítva')).toBeVisible();
  await viewer.reload();
  await expect(viewer.getByText('Megszűnt a hozzáférésed')).toBeVisible();
  expect(
    await viewer.evaluate(
      async () => (await indexedDB.databases()).filter((d) => d.name?.startsWith('gip-data-')).length,
    ),
  ).toBe(0);
  await viewer.context().close();
});

test('TEST-ADV-006/007/008 leltár: számolás, talált tárgy, félbehagyás, lezárás', async ({ page }) => {
  await onboard(page);
  await addItem(page, 'Izzó', 6);
  await addItem(page, 'Ecset', 2);
  await page.goto('/leltar');
  await page.getByRole('button', { name: 'Új leltár' }).click();
  await page.getByRole('button', { name: /Indítás: 2 tétel/ }).click();
  await page.getByRole('button', { name: 'Ecset: egyezik' }).click();
  await expect(page.getByText('1 / 2 tétel megszámolva')).toBeVisible();
  await page.reload(); // ami már látszott, az félbehagyás után is megvan
  await expect(page.getByText('1 / 2 tétel megszámolva')).toBeVisible();
  await page.getByRole('button', { name: 'Izzó: más darabszám' }).click();
  await page.getByLabel('Izzó megszámolva', { exact: true }).fill('4');
  await page.getByRole('button', { name: 'Itt talált új tárgy' }).click();
  const d = page.getByRole('dialog', { name: 'Új tárgy' });
  await d.getByLabel('Név').fill('Elveszett csavarkulcs');
  await d.getByRole('button', { name: 'Mentés' }).click();
  await page.getByRole('button', { name: 'Áttekintés és lezárás' }).click();
  await page.getByRole('button', { name: /Lezárás és 2 korrekció/ }).click();
  await synced(page);
  expect(await stock('Izzó')).toEqual([{ quantity: 4, code: 'B1-P1' }]);
  expect(await stock('Elveszett csavarkulcs')).toEqual([{ quantity: 1, code: 'B1-P1' }]);
  expect(await sql('select status, summary from public.stocktakes')).toEqual([
    { status: 'finished', summary: { matching: 1, corrected: 2, surplus: 1, shortage: 2, uncounted: 0 } },
  ]);
});

test('TEST-UX-009 tömeges művelet megerősítéssel, TEST-UX-012 nem mentett űrlap védelme', async ({
  page,
}) => {
  await onboard(page);
  await page.goto('/adatok');
  await page.getByRole('button', { name: 'Demókészlet betöltése' }).click();
  await expect(page.getByText('Demókészlet betöltve')).toBeVisible();
  await page.goto('/kereses?q=k%C3%A1bel');
  await page.getByRole('button', { name: 'Kijelölés' }).click();
  await page.getByRole('button', { name: 'Mind', exact: true }).click();
  await page.getByRole('toolbar').getByRole('button', { name: 'Archiválás' }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Archiválás' }).click();
  await synced(page);
  expect(
    (
      await sql<{ n: number }>('select count(*)::int as n from public.items where archived_at is not null')
    )[0]!.n,
  ).toBeGreaterThan(0);
  await page.goto('/adatok');
  await page.getByRole('button', { name: /Demókészlet törlése/ }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Törlés' }).click();
  await synced(page);
  expect(
    await sql(
      "select (select count(*)::int from public.items) as items, (select count(*)::int from public.locations where kind = 'container') as boxes",
    ),
  ).toEqual([{ items: 0, boxes: 0 }]);
  await page.getByRole('button', { name: 'Hozzáadás', exact: true }).click();
  await page
    .getByRole('button', { name: /^Új tárgy/ })
    .last()
    .click();
  const d = page.getByRole('dialog', { name: 'Új tárgy' });
  await d.getByLabel('Név').fill('Félkész');
  await d.getByRole('button', { name: 'Bezárás' }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Mégse' }).click();
  await expect(d.getByLabel('Név')).toHaveValue('Félkész');
});
