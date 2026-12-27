# Telepítési útmutató

Az éles telepítést a tulajdonos végzi. Szolgáltatói állapot ellenőrizve: 2026-12-24. A Supabase, Resend és Vercel felülete változhat, eltérésnél a hivatalos dokumentáció az irányadó.

**Sorrend:** Supabase projekt → SMTP → Auth beállítás → adatbázis → tulajdonos → Edge Function → GitHub → Vercel → ellenőrzés.

⚠️ jelöli azokat a lépéseket, amelyek éles rendszert módosítanak.

## 0. Előkészítés

1. Node.js 22.12–26, Git. A helyi Supabase stackhez Docker is.
2. ZIP kibontása, majd:

```bash
npm ci
npm run check
```

3. Ajánlott: teljes helyi próba valódi Supabase stackkel. Ez a fejlesztői környezetben nem volt futtatható, ezért itt fut először.

```bash
npx supabase@3.8.0 start
npx supabase@3.8.0 db reset
npx supabase@3.8.0 test db
```

## 1. Supabase projekt

1. Hozz létre **új** projektet, EU-s régióban (pl. Frankfurt). Ne egy meglévőt használj.
2. Az adatbázisjelszót jelszókezelőbe tedd.
3. *Data API*: a kitett séma csak a `public` legyen. A `private` sémát **soha** ne add hozzá.
4. Új projektben a táblák alapból nem érhetők el a Data API-n. Ez rendben van: a migráció minden szükséges jogot kifejezetten megad.

## 2. Resend SMTP

1. Resendben adj hozzá egy saját domaint, és vedd fel a kért DNS-rekordokat (SPF, DKIM). Várd meg a hitelesítést.
2. Készíts két API-kulcsot, csak küldési joggal: egyet az SMTP-hez, egyet az Edge Functionhöz.
3. Supabase: *Authentication › Notifications › Email › SMTP Settings*:

| Mező | Érték |
|---|---|
| Host | `smtp.resend.com` |
| Port | `465` |
| Username | `resend` |
| Password | az első API-kulcs |
| Sender | pl. `belepes@sajat-domain.hu`, név: `Garage Pro` |

Ingyenes Supabase-csomagban az e-mail-sablonok csak saját SMTP mellett szerkeszthetők, ezért ez a lépés előzi meg a sablonokat.

## 3. Auth beállítások

| Beállítás | Érték |
|---|---|
| Új felhasználók regisztrációja (Allow new users to sign up) | **kikapcsolva** |
| E-mail szolgáltató | bekapcsolva |
| E-mail OTP lejárat | **600** másodperc |
| E-mail OTP hossz | **8** |
| Minimális idő két e-mail között | **60** másodperc |
| Secure email change (dupla megerősítés) | kikapcsolva; az alkalmazás előbb a régi címen kér friss kódot |
| Site URL | az éles cím, pl. `https://garazs.sajat-domain.hu` |

Sablonok (*Authentication › Emails*):

- **Magic link or OTP** és **Confirm sign up**: `supabase/templates/otp.html`, tárgy: `Garage Pro belépési kód: {{ .Token }}`
- **Change email address**: `supabase/templates/email-change.html`, tárgy: `Garage Pro: új e-mail-cím megerősítése`

## 4. Adatbázis ⚠️

```bash
npx supabase@3.8.0 login
npx supabase@3.8.0 link --project-ref <PROJEKT_REF>
npx supabase@3.8.0 db push --dry-run   # ellenőrizd: 5 migráció, a jó projekt
npx supabase@3.8.0 db push
```

Ellenőrzés az SQL szerkesztőben:

```sql
-- 0 sor: minden publikus táblán van RLS
select tablename from pg_tables where schemaname = 'public' and not rowsecurity;
-- 1 sor: a napi karbantartás ütemezve van
select jobname, schedule from cron.job where jobname = 'gip-maintenance';
-- 1 sor: a Realtime jelzés be van kötve
select tablename from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'garage_sync_state';
```

Ha a cron sor hiányzik, engedélyezd a `pg_cron` bővítményt, majd:

```sql
select cron.schedule('gip-maintenance', '17 3 * * *', 'select private.run_maintenance()');
```

Futtasd le a *Security Advisort* is.

## 5. Tulajdonos engedélyezése ⚠️

Publikus regisztráció nincs. Az első felhasználót te hozod létre:

1. *Authentication › Users › Add user*: a tulajdonos e-mail-címe, **Auto Confirm User** bekapcsolva. A kért jelszó legyen véletlenszerű, az alkalmazás nem használ jelszót.
2. SQL szerkesztőben:

