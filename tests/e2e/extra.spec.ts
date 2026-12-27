import { execFileSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium, expect, test } from '@playwright/test';
import { addItem, login, onboard, OWNER, profile, sql, synced, wipe } from './helpers';

const PNG = join(tmpdir(), 'gip-qr.png');
const VIDEO = join(tmpdir(), 'gip-qr.y4m');

test.beforeEach(wipe);
test('TEST-3D-004/005 egyujjas forgatás, kétujjas nagyítás és pásztázás, visszaállítás, megőrzött kamera', async ({
  page,
}) => {
  await onboard(page);
  const canvas = page.getByTestId('garage-3d').locator('canvas');
  await expect(canvas).toBeVisible();
  await page.waitForTimeout(1200);
  const b = (await canvas.boundingBox())!;
  const [cx, cy] = [b.x + b.width / 2, b.y + b.height / 2];
  const cdp = await page.context().newCDPSession(page);
  type P = { x: number; y: number; id: number };
  const swipe = async (from: P[], to: P[]) => {
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: from });
    for (let i = 1; i <= 8; i++) {
      await cdp.send('Input.dispatchTouchEvent', {
        type: 'touchMove',
        touchPoints: from.map((p, n) => ({
          id: p.id,
          x: p.x + ((to[n]!.x - p.x) * i) / 8,
          y: p.y + ((to[n]!.y - p.y) * i) / 8,
        })),
      });
      await page.waitForTimeout(20);
    }
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await page.waitForTimeout(150);
    return page.evaluate(
      () =>
        (
          JSON.parse(localStorage.getItem('gip.device.camera')!) as {
            pose: { position: number[]; target: number[] };
          }
        ).pose,
    );
  };
  const dist = (p: { position: number[]; target: number[] }) =>
    Math.hypot(...p.position.map((x, i) => x - p.target[i]!));
  const rot = await swipe([{ id: 1, x: cx - 60, y: cy }], [{ id: 1, x: cx + 60, y: cy }]);
  const scroll = await page.evaluate(() => document.querySelector('main')!.scrollTop + scrollY);
  expect(scroll).toBe(0); // forgatás közben nem görög az oldal
  const rot2 = await swipe([{ id: 1, x: cx - 60, y: cy }], [{ id: 1, x: cx + 60, y: cy }]);
  expect(rot2.target).toEqual(rot.target);
  expect(dist(rot2)).toBeCloseTo(dist(rot), 2);
  expect(Math.abs(rot2.position[0]! - rot.position[0]!)).toBeGreaterThan(0.5);
  const zoom = await swipe(
    [
      { id: 1, x: cx - 30, y: cy },
      { id: 2, x: cx + 30, y: cy },
    ],
    [
      { id: 1, x: cx - 90, y: cy },
      { id: 2, x: cx + 90, y: cy },
    ],
  );
  expect(dist(zoom)).toBeLessThan(dist(rot2) * 0.8);
  const pan = await swipe(
    [
      { id: 1, x: cx - 30, y: cy },
      { id: 2, x: cx + 30, y: cy },
    ],
    [
      { id: 1, x: cx - 30, y: cy + 60 },
      { id: 2, x: cx + 30, y: cy + 60 },
    ],
  );
  expect(pan.target).not.toEqual(zoom.target);
  await page.reload();
  await expect(canvas).toBeVisible();
  await page.waitForTimeout(800);
  await page.getByRole('button', { name: 'Kamera alaphelyzetbe' }).click();
  await page.waitForTimeout(900);
  const after = await swipe([{ id: 1, x: cx, y: cy }], [{ id: 1, x: cx + 4, y: cy }]);
  expect(dist(after)).toBeGreaterThan(dist(zoom) * 1.2);
});
test('TEST-QR-007 élő kamerakép felismerése, a kamera leáll találat után', async () => {
  const id0 = '9b2f6d2e-4a55-4d0e-8f7c-3a1b2c3d4e5f';
  const { default: QR } = await import('qrcode');
  // Valós címke tartalma, enyhén elforgatva, szürke háttéren: ezt „látja” a kamera.
  const prep = async (url: string, file: string) => {
    const png = await QR.toBuffer(url, { errorCorrectionLevel: 'M', width: 260, margin: 4 });
    writeFileSync(PNG, png);
    execFileSync('ffmpeg', [
      '-y',
      '-loglevel',
      'error',
      '-f',
      'lavfi',
      '-i',
      'color=c=0x808890:s=640x480:r=10:d=2',
      '-i',
      PNG,
      '-filter_complex',
      '[1]rotate=0.12:c=0x808890:ow=320:oh=320[q];[0][q]overlay=160:80',
      '-pix_fmt',
      'yuv420p',
      file,
    ]);
  };
  await prep(`http://regi-domain.example/q/${id0}`, VIDEO);
  const b = await chromium.launch({
    ...(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {}),
    args: [
      '--use-fake-ui-for-media-stream',
      '--use-fake-device-for-media-stream',
      `--use-file-for-fake-video-capture=${VIDEO}`,
      '--enable-unsafe-swiftshader',
    ],
  });
  const page = await (
    await b.newContext({
      baseURL: 'http://127.0.0.1:4173',
      locale: 'hu-HU',
      permissions: ['camera'],
      viewport: { width: 430, height: 900 },
    })
  ).newPage();
  await onboard(page);
  // A videóban lévő azonosítóval hozunk létre dobozt.
  await sql(
    `select private.apply_op((select id from public.garages), (select user_id from public.garage_members), 'container.create', jsonb_build_object('id', $1::text, 'parent_id', (select id from public.locations where code = 'B1-P1'), 'name', 'Kamerás doboz', 'code', 'K1'))`,
    [id0],
  );
  await page.goto('/');
  await synced(page);
  await page.goto('/qr');
  await expect(page.getByRole('dialog', { name: 'Kamerás doboz · K1' })).toBeVisible({ timeout: 20_000 });
  expect(
    await page.evaluate(() =>
      (document.querySelector('video')!.srcObject as MediaStream)
        .getTracks()
        .every((t) => t.readyState === 'ended'),
    ),
  ).toBe(true);
  await b.close();
});
test('TEST-INV-009/010/011 alkategória, ikonkereső, címke, kategóriafüggő mező, törlés átsorolással', async ({
  page,
}) => {
  await onboard(page);
  await page.goto('/besorolas');
  await page.getByRole('button', { name: 'Új', exact: true }).click();
  let d = page.getByRole('dialog', { name: 'Új elem' });
  await d.getByLabel('Név').fill('Kéziszerszám');
  await d.getByLabel('Főkategória').selectOption({ label: 'Szerszámok' });
  await d.getByRole('button', { name: /Ikon választása/ }).click();
  await page.getByLabel('Ikon keresése').fill('kalapács');
  await page.getByRole('button', { name: 'hammer' }).click();
  await d.getByRole('button', { name: 'Mentés' }).click();
  await expect(page.getByText('Kéziszerszám')).toBeVisible();
  await page.getByRole('button', { name: 'Egyedi mezők' }).click();
  await page.getByRole('button', { name: 'Új', exact: true }).click();
  await d.getByLabel('Név').fill('Nyélhossz');
  await d.getByLabel('Melyik kategóriánál?').selectOption({ label: 'Szerszámok' });
  await d.getByRole('button', { name: 'Mentés' }).click();
  await page.getByRole('button', { name: 'Hozzáadás', exact: true }).click();
  await page
    .getByRole('button', { name: /^Új tárgy/ })
    .last()
    .click();
  d = page.getByRole('dialog', { name: 'Új tárgy' });
  await d.getByLabel('Név', { exact: true }).fill('Gumikalapács');
  await d.getByRole('button', { name: 'Hely', exact: true }).click();
  await page
    .getByRole('dialog', { name: 'Hely' })
    .getByRole('button', { name: 'Elhelyezésre vár' })
    .first()
    .click();
  await d.getByRole('button', { name: 'További adatok' }).click();
  await expect(d.getByLabel('Nyélhossz')).toHaveCount(0);
  await d.getByLabel('Kategória').selectOption({ label: '\u2003Kéziszerszám' });
  await d.getByLabel('Nyélhossz').fill('30 cm');
  await d.getByLabel('Címke keresése vagy létrehozása').fill('kemping');
  await d.getByRole('button', { name: 'Új', exact: true }).click();
  await expect(d.getByRole('button', { name: 'kemping', pressed: true })).toBeVisible();
  await d.getByRole('button', { name: 'Mentés', exact: true }).click();
  await page.getByRole('button', { name: 'Kategóriák', exact: true }).click();
  await page.getByRole('button', { name: 'Kéziszerszám törlése' }).click();
  const r = page.getByRole('dialog', { name: 'Kéziszerszám törlése' });
  await r.getByLabel('Átsorolás ide').selectOption({ label: 'Szerszámok' });
  await r.getByRole('button', { name: 'Törlés és átsorolás' }).click();
  await synced(page);
  expect(
    await sql(
      'select c.name, t.name as tag, v.value from public.items i join public.categories c on c.id = i.category_id join public.item_tags x on x.item_id = i.id join public.tags t on t.id = x.tag_id join public.custom_field_values v on v.item_id = i.id',
    ),
  ).toEqual([{ name: 'Szerszámok', tag: 'kemping', value: '30 cm' }]);
});
test('TEST-LAY-003 üres garázs saját mérettel, első állvány', async ({ page }) => {
  await page.goto('/');
  await login(page, OWNER);
  await profile(page, 'Anna');
  await page.getByRole('button', { name: 'Üres garázs' }).click();
  await page.getByLabel('Szélesség (cm)').fill('320');
  await page.getByRole('button', { name: 'Létrehozás' }).click();
  await page.getByRole('button', { name: 'Kihagyás' }).click();
  await synced(page);
  await page.goto('/szerkeszto');
  await page.getByRole('button', { name: 'Állvány', exact: true }).click();
  await page.getByRole('button', { name: 'Mentés' }).click();
  await synced(page);
  expect(
    await sql(
      "select g.room_width_mm, (select count(*)::int from public.locations where kind = 'shelf') as shelves from public.garages g",
    ),
  ).toEqual([{ room_width_mm: 3200, shelves: 5 }]);
});
test('TEST-UX-010 Garázs mód és TEST-ADV-003/004 hiány jelölése, módosítása, szűrése, előkerülése', async ({
  page,
}) => {
  await onboard(page);
  await addItem(page, 'Colstok', 3);
  await page.goto('/garazs-mod');
  await expect(page.getByRole('navigation')).toHaveCount(0);
  await page.getByRole('button', { name: /Aktuális hely/ }).click();
  await page.getByRole('dialog').getByLabel('Hely keresése').fill('B1-P1');
  await page.getByRole('dialog').getByRole('listitem').getByRole('button').first().click();
  const plus = page.getByRole('button', { name: 'Colstok: eggyel több' });
  expect((await plus.boundingBox())!.height).toBeGreaterThanOrEqual(72);
  await plus.click();
  await synced(page);
  const id = (await sql<{ id: string }>('select id from public.items'))[0]!.id;
  await page.goto(`/targy/${id}`);
  await page.getByRole('button', { name: 'Kiadás', exact: true }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Hiányzik' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Mentés' }).click();
  await expect(page.getByRole('dialog')).toBeHidden(); // a mentés után zár be
  await page.goto('/kiadott');
  await expect(page.getByText('1 db · Hiányzik')).toBeVisible();
  await page.getByRole('button', { name: 'Kölcsön', exact: true }).click();
  await expect(page.getByText('Nincs kiadott tárgy')).toBeVisible();
  await page.getByRole('button', { name: 'Mind', exact: true }).click();
  await page.getByRole('button', { name: 'Módosítás' }).click();
  await page.getByRole('dialog').getByLabel('Állapot').selectOption('in_use');
  await page.getByRole('dialog').getByRole('button', { name: 'Mentés' }).click();
  await expect(page.getByText('1 db · Használatban')).toBeVisible();
  await page.getByRole('button', { name: 'Visszavétel' }).click();
  await page.getByRole('button', { name: '1 db visszavétele' }).click();
  await synced(page);
  expect(await sql('select quantity from public.inventory_stock')).toEqual([{ quantity: 4 }]);
});
test('TEST-UX-004/006 kombinált szűrő mentése, keresési előzmény törlése, kártyanézet; TEST-DASH-005/007 kedvenc, elhelyezésre váró, gyorsgomb kikapcsolása', async ({
  page,
}) => {
  await onboard(page);
  await addItem(page, 'Kerékpárpumpa', 1, 'VAR');
  await addItem(page, 'Láncolaj', 2);
  await page.goto('/kereses');
  const input = page.getByLabel('Keresés a készletben');
  await input.fill('lancolaj');
  await input.press('Enter');
  await page.getByRole('button', { name: 'Szűrők' }).click();
  const d = page.getByRole('dialog', { name: 'Szűrés és rendezés' });
  await d.getByLabel('Elérhetőség').selectOption('available');
  await d.getByLabel('Szűrő mentése').fill('Elérhető olaj');
  await d.getByRole('button', { name: 'Mentés' }).click();
  await d.getByRole('button', { name: '1 találat mutatása' }).click();
  await expect(page.getByRole('button', { name: 'Szűrők, 1 aktív' })).toBeVisible();
  await synced(page);
  await page.goto('/kereses');
  await page.getByRole('button', { name: 'Elérhető olaj', exact: true }).click();
  await expect(input).toHaveValue('lancolaj');
  await page
    .getByRole('listitem')
    .getByRole('button', { name: /^Láncolaj/ })
    .first()
    .click();
  await page.getByRole('button', { name: 'Kedvenc' }).click();
  await synced(page);
  await page.goto('/kereses');
  await expect(page.getByRole('heading', { name: 'Korábbi keresések' })).toBeVisible();
  await page.getByRole('button', { name: 'Törlés', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Korábbi keresések' })).toHaveCount(0);
  await page.goto('/beallitasok');
  await page.getByRole('button', { name: 'Kártyák' }).click();
  await page.getByRole('switch', { name: /^Javaslatok/ }).click();
  await expect(page.getByLabel('Első gyorsgomb a kezdőlapon')).toBeDisabled();
  await synced(page);
  await page.goto('/attekintes');
  await expect(
    page
      .locator('section')
      .filter({ has: page.getByRole('heading', { name: 'Kedvencek' }) })
      .getByText('Láncolaj'),
  ).toBeVisible();
  await page
    .locator('section')
    .filter({ has: page.getByRole('heading', { name: 'Elhelyezésre vár' }) })
    .getByText('Elhelyezés', { exact: true })
    .click();
  await expect(page.getByRole('dialog', { name: 'Mozgatás: Kerékpárpumpa' })).toBeVisible();
});
test('TEST-UX-009 hosszú nyomás menüje és balra-jobbra húzás', async ({ page }) => {
  await onboard(page);
  await addItem(page, 'Tömítőgyűrű', 3);
  await page.goto('/kereses');
  const row = page
    .getByRole('listitem')
    .getByRole('button', { name: /^Tömítőgyűrű/ })
    .first();
  const b = (await row.boundingBox())!;
  const cdp = await page.context().newCDPSession(page);
  const [x, y] = [b.x + 60, b.y + b.height / 2];
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
  await page.waitForTimeout(650);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  const menu = page.getByRole('dialog', { name: 'Tömítőgyűrű' });
  for (const n of [
    'Kedvenc',
    'Szerkesztés',
    'Mozgatás',
    'Másolat készítése',
    'Archiválás',
    'Végleges törlés',
  ])
    await expect(menu.getByRole('button', { name: n })).toBeVisible();
  await menu.getByRole('button', { name: 'Bezárás' }).click();
  await expect(menu).toBeHidden();
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
  for (let i = 1; i <= 8; i++)
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x + i * 14, y }] });
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await expect(page.getByRole('dialog', { name: 'Mozgatás: Tömítőgyűrű' })).toBeVisible();
});
