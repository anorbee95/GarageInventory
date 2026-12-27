# Release report – 1.0.0-rc.2

2026-12-24 · Kiadásjelölt. **Fejlesztői oldalról kész, élesben és fizikai eszközön még nem ellenőrzött.**

## Összkép

| | Ticket |
|---|---:|
| Kész, sikeres teszttel vagy ellenőrzéssel igazolva | 168 |
| Részben igazolt (külső környezet kell) | 4 |
| Blokkolt (a tulajdonos végzi) | 2 |
| **Összesen** | **174** |

A státuszokat a `npm run trace` a tényleges tesztfutásokból állítja elő: [KOVETELMENY_MATRIX.csv](KOVETELMENY_MATRIX.csv). A ticketek teszthez rendelése kézi munka (`docs/evidence.json`); egyes felületi részleteket közvetett teszt fed.

## Futtatott ellenőrzések

| Ellenőrzés | Eredmény |
|---|---|
| Formázás, ESLint, strict TypeScript, éles build | sikeres |
| Egység- és komponenstesztek | 58 / 58 |
| Adatbázis, RLS, párhuzamosság, pgTAP, szinkron valódi PostgreSQL 16-on | 63 / 63 |
| Playwright E2E (iPhone-méretű és asztali Chromium) | 35 / 35 |
| Ágfedettség: domain / kritikus szinkron kód | 90% fölötti kapu teljesül |
| axe WCAG 2.2 AA, 21 oldal, világos és sötét | 0 hiba |
| `npm audit` | 0 ismert sérülékenység |
| Titokellenőrzés, licencjegyzék, csomagméret | sikeres |
| Edge Function típusellenőrzés (Deno 2.9) | sikeres |

Részletes lista: `docs/bizonyitek/tesztfutasok.json`.

## Teljesítmény

2 magos Xeon szerver, fej nélküli Chromium, GPU nélkül. Egyetlen mérés, telefonon eltérhet; korábbi futásokban a 10 000 tárgyas mentés 0,5–0,9 s között szórt.

| | 1000 tárgy | Cél | 10 000 tárgy |
|---|---:|---:|---:|
| Keresés p95 | 44 ms | 100 ms | 55 ms |
| Helyi mentés p95 | 72 ms | 200 ms | **633 ms** |
| Meleg offline indítás (medián) | 1,0 s | 2 s | 1,5 s |
| Első letöltés | 1,1 s | – | 6,3 s |

3D: 20 rajzolási hívás képkockánként 30 állvánnyal, tétlenül 0; 12 nézetváltás után +1 MB memória.

## Amit nem lehetett ellenőrizni

| Ticket | Mi hiányzik | Teendő |
|---|---|---|
| BASE-006 | A hivatalos Supabase Docker stack (nem volt Docker) | `npx supabase start`, `test db` |
| AUTH-003 | Valódi e-mail-kézbesítés | Resend beállítása után próba |
| SYNC-008 | Supabase Realtime jelzés | két eszközzel, élesben; nélküle legfeljebb 30 mp a késés |
| QA-013 | 60 FPS valódi GPU-n | iPhone-on |
| QA-014 | Fizikai iPhone, nyomtatás, VoiceOver | [UAT.md](UAT.md) |
| REL-008 | Éles smoke teszt | [INDULASI_CHECKLIST.md](INDULASI_CHECKLIST.md) |

A helyi tesztekben a Supabase Auth és REST szerepét saját, a használt részhalmazt utánzó átjáró látta el valódi adatbázis fölött. Ezért az Auth és a Data API éles viselkedését a checklist szerint mindenképp ellenőrizni kell.

## Ismert korlátok
- 10 000 tárgynál a mentés érezhetően lassul. A normál célméret 1000 tárgy.
- Az alapsablon ajtómérete, állványköze és állványmagassága becsült.
- Az előzményből a legutóbbi 5000 bejegyzés töltődik le az eszközre; a régebbi a szerveren marad, de a felületen nem látszik.
- Nincs külső biztonsági mentés, a Supabase mentése csomagfüggő.
- A tartós böngészőtárhelyet az iOS nem garantálja.

## Tesztelés közben talált és javított hibák
QR-modulok közti rések 30 mm-es címkén (olvashatatlan kód) · idő előtt lezáruló IndexedDB-tranzakció · hibás service worker sablon · közelítéskor kitakaró szemközti állvány · mobilon kilógó címkeoldal · 72 másodperces első letöltés 10 000 tárgynál · újabb szerver ismeretlen entitásán megálló kliens · fel nem ismert, beágyazott tárhelyhiba · megtekintő exportálási lehetősége.

## Változások az rc.1 óta
- Node.js 26 is támogatott; a teljes tesztkészlet 26.15.1 alatt futott le.
- Új migráció (`20261224000600_doc_plan.sql`): elavult adatbázis-statisztikánál a 10 000 tárgyas első letöltés 19 másodperc fölé nőhetett, és időtúllépés miatt ismétlődött. Regressziós teszt: `TEST-DB-015`.
- A helyi háttér és a kiszolgáló Windows-kompatibilis kódot kapott. Valódi Windowson még nem ellenőrzött; az ott használt ICU-beállítással Linuxon az adatbázistesztek sikeresek.
- Három E2E teszt várakozása pontosabb lett (a mentés befejezése előtt töltöttek újra oldalt); az elvárt végállapot nem változott.