```sql
select public.allow_owner('sajat@email.cim');
```

A második családtagot már az alkalmazásból hívd meg.

## 6. Edge Function (meghívó) ⚠️

Készíts egy `supabase/functions/.env` fájlt (a `.gitignore` kizárja, ne oszd meg):

```
APP_ORIGIN=https://garazs.sajat-domain.hu
RESEND_API_KEY=<a második Resend kulcs>
MAIL_FROM=Garage Pro <meghivo@sajat-domain.hu>
```

```bash
npx supabase@3.8.0 secrets set --env-file supabase/functions/.env
npx supabase@3.8.0 functions deploy invite-member
```

A `verify_jwt = false` szándékos: a hívó jogosultságát a `create_invitation` adatbázisfüggvény ellenőrzi. A Supabase saját kulcsait a platform adja, ne állítsd be őket.

## 7. GitHub

```bash
git init && git add -A
npm run secrets          # csak „nincs találat” után folytasd
git commit -m "Garage Pro 1.0.0-rc.2"
```

Hozz létre **privát** repót, és pushold. A CI csak ellenőriz, nem telepít, és nem kér titkot.

## 8. Vercel ⚠️

1. Importáld a repót. A beállításokat a `vercel.json` adja (Vite, `dist`, SPA-átirányítás, CSP és biztonsági fejlécek).
2. Környezeti változók. Ezek publikusak, a böngészőbe kerülnek:

| Név | Érték |
|---|---|
| `VITE_SUPABASE_URL` | `https://<ref>.supabase.co` |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | a projekt **publishable** kulcsa (`sb_publishable_…`) |
| `VITE_PUBLIC_ORIGIN` | az éles cím, záró perjel nélkül |

**Soha** ne adj meg `VITE_` előtaggal titkos (`sb_secret_…`, service_role) kulcsot.

3. Állítsd be a végleges domaint **a QR-címkék nyomtatása előtt**.

Saját Supabase-domain esetén a `vercel.json` CSP `connect-src` részébe azt is vedd fel (`https://` és `wss://`).

## 9. Ellenőrzés

Az [indulási checklist](INDULASI_CHECKLIST.md) és az [UAT](UAT.md) szerint.

## Domainváltás

A nyomtatott QR-kód a teljes címet tartalmazza. Az alkalmazás saját beolvasója bármely domainről elfogadja a régi kódot, az iPhone Kamera viszont a régi címet nyitja meg. Ezért a régi domainről tarts fenn állandó átirányítást az új `/q/…` címre, vagy nyomtasd újra a címkéket. Új domainnél frissítendő: `VITE_PUBLIC_ORIGIN`, `APP_ORIGIN`, Site URL. A telepített PWA és a helyi adatbázis domainhez kötött: váltás előtt **minden eszközön várd meg a teljes szinkront**.

## Frissítés

1. `npm ci && npm run check && npm run test:db`
2. Előbb az adatbázis (`db push`), utána a frontend. A migrációk additívak legyenek, hogy a régi, még nem frissített kliens is működjön.
3. A felhasználók „Új verzió érhető el” sávot kapnak, és ők hagyják jóvá.

## Visszaállás

- **Frontend:** Vercelben a korábbi deployment előléptetése. Csak akkor biztonságos, ha a régi frontend ismeri az aktuális adatbázist. Az 1.0-s kliens az ismeretlen entitásokat átugorja, az ismeretlen mezőket megőrzi.
- **Service worker:** a visszaállított kiadás új build azonosítót kap, a kliensek frissítésként látják. A helyi, nem szinkronizált adat megmarad.
- **Adatbázis:** nincs automatikus lefelé migráció. Törlő vagy átalakító migráció előtt készíts mentést, és írj visszaállítási tervet.
- **Adatbázis visszaállítása korábbi mentésből:** a mentés utáni, már elfogadott módosítások elvesznek. Visszaállítás után futtasd ezt, hogy minden eszköz teljes újraszinkront végezzen (a függő helyi módosítások megmaradnak):

```sql
update public.garage_sync_state set seq = seq + 1000000, tombstone_floor = seq + 1000000;
```

## Mentés

Az alkalmazás **nem készít külső biztonsági mentést**. A Supabase mentés elérhetősége és megőrzési ideje csomagfüggő, ellenőrizd a projekted *Database › Backups* oldalán. Kézi mentés (személyes adatot tartalmaz, titkosítva tárold):

```bash
npx supabase@3.8.0 db dump --data-only -f mentes.sql
```

A készlet Excel-exportja is hasznos, de nem teljes mentés.
