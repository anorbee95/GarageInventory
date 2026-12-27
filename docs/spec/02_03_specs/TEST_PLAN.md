# Integrációs és biztonsági tesztelés

Normál 1000 item, 100ms keresés, 200ms helyi mentés, 2s warm offline cél, mérési környezet és percentilis dokumentálva. Nem garantált. Tesztstátusz: not run/pass/fail/blocked; csak tényleges futás pass. Fizikai iPhone, QR nyomtatás, két fiók és valódi e-mail manuális UAT. Kritikus teszt hibája megállítja a függő munkát. Tesztet csak igazolt teszthiba esetén módosíts.

## Kötelező követelmények
- REQ-QA-001: Vitest, kritikus domain/sync 90% branch cél, tényleges mérés
- REQ-QA-002: RTL, űrlapok, hibák, jogosultság és a11y
- REQ-QA-003: Playwright, két context, teljes inventory folyamat
- REQ-QA-004: Valódi IndexedDB, hálózatvesztés, újraindítás, outbox
- REQ-QA-005: Valódi PostgreSQL párhuzamos delta, negatív tiltás, idempotencia
- REQ-QA-006: Három szerep, idegen garázs, direkt API, token, RPC grant
- REQ-QA-007: Ciklus, max mélység, foglalt törlés, párhuzamos mozgatás
- REQ-QA-008: Szerver és Dexie upgrade, régi kliens, függő művelet
- REQ-QA-009: Régi cache, hashed asset 404, dirty form, update
- REQ-QA-010: Decode, törölt ID, PDF méret, CSV/XLSX injektálás
- REQ-QA-011: Világos/sötét, mobil/desktop, orientáció, axe, 3D tolerancia
- REQ-QA-012: 1000 normál/10000 nagy, 30 állvány/200 hely, keresés/mentés/indulás mérés
- REQ-QA-013: 60 FPS cél, 30 fallback, ismételt nézetváltás, bundle budget
- REQ-QA-014: iPhone 16 Plus, két valódi fiók, kamera, nyomtatás, fizikai leltár; nem futtatott függő
