import { expect, type Browser, type Page } from '@playwright/test';

export const API = 'http://127.0.0.1:54321';
export const OWNER = 'tulajdonos@example.test';
export async function sql<T = Record<string, unknown>>(q: string, args: unknown[] = []): Promise<T[]> {
  const r = await fetch(`${API}/__test__/sql`, { method: 'POST', body: JSON.stringify({ sql: q, args }) });
  if (!r.ok) throw new Error(await r.text());
  return (await r.json()) as T[];
}
export async function otp(email: string): Promise<string> {
  let code: string | null = null;
  await expect
    .poll(
      async () =>
        (code = (
          (await (await fetch(`${API}/__test__/otp?email=${encodeURIComponent(email)}`)).json()) as {
            code: string | null;
          }
        ).code),
    )
    .toMatch(/^\d{8}$/);
  return code!;
}
/** Tiszta adatbázis minden tesztfájlhoz. */
export async function wipe() {
  await sql(`do $$ declare g record; begin
    delete from public.item_history; delete from public.stocktakes; delete from public.items;
    update public.categories set parent_id = null; delete from public.categories; delete from public.layout_objects;
    for i in 1..6 loop delete from public.locations l where not exists (select 1 from public.locations c where c.parent_id = l.id); end loop;
    delete from public.garages; delete from auth.users; delete from private.rate_limits; end $$`);
  await sql('insert into auth.users (email) values ($1)', [OWNER]);
  await sql('select public.allow_owner($1)', [OWNER]);
}
export async function login(page: Page, email: string) {
  await page.getByLabel('E-mail-cím').fill(email);
  await page.getByRole('button', { name: 'Kód kérése' }).click();
  await page.getByLabel('Belépési kód').fill(await otp(email));
  await page.getByRole('button', { name: 'Belépés' }).click();
}
export async function profile(page: Page, name: string) {
  await page.getByLabel('Megjelenő név').fill(name);
  await page.getByRole('button', { name: 'Tovább' }).click();
}
export async function onboard(page: Page, name = 'Anna') {
  await page.goto('/');
  await login(page, OWNER);
  await profile(page, name);
  await page.getByRole('button', { name: 'Létrehozás' }).click();
  await page.getByRole('button', { name: 'Kihagyás' }).click();
  await synced(page);
}
/** Kész szinkron: nincs feldolgozatlan művelet az outboxban. */
export async function synced(page: Page) {
  // A közvetlenül előtte kattintott művelet mentése még folyhat, ezért két, egymástól távoli üres olvasás kell.
  await expect(async () => {
    expect(await outbox(page)).toEqual([]);
    await page.waitForTimeout(300);
    expect(await outbox(page)).toEqual([]);
  }).toPass({ timeout: 20_000 });
}
export function outbox(page: Page): Promise<string[]> {
  return page.evaluate(async () => {
    const info = (await indexedDB.databases()).find((d) => d.name?.startsWith('gip-data-'));
    if (!info?.name) return ['nincs adatbázis'];
    const db = await new Promise<IDBDatabase>((ok, bad) => {
      const r = indexedDB.open(info.name!);
      r.onsuccess = () => ok(r.result);
      r.onerror = () => bad(r.error);
    });
    const rows = await new Promise<{ status: string; code?: string }[]>((ok) => {
      const r = db.transaction('outbox').objectStore('outbox').getAll();
      r.onsuccess = () => ok(r.result as { status: string }[]);
    });
    db.close();
    return rows.map((r) => (r.code ? `${r.status}:${r.code}` : r.status));
  });
}
export async function addItem(page: Page, name: string, qty: number, place = 'B1-P1') {
  await page.getByRole('button', { name: 'Hozzáadás', exact: true }).click();
  await page
    .getByRole('button', { name: /^Új tárgy/ })
    .last()
    .click();
  const d = page.getByRole('dialog', { name: 'Új tárgy' });
  await d.getByLabel('Név').fill(name);
  await d.getByRole('button', { name: 'Hely', exact: true }).click();
  const p = page.getByRole('dialog', { name: 'Hely' });
  await p.getByLabel('Hely keresése').fill(place);
  await p.getByRole('listitem').getByRole('button').first().click();
  await d.getByLabel('Darab', { exact: true }).fill(String(qty));
  await d.getByRole('button', { name: 'Mentés', exact: true }).click();
  await expect(d).toBeHidden();
}
export async function invite(
  browser: Browser,
  owner: Page,
  email: string,
  role: 'editor' | 'viewer',
  name: string,
): Promise<Page> {
  await owner.goto('/tagok');
  await owner.getByLabel('E-mail-cím').fill(email);
  await owner.getByLabel('Szerepkör', { exact: true }).selectOption(role);
  await owner.getByRole('button', { name: 'Meghívó küldése' }).click();
  let link = '';
  await expect
    .poll(async () => {
      const m = (await (await fetch(`${API}/__test__/mails`)).json()) as { to: string; text: string }[];
      link =
        m
          .filter((x) => x.to === email)
          .at(-1)
          ?.text.match(/http\S+meghivo#\w+/)?.[0] ?? '';
      return link;
    })
    .toContain('/meghivo#');
  const ctx = await browser.newContext({
    ...owner.context().browser()!.contexts()[0]!,
    baseURL: 'http://127.0.0.1:4173',
    locale: 'hu-HU',
    viewport: owner.viewportSize(),
    serviceWorkers: 'allow',
  } as never);
  const page = await ctx.newPage();
  await page.goto(link);
  await login(page, email);
  await profile(page, name);
  await page.getByRole('button', { name: 'Kihagyás' }).click();
  await synced(page);
  return page;
}
