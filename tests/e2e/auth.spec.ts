import { expect, test } from '@playwright/test';
import { addItem, API, invite, login, onboard, otp, OWNER, sql, synced, wipe } from './helpers';

test.beforeEach(wipe);
test('TEST-AUTH-001/002 hibás kód, ismeretlen cím nem árulkodik, iOS kitöltés attribútumai', async ({
  page,
}) => {
  await page.goto('/');
  await page.getByLabel('E-mail-cím').fill('ismeretlen@example.test');
  await page.getByRole('button', { name: 'Kód kérése' }).click();
  await expect(page.getByText('Ha a ismeretlen@example.test cím jogosult')).toBeVisible();
  await page.getByRole('button', { name: 'Másik cím' }).click();
  await page.getByLabel('E-mail-cím').fill(OWNER);
  await page.getByRole('button', { name: 'Kód kérése' }).click();
  const code = page.getByLabel('Belépési kód');
  await expect(code).toHaveAttribute('autocomplete', 'one-time-code');
  await expect(code).toHaveAttribute('inputmode', 'numeric');
  await expect(page.getByRole('button', { name: /Új kód \d+ mp múlva/ })).toBeDisabled();
  const good = await otp(OWNER);
  await code.fill(good === '000000' ? '111111' : '000000');
  await page.getByRole('button', { name: 'Belépés' }).click();
  await expect(page.getByRole('alert')).toHaveText('Hibás vagy lejárt kód.');
  await code.fill(` ${good.slice(0, 3)} ${good.slice(3)}`); // beillesztett, szóközös kód
  await page.getByRole('button', { name: 'Belépés' }).click();
  await expect(page.getByRole('heading', { name: 'Hogy hívnak?' })).toBeVisible();
});
test('TEST-AUTH-010 kijelentkezés: függő művelet figyelmeztet, helyi adat törlődik; globális kijelentkezés', async ({
  page,
  browser,
}) => {
  await onboard(page);
  await page.context().setOffline(true);
  await addItem(page, 'Függő', 1);
  await page.getByRole('link', { name: /Profil/ }).click();
  await page.getByRole('button', { name: 'Kijelentkezés', exact: true }).click();
  await expect(page.getByText(/^\d módosítás nincs szinkronizálva/)).toBeVisible();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Mégse' }).click();
  await page.context().setOffline(false);
  await synced(page);
  const second = await (
    await browser.newContext({ baseURL: 'http://127.0.0.1:4173', locale: 'hu-HU' })
  ).newPage();
  await second.goto('/');
  await login(second, OWNER);
  await synced(second);
  await page.getByRole('button', { name: 'Kijelentkezés mindenhol' }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Kijelentkezés' }).click();
  await expect(page.getByRole('heading', { name: 'Belépés' })).toBeVisible();
  expect(
    await page.evaluate(
      async () => (await indexedDB.databases()).filter((d) => d.name?.startsWith('gip-data-')).length,
    ),
  ).toBe(0);
  await second.goto('/szinkron');
  await expect(second.getByText('A munkameneted lejárt.')).toBeVisible();
  await second.context().close();
});
test('TEST-AUTH-008 30 nap után zárol, a függő művelet megmarad és belépés után lefut', async ({ page }) => {
  await onboard(page);
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null);
  await page.context().setOffline(true);
  await addItem(page, 'Zárolt', 1);
  await expect(page.getByText('Zárolt elmentve')).toBeVisible();
  await page.evaluate(() => {
    const i = JSON.parse(localStorage.getItem('gip.identity')!);
    localStorage.setItem(
      'gip.identity',
      JSON.stringify({ ...i, lastOnlineAt: i.lastOnlineAt - 31 * 86_400_000 }),
    );
  });
  await page.goto('/kereses');
  await expect(page.getByRole('heading', { name: 'Offline hozzáférés lejárt' })).toBeVisible();
  await page.context().setOffline(false);
  await page.reload();
  await synced(page);
  expect(await sql("select count(*)::int as n from public.items where name = 'Zárolt'")).toEqual([{ n: 1 }]);
});
test('TEST-AUTH-005/007 meghívó egyszeri, tulajdonátadás friss kóddal', async ({ page, browser }) => {
  await onboard(page);
  const b = await invite(browser, page, 'bela@example.test', 'editor', 'Béla');
  const mails = (await (await fetch(`${API}/__test__/mails`)).json()) as {
    to: string;
    html: string;
    text: string;
  }[];
  const mail = mails.filter((m) => m.to === 'bela@example.test').at(-1)!;
  expect(mail.html).toContain('lang="hu"');
  const thief = await (await browser.newContext({ baseURL: 'http://127.0.0.1:4173' })).newPage();
  await sql("insert into auth.users (email) values ('tolvaj@example.test')");
  await thief.goto(mail.text.match(/http\S+meghivo#\w+/)![0]);
  await login(thief, 'tolvaj@example.test');
  await thief.getByLabel('Megjelenő név').fill('T');
  await thief.getByRole('button', { name: 'Tovább' }).click();
  await expect(thief.getByText('A meghívó érvénytelen')).toBeVisible();
  await thief.context().close();
  await page.goto('/tagok');
  await page.getByLabel('Béla szerepköre').selectOption('owner');
  const d = page.getByRole('dialog', { name: 'Tulajdonjog átadása' });
  await d.getByRole('button', { name: 'Kód kérése' }).click();
  await d.getByLabel('Belépési kód').fill(await otp(OWNER));
  await d.getByRole('button', { name: 'Megerősítés' }).click();
  await expect(page.getByText('Tulajdonjog átadva')).toBeVisible();
  expect(
    await sql(
      'select p.display_name, m.role::text from public.garage_members m join public.profiles p using (user_id) order by 1',
    ),
  ).toEqual([
    { display_name: 'Anna', role: 'editor' },
    { display_name: 'Béla', role: 'owner' },
  ]);
  await b.context().close();
});
