import { expect, test } from '@playwright/test';
import { onboard, sql, synced, wipe } from './helpers';

test('TEST-LAY-005..011 szerkesztő: húzás rácsra, átfedés tiltása, visszavonás, másolat, mentés; oldalsáv és grafikon', async ({
  page,
}) => {
  await wipe();
  await onboard(page);
  await page.goto('/adatok');
  await page.getByRole('button', { name: 'Demókészlet betöltése' }).click();
  await expect(page.getByText('Demókészlet betöltve')).toBeVisible();
  await page.getByRole('button', { name: 'Oldalsáv összecsukása' }).click();
  await page.getByRole('link', { name: 'Áttekintés' }).click();
  await page.getByRole('button', { name: /^Szerszámok: 3 tárgytípus/ }).click();
  await expect(page.getByText('Kalapács')).toBeVisible();
  await page.goto('/szerkeszto');
  const save = page.getByRole('button', { name: 'Mentés' });
  await expect(save).toBeDisabled();
  await page.getByRole('button', { name: 'B3 Bal 3' }).click();
  await page.getByLabel('Fentről (cm)').fill('250');
  await page.getByLabel('Fentről (cm)').press('Enter');
  await expect(page.getByRole('alert')).toContainText('Két objektum átfedi egymást.');
  await expect(save).toBeDisabled();
  await page.getByRole('button', { name: 'Visszavonás' }).click();
  await expect(page.getByLabel('Fentről (cm)')).toHaveValue('310');
  // Húzás: B3 jobbra, 5 cm-es rácsra igazodik.
  const box = (await page.getByRole('button', { name: 'B3 Bal 3' }).boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2 + 33, box.y + box.height / 2, { steps: 6 });
  await page.mouse.up();
  const x = Number(await page.getByLabel('Balról (cm)').inputValue());
  expect(x).toBeGreaterThan(0);
  expect(x % 5).toBe(0);
  await page.getByRole('button', { name: 'Mégis' }).isDisabled();
  await page.getByRole('button', { name: 'Visszavonás' }).click(); // a teljes húzás egy lépés
  await expect(page.getByLabel('Balról (cm)')).toHaveValue('0');
  await page.getByRole('button', { name: 'Mégis' }).click();
  // Foglalt állvány nem törölhető.
  await page.getByRole('button', { name: 'B1 Bal 1' }).click();
  await page.getByRole('button', { name: 'Törlés', exact: true }).click();
  await expect(page.getByText('nem üres, ezért nem törölhető')).toBeVisible();
  // Szélesebb szoba, üres másolat, polcszám.
  await page.getByLabel('Szélesség (cm)').last().fill('400');
  await page.getByLabel('Szélesség (cm)').last().press('Enter');
  await page.getByRole('button', { name: 'Üres másolat' }).click();
  await page.getByLabel('Polcok száma').selectOption('3');
  await page.getByRole('button', { name: '3D előnézet' }).click();
  await expect(page.getByTestId('garage-3d').locator('canvas')).toBeVisible();
  await save.click();
  await synced(page);
  expect(
    await sql(
      "select g.room_width_mm, g.layout_version, (select count(*)::int from public.shelves s join public.locations r on r.id = s.rack_id where r.code = 'B4') as shelves from public.garages g",
    ),
  ).toEqual([{ room_width_mm: 4000, layout_version: 3, shelves: 3 }]);
});
test('TEST-3D-012, TEST-PWA-004 átméretezhető panel, tárgy húzása 3D polcra, billentyűzet; TEST-QA-011 vizuális regresszió', async ({
  page,
}) => {
  await wipe();
  await onboard(page);
  await page.goto('/adatok');
  await page.getByRole('button', { name: 'Demókészlet betöltése' }).click();
  await expect(page.getByText('Demókészlet betöltve')).toBeVisible();
  await page.goto('/');
  const sep = page.getByRole('separator', { name: 'Panel szélessége' });
  await sep.focus();
  await page.keyboard.press('ArrowLeft');
  await expect(sep).toHaveAttribute('aria-valuenow', '360');
  await page.waitForTimeout(2500);
  const view = page.getByTestId('garage-3d');
  await expect(view).toHaveScreenshot('garazs-3d.png', { maxDiffPixelRatio: 0.03, animations: 'disabled' });
  await page.getByRole('complementary', { name: 'Tárgyak' }).getByLabel('Szűrés a panelen').fill('kalapács');
  const row = page.getByRole('complementary', { name: 'Tárgyak' }).getByRole('listitem').first();
  const b = (await view.boundingBox())!;
  let hit = false;
  // A jelenet közepe körül több ponton próbálkozik, amíg egy polc a kurzor alá esik.
  for (const [fx, fy] of [
    [0.42, 0.45],
    [0.6, 0.6],
    [0.55, 0.7],
    [0.4, 0.55],
    [0.65, 0.5],
  ] as const) {
    await row
      .locator('[draggable=true]')
      .dragTo(view.locator('canvas'), { targetPosition: { x: b.width * fx, y: b.height * fy } });
    if ((hit = await page.getByRole('dialog', { name: 'Mozgatás: Kalapács' }).isVisible())) break;
  }
  expect(hit).toBe(true);
  await page.getByRole('dialog').getByRole('button', { name: '1 db áthelyezése' }).click();
  await synced(page);
  expect(
    await sql(
      "select kind::text from public.item_history where item_name = 'Kalapács' order by at desc limit 1",
    ),
  ).toEqual([{ kind: 'moved' }]);
  await page.getByRole('button', { name: '2D', exact: true }).click();
  await expect(page.getByRole('group', { name: /^Alaprajz/ })).toHaveScreenshot('alaprajz.png', {
    maxDiffPixelRatio: 0.01,
  });
});
