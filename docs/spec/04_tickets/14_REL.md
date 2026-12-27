# 14. Release és átadás

## REL-001 – Dokumentáció

**Cél / REQ-REL-001:** Magyar felhasználói és fejlesztői kézikönyv, ADR és ER.

**Függőség:** QA-014. **Prioritás:** Normál. **Komplexitás:** M.

**Elfogadás:** A fenti viselkedés működő implementációban demonstrálható; érvénytelen bemenet vagy nem jogosult művelet nem módosít adatot. A modulra vonatkozó részletes specifikáció minden kapcsolódó szabálya teljesül.

**TEST-REL-001:** Készíts reprodukálható pozitív és releváns negatív tesztet a fenti konkrét viselkedésre; állapotmódosításnál ellenőrizd a végállapotot és az ismétlést, UI esetén a látható eredményt és mobil használatot. Dokumentáld a fixture-t, lépéseket, elvárt eredményt és tényleges futást.

**DoD:** implementáció, releváns tesztek, lint/typecheck/build, dokumentáció, státuszfrissítés.

## REL-002 – Telepítési útmutató

**Cél / REQ-REL-002:** Supabase/Resend/GitHub/Vercel manuális, tiszta DB, env.

**Függőség:** REL-001. **Prioritás:** Normál. **Komplexitás:** M.

**Elfogadás:** A fenti viselkedés működő implementációban demonstrálható; érvénytelen bemenet vagy nem jogosult művelet nem módosít adatot. A modulra vonatkozó részletes specifikáció minden kapcsolódó szabálya teljesül.

**TEST-REL-002:** Készíts reprodukálható pozitív és releváns negatív tesztet a fenti konkrét viselkedésre; állapotmódosításnál ellenőrizd a végállapotot és az ismétlést, UI esetén a látható eredményt és mobil használatot. Dokumentáld a fixture-t, lépéseket, elvárt eredményt és tényleges futást.

**DoD:** implementáció, releváns tesztek, lint/typecheck/build, dokumentáció, státuszfrissítés.

## REL-003 – Biztonsági review

**Cél / REQ-REL-003:** CSP, RLS, RPC, titkok, licencek és dependency audit.

**Függőség:** REL-002. **Prioritás:** Normál. **Komplexitás:** M.

**Elfogadás:** A fenti viselkedés működő implementációban demonstrálható; érvénytelen bemenet vagy nem jogosult művelet nem módosít adatot. A modulra vonatkozó részletes specifikáció minden kapcsolódó szabálya teljesül.

**TEST-REL-003:** Készíts reprodukálható pozitív és releváns negatív tesztet a fenti konkrét viselkedésre; állapotmódosításnál ellenőrizd a végállapotot és az ismétlést, UI esetén a látható eredményt és mobil használatot. Dokumentáld a fixture-t, lépéseket, elvárt eredményt és tényleges futást.

**DoD:** implementáció, releváns tesztek, lint/typecheck/build, dokumentáció, státuszfrissítés.

## REL-004 – Követelmény audit

**Cél / REQ-REL-004:** Minden követelmény tickethez és tényleges teszteredményhez kötve.

**Függőség:** REL-003. **Prioritás:** Normál. **Komplexitás:** M.

**Elfogadás:** A fenti viselkedés működő implementációban demonstrálható; érvénytelen bemenet vagy nem jogosult művelet nem módosít adatot. A modulra vonatkozó részletes specifikáció minden kapcsolódó szabálya teljesül.

**TEST-REL-004:** Készíts reprodukálható pozitív és releváns negatív tesztet a fenti konkrét viselkedésre; állapotmódosításnál ellenőrizd a végállapotot és az ismétlést, UI esetén a látható eredményt és mobil használatot. Dokumentáld a fixture-t, lépéseket, elvárt eredményt és tényleges futást.

**DoD:** implementáció, releváns tesztek, lint/typecheck/build, dokumentáció, státuszfrissítés.

