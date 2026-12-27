# Projektalapok

Új kódbázis, nincs régi adat migráció. Elsődlegesen iPhone PWA, másodlagosan desktop, magyar UI. Két családi felhasználó, egy garázs UI, több garázsra alkalmas adatmodell. Nincs fotó, AI, külső backup, push vagy automatikus értesítés, nyilvános mód, natív app, kapacitásszámítás, minimumkészlet vagy bevásárlólista. OTP és meghívó tranzakciós e-mail kivétel. Minden elfogadott funkció kötelező, prioritás csak sorrend. Angol kódazonosítók, magyar dokumentáció. React Hook Form + Zod, Zustand csak UI, Dexie live queries az adatokhoz. Kisebb technikai döntés dokumentálható, lényeges eltérés jóváhagyandó.

## Kötelező követelmények
- REQ-BASE-001: React TS strict Vite, npm lockfile, LTS pin, lint, format, typecheck és build reprodukálható
- REQ-BASE-002: React Router, mobil öt tab, desktop oldalsáv, közvetlen URL és hibahatár
- REQ-BASE-003: Industrial Orange, rendszer/világos/sötét, Inter helyi, Lucide, négy paletta
- REQ-BASE-004: 44px cél, 16px input, shadcn, sheet három magasság, toast, skeleton, fókusz
- REQ-BASE-005: UI-független típusok, repository interfész, Zod, magyar hibák, központi szövegek
- REQ-BASE-006: Supabase CLI Docker, env példa, seed, CI lint/typecheck/test/build, nincs deploy
- REQ-BASE-007: Végleges shell és illusztratív garázs, demó egyértelműen jelölve
- REQ-BASE-008: ADR, státusz JSON, követelmény–ticket–teszt kapcsolatok és licencjegyzék
