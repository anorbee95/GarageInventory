# Garage Inventory Pro (Garage Pro)

Magyar nyelvű, offline-first családi garázskészlet-nyilvántartó PWA: 3D/2D garázs, dobozok, készlet, kölcsön, leltár, QR-címkék, import/export, két felhasználó közötti szinkron.

**Állapot:** 1.0.0-rc.2, kiadásjelölt. A külső hozzáférést vagy fizikai eszközt igénylő ellenőrzések függőben vannak, lásd [docs/RELEASE_REPORT.md](docs/RELEASE_REPORT.md).

## Kipróbálás helyben (5 perc)

Kell hozzá: Node.js 22.12–26 és PostgreSQL 16+ (szerverbináris). Docker nem kell.

```bash
npm ci
npm run local:backend        # 1. terminál: helyi háttér, a belépési kódot ide írja ki
cp .env.example .env.local
npm run dev                  # 2. terminál: http://127.0.0.1:5173
```

Belépés: `tulajdonos@example.test`, a kód az 1. terminálban jelenik meg (`[OTP] …`). A helyi háttér minden induláskor üres adatbázist hoz létre, ezért csak kipróbálásra való. Ha a PostgreSQL nem a szokásos helyen van: `PG_BIN=/út/bin npm run local:backend`.

**Windows:** a PostgreSQL telepítője (postgresql.org) elég, a program a `C:\Program Files\PostgreSQL` mappában magától megtalálja. Más helynél PowerShellben: `$env:PG_BIN = "D:\PostgreSQL\17\bin"`. A helyi háttér saját, eldobható adatbázist indít az 55432-es porton, a gépeden lévő többi adatbázishoz nem nyúl. A Windows-támogatás Linuxon, a windowsos beállításokkal lett ellenőrizve, valódi Windowson még nem.

## Parancsok

| Parancs | Mit csinál |
|---|---|
| `npm run check` | formázás, lint, típusellenőrzés, egységtesztek, éles build |
| `npm run test:coverage` | egység- és komponenstesztek lefedettségi kapuval |
| `npm run test:db` | séma, RLS, párhuzamosság, pgTAP, teljes szinkron valódi PostgreSQL-en |
| `npm run build:test && npm run test:e2e` | Playwright végponttól végpontig |
| `npm run budget`, `npm run secrets`, `npm run licenses` | csomagméret, titokellenőrzés, licencjegyzék |
| `npm run trace` | követelménymátrix a tényleges teszteredményekből |

## Dokumentáció

- [Telepítés élesben](docs/TELEPITES.md) · [Indulási checklist](docs/INDULASI_CHECKLIST.md) · [Kézi UAT](docs/UAT.md)
- [Felhasználói kézikönyv](docs/FELHASZNALOI_KEZIKONYV.md) · [Fejlesztői kézikönyv](docs/FEJLESZTOI_KEZIKONYV.md)
- [Döntések (ADR)](docs/adr/README.md) · [ER-diagram](docs/ER.md) · [Biztonság](docs/BIZTONSAG.md) · [Licencek](docs/LICENCEK.md)
- [Release report](docs/RELEASE_REPORT.md) · [Követelménymátrix](docs/KOVETELMENY_MATRIX.csv) · [Folytatás](docs/FOLYTATAS.md)
- Az eredeti specifikáció: `docs/spec/`
