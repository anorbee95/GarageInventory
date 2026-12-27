# Döntések (ADR)

## Tulajdonosi termékdöntések (2026-12-24)

| Kérdés | Döntés |
|---|---|
| Szerkesztő jogai | Import/export, végleges törlés, alaprajz-szerkesztés, tárgyelőzmény törlése is. Nem kezelhet tagokat, nem adhat át tulajdont, nem törölhet garázst. |
| „Használatban” és „hiányzik” | Darabszámra vonatkozik, az elérhető készletből levonva, a kölcsönnel azonos módon |
| Alternatív paletták | Steel Blue `#60A5FA`, Forest Green `#34D399`, Graphite Violet `#A78BFA` elfogadva |

## Technikai döntések

**ADR-001 – Egy domain réteg, két végrehajtó.** A `src/domain` UI- és tárolófüggetlen (ezt lint-szabály is őrzi). A kliens reducer és a szerver `private.apply_op` ugyanazokat a szabályokat valósítja meg; az eltérést véletlen műveletsoros paritásteszt fogja meg (`tests/db/parity.test.ts`).

**ADR-002 – Minden írás művelet.** A táblákra senkinek nincs INSERT/UPDATE/DELETE joga. Egyetlen út van: `apply_operations`. Így az invariánsok nem kerülhetők meg. Az import, a tömeges művelet és a leltár `batch`, ami atomi.

**ADR-003 – Kurzor: garázsonkénti zárolt számláló.** A `garage_sync_state` sorát az író tranzakció commitig zárolja, ezért a sorszám sorrendje a commit sorrendje. A `change_log` entitásonként egy sort tart (tömörített napló), így mérete korlátos.

**ADR-004 – Lejárt művelet felismerése szerverórával.** A művelet a létrehozáskori kurzort viszi magával. Ha ez régebbi a már törölt nyugták legmagasabb sorszámánál, a művelet karanténba kerül. A kliens órája nem számít.

**ADR-005 – Mezőszintű összefésülés alapértékkel.** A módosítás a mező korábbi értékét is küldi. Ütközés csak akkor van, ha a szerveren az érték ettől és az újtól is eltér.

**ADR-006 – Kölcsön, használatban, hiányzik egy táblában.** A javasolt `loans` helyett `allocations(kind)`, mert a három állapot mennyiségi szabálya azonos.

**ADR-007 – Dobozmélység.** A specifikáció „három dobozszint tiltása” és „hierarchia max 3” kitételét így olvastuk: legfeljebb két doboz egymásban, azaz polc › doboz › doboz. Módosítása egy-egy szám a `check_container_parent` függvényben és a reducerben.

**ADR-008 – Saját service worker Workbox helyett.** A követelmény (HTML csak a saját assetjeivel, az előző kiadás cache-ének megőrzése, jóváhagyott frissítés) kiadásonkénti külön cache-t kíván, amit a Workbox precache nem ad. A `workbox-build` 7.4 emellett ismert sérülékenységű függőséget hozott. A megoldás ~70 sor, E2E teszttel fedve.

**ADR-009 – Előzmény és törlés.** Törléskor az előzmény egyetlen minimális sorra cserélődik (név, idő, személy), amely csak a szerveren marad.

**ADR-010 – Meghívó token.** A címtöredékben (`#`) utazik, így nem kerül szervernaplóba; az adatbázisban csak SHA-256 lenyomat van. Az Edge Function nem adja vissza a kliensnek.

**ADR-011 – Kétkameramódos „izometria”.** Szűk látószögű perspektíva, nem ortografikus kamera, mert így a nézetek között folyamatos az átmenet. Közelítéskor a közeli vágósík rejti el a szemközti állványt.

**ADR-012 – Fejlesztői háttér Docker nélkül.** A `tools/local-backend.mjs` az Auth/REST használt részét adja valódi PostgreSQL fölött, kizárólag teszthez. A hivatalos Supabase CLI konfiguráció is elkészült, de a fejlesztői környezetben nem volt Docker.

**ADR-013 – Verziók.** TypeScript 6.0 (a typescript-eslint még nem támogatja a 7-est), `@zxing/library` 0.21 (a 0.23 Node 24-et kér), táblázatokhoz `write-excel-file`/`read-excel-file` (a `xlsx` npm-változata elavult).

**ADR-014 – Nagy lemaradás.** 2000-nél több hátralévő változásnál a kliens lapozás helyett snapshotot kér. 10 000 tárgynál ez 72-ről 7 másodpercre csökkentette az első letöltést.

**ADR-015 – Dokumentumolvasás rögzített indexszel.** A `private.doc` garázsszűrése `(garage_id = …) is true` alakú, így a tervező csak az elsődleges kulcsot használhatja. Sok, egyetlen előzménysort tartalmazó garázs után készült statisztikánál a korábbi alak dokumentumonként a teljes előzményt végigolvasta (10 000 tárgynál 19 s, a kliens 20 s-os korlátja mellett ismétlődő hiba). Regressziós teszt: `TEST-DB-015`.
