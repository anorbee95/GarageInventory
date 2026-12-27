# Fejlesztői kézikönyv

## Felépítés

| Mappa | Tartalom |
|---|---|
| `src/domain` | típusok, Zod műveletsémák, reducer, geometria, kereső, import/export; nincs UI- vagy tárolófüggés |
| `src/data` | Dexie séma, outbox és újrabázisolás (`repository`), szinkronmotor (`sync`), ütközésjavítás (`resolve`), munkamenet |
| `src/features` | oldalak; `three/` a 3D jelenet |
| `src/ui`, `src/app` | komponensek; shell, útvonalak, téma, frissítés |
| `src/sw` | service worker sablon, a `tools/build-sw.mjs` tölti ki |
| `supabase` | migrációk, Edge Function, e-mail-sablonok, pgTAP |
| `tests` | `unit`, `component`, `db` (valódi PostgreSQL), `e2e` (Playwright) |
| `tools` | helyi háttér, modell- és ikongenerálás, ellenőrzések |

## Egy művelet útja

```mermaid
sequenceDiagram
  participant UI
  participant Repo as Repository (IndexedDB)
  participant Sync as SyncEngine (vezető lap)
  participant DB as apply_operations (PostgreSQL)
  UI->>Repo: execute(op)
  Note over Repo: egy tranzakció: reducer + outbox
  Repo-->>UI: azonnali megjelenés (live query)
  Sync->>DB: push (azonos ID, depends_on, base_seq)
  DB-->>Sync: applied / conflict / rejected / blocked
  Sync->>DB: pull (kurzor)
  Sync->>Repo: szerverállapot + függő műveletek újrajátszása
```

Az `applied` művelet addig marad az outboxban, amíg a pull kurzora el nem éri a sorszámát.

## Új művelet hozzáadása
1. Séma és kulcsok: `src/domain/operations.ts` (`operationSchemas`, `operationKeys`).
2. Kliensoldali hatás: `src/domain/reducer.ts`.
3. Szerveroldali hatás: **új** migráció, `create or replace function private.apply_op`.
4. Szöveg: `texts.ts`; ha visszafordítható: `inverse`; ha ütközhet: `rebuild`.
5. Teszt: `tests/db/operations.test.ts`, és vedd fel a paritásteszt generátorába.

Előbb a szerver települjön, utána a kliens.

## Tesztkörnyezet
- `test:db` eldobható klasztert használ: `/tmp/gip-pg`, port 55432 (`GIP_PG_PORT`, `PG_BIN`). Kell hozzá a `postgresql-16-pgtap` csomag.
- E2E: `npm run build:test`, majd `npx playwright install chromium`, `npm run test:e2e`. Meglévő böngésző: `CHROMIUM_PATH`. A kameratesztnek `ffmpeg` kell.
- A képernyőkép-alapok Linux + SwiftShader környezetben készültek; más gépen: `npx playwright test desktop --update-snapshots`.
- Kritikus teszt hibáját a kódban javítsd. Tesztet csak igazolt teszthiba esetén módosíts.

## Teljesítmény
Mérés: `npx playwright test perf`, eredmény: `test-results/perf.json`. 1000 tárgynál a cél: keresés 100 ms, mentés 200 ms, meleg offline indítás 2 s.

## Windows

- `npm run check` és `npm run local:backend` külön beállítás nélkül használható.
- A Windows nem ismeri a `C.UTF-8` területi beállítást, ezért ott a helyi adatbázis ICU-t használ. Linuxon ugyanez a `GIP_PG_ICU=1` változóval próbálható ki.
- `npm run test:db`: a `TEST-DB-014` a pgTAP kiterjesztést igényli, amely a windowsos PostgreSQL-ben alapból nincs benne, ezért ott ez az egy teszt hibát jelez. A teljes készlet a CI-ben (Linux) fut.
- `npm run test:e2e`: előtte `npx playwright install chromium`, a kamerás teszthez `ffmpeg` is kell.