## REL-005 – Release report

**Cél / REQ-REL-005:** Kész funkciók, parancsok, eredmények, blokkolók, UAT függő.

**Függőség:** REL-004. **Prioritás:** Normál. **Komplexitás:** M.

**Elfogadás:** A fenti viselkedés működő implementációban demonstrálható; érvénytelen bemenet vagy nem jogosult művelet nem módosít adatot. A modulra vonatkozó részletes specifikáció minden kapcsolódó szabálya teljesül.

**TEST-REL-005:** Készíts reprodukálható pozitív és releváns negatív tesztet a fenti konkrét viselkedésre; állapotmódosításnál ellenőrizd a végállapotot és az ismétlést, UI esetén a látható eredményt és mobil használatot. Dokumentáld a fixture-t, lépéseket, elvárt eredményt és tényleges futást.

**DoD:** implementáció, releváns tesztek, lint/typecheck/build, dokumentáció, státuszfrissítés.

## REL-006 – Rollback

**Cél / REQ-REL-006:** Frontend és kompatibilis DB, szolgáltatói backup feltételek dokumentálása.

**Függőség:** REL-005. **Prioritás:** Normál. **Komplexitás:** M.

**Elfogadás:** A fenti viselkedés működő implementációban demonstrálható; érvénytelen bemenet vagy nem jogosult művelet nem módosít adatot. A modulra vonatkozó részletes specifikáció minden kapcsolódó szabálya teljesül.

**TEST-REL-006:** Készíts reprodukálható pozitív és releváns negatív tesztet a fenti konkrét viselkedésre; állapotmódosításnál ellenőrizd a végállapotot és az ismétlést, UI esetén a látható eredményt és mobil használatot. Dokumentáld a fixture-t, lépéseket, elvárt eredményt és tényleges futást.

**DoD:** implementáció, releváns tesztek, lint/typecheck/build, dokumentáció, státuszfrissítés.

## REL-007 – ZIP átadás

**Cél / REQ-REL-007:** Forrás, lockfile, migráció, teszt, docs; nincs titok/node_modules.

**Függőség:** REL-006. **Prioritás:** Normál. **Komplexitás:** M.

**Elfogadás:** A fenti viselkedés működő implementációban demonstrálható; érvénytelen bemenet vagy nem jogosult művelet nem módosít adatot. A modulra vonatkozó részletes specifikáció minden kapcsolódó szabálya teljesül.

**TEST-REL-007:** Készíts reprodukálható pozitív és releváns negatív tesztet a fenti konkrét viselkedésre; állapotmódosításnál ellenőrizd a végállapotot és az ismétlést, UI esetén a látható eredményt és mobil használatot. Dokumentáld a fixture-t, lépéseket, elvárt eredményt és tényleges futást.

**DoD:** implementáció, releváns tesztek, lint/typecheck/build, dokumentáció, státuszfrissítés.

## REL-008 – Indulási checklist

**Cél / REQ-REL-008:** Auth/RLS/QR/PWA/offline/sync smoke, későbbi ticket és regresszió.

**Függőség:** REL-007. **Prioritás:** Normál. **Komplexitás:** M.

**Elfogadás:** A fenti viselkedés működő implementációban demonstrálható; érvénytelen bemenet vagy nem jogosult művelet nem módosít adatot. A modulra vonatkozó részletes specifikáció minden kapcsolódó szabálya teljesül.

**TEST-REL-008:** Készíts reprodukálható pozitív és releváns negatív tesztet a fenti konkrét viselkedésre; állapotmódosításnál ellenőrizd a végállapotot és az ismétlést, UI esetén a látható eredményt és mobil használatot. Dokumentáld a fixture-t, lépéseket, elvárt eredményt és tényleges futást.

**DoD:** implementáció, releváns tesztek, lint/typecheck/build, dokumentáció, státuszfrissítés.
