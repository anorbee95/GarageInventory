# 5. Inventory alapfunkciók

## INV-001 – Tárgy felvétel

**Cél / REQ-INV-001:** Név/hely kötelező, alap 1 db, kategória/megjegyzés opcionális.

**Függőség:** SYNC-018. **Prioritás:** Magas. **Komplexitás:** M.

**Elfogadás:** A fenti viselkedés működő implementációban demonstrálható; érvénytelen bemenet vagy nem jogosult művelet nem módosít adatot. A modulra vonatkozó részletes specifikáció minden kapcsolódó szabálya teljesül.

**TEST-INV-001:** Készíts reprodukálható pozitív és releváns negatív tesztet a fenti konkrét viselkedésre; állapotmódosításnál ellenőrizd a végállapotot és az ismétlést, UI esetén a látható eredményt és mobil használatot. Dokumentáld a fixture-t, lépéseket, elvárt eredményt és tényleges futást.

**DoD:** implementáció, releváns tesztek, lint/typecheck/build, dokumentáció, státuszfrissítés.

## INV-002 – Tárgyadatlap

**Cél / REQ-INV-002:** Helyenként készlet, ikon/szín, vásárlási dátum, állapot, címke, szöveges egyedi mező.

**Függőség:** INV-001. **Prioritás:** Magas. **Komplexitás:** M.

**Elfogadás:** A fenti viselkedés működő implementációban demonstrálható; érvénytelen bemenet vagy nem jogosult művelet nem módosít adatot. A modulra vonatkozó részletes specifikáció minden kapcsolódó szabálya teljesül.

**TEST-INV-002:** Készíts reprodukálható pozitív és releváns negatív tesztet a fenti konkrét viselkedésre; állapotmódosításnál ellenőrizd a végállapotot és az ismétlést, UI esetén a látható eredményt és mobil használatot. Dokumentáld a fixture-t, lépéseket, elvárt eredményt és tényleges futást.

**DoD:** implementáció, releváns tesztek, lint/typecheck/build, dokumentáció, státuszfrissítés.

## INV-003 – Készlet gyorsgomb

**Cél / REQ-INV-003:** ±1/5/10, egyedi egész, negatív tiltás.

**Függőség:** INV-002. **Prioritás:** Magas. **Komplexitás:** M.

**Elfogadás:** A fenti viselkedés működő implementációban demonstrálható; érvénytelen bemenet vagy nem jogosult művelet nem módosít adatot. A modulra vonatkozó részletes specifikáció minden kapcsolódó szabálya teljesül.

**TEST-INV-003:** Készíts reprodukálható pozitív és releváns negatív tesztet a fenti konkrét viselkedésre; állapotmódosításnál ellenőrizd a végállapotot és az ismétlést, UI esetén a látható eredményt és mobil használatot. Dokumentáld a fixture-t, lépéseket, elvárt eredményt és tényleges futást.

**DoD:** implementáció, releváns tesztek, lint/typecheck/build, dokumentáció, státuszfrissítés.

## INV-004 – Készletkorrekció

**Cél / REQ-INV-004:** Tényleges mennyiség, audit, verzió.

**Függőség:** INV-003. **Prioritás:** Magas. **Komplexitás:** M.

**Elfogadás:** A fenti viselkedés működő implementációban demonstrálható; érvénytelen bemenet vagy nem jogosult művelet nem módosít adatot. A modulra vonatkozó részletes specifikáció minden kapcsolódó szabálya teljesül.

**TEST-INV-004:** Készíts reprodukálható pozitív és releváns negatív tesztet a fenti konkrét viselkedésre; állapotmódosításnál ellenőrizd a végállapotot és az ismétlést, UI esetén a látható eredményt és mobil használatot. Dokumentáld a fixture-t, lépéseket, elvárt eredményt és tényleges futást.

**DoD:** implementáció, releváns tesztek, lint/typecheck/build, dokumentáció, státuszfrissítés.

## INV-005 – Mozgatás

**Cél / REQ-INV-005:** Részleges és teljes, célhely összevonás.

**Függőség:** INV-004. **Prioritás:** Magas. **Komplexitás:** M.

**Elfogadás:** A fenti viselkedés működő implementációban demonstrálható; érvénytelen bemenet vagy nem jogosult művelet nem módosít adatot. A modulra vonatkozó részletes specifikáció minden kapcsolódó szabálya teljesül.

**TEST-INV-005:** Készíts reprodukálható pozitív és releváns negatív tesztet a fenti konkrét viselkedésre; állapotmódosításnál ellenőrizd a végállapotot és az ismétlést, UI esetén a látható eredményt és mobil használatot. Dokumentáld a fixture-t, lépéseket, elvárt eredményt és tényleges futást.

**DoD:** implementáció, releváns tesztek, lint/typecheck/build, dokumentáció, státuszfrissítés.

## INV-006 – Doboz létrehozás

**Cél / REQ-INV-006:** Típus/szín/ikon/név/hely/megjegyzés, automatikus szerkeszthető azonosító.

**Függőség:** INV-005. **Prioritás:** Magas. **Komplexitás:** M.

**Elfogadás:** A fenti viselkedés működő implementációban demonstrálható; érvénytelen bemenet vagy nem jogosult művelet nem módosít adatot. A modulra vonatkozó részletes specifikáció minden kapcsolódó szabálya teljesül.

**TEST-INV-006:** Készíts reprodukálható pozitív és releváns negatív tesztet a fenti konkrét viselkedésre; állapotmódosításnál ellenőrizd a végállapotot és az ismétlést, UI esetén a látható eredményt és mobil használatot. Dokumentáld a fixture-t, lépéseket, elvárt eredményt és tényleges futást.

**DoD:** implementáció, releváns tesztek, lint/typecheck/build, dokumentáció, státuszfrissítés.

## INV-007 – Doboz tartalom

**Cél / REQ-INV-007:** Kereshető hierarchia, max 3, üres doboz és üres duplikáció.

**Függőség:** INV-006. **Prioritás:** Magas. **Komplexitás:** M.

**Elfogadás:** A fenti viselkedés működő implementációban demonstrálható; érvénytelen bemenet vagy nem jogosult művelet nem módosít adatot. A modulra vonatkozó részletes specifikáció minden kapcsolódó szabálya teljesül.

**TEST-INV-007:** Készíts reprodukálható pozitív és releváns negatív tesztet a fenti konkrét viselkedésre; állapotmódosításnál ellenőrizd a végállapotot és az ismétlést, UI esetén a látható eredményt és mobil használatot. Dokumentáld a fixture-t, lépéseket, elvárt eredményt és tényleges futást.

**DoD:** implementáció, releváns tesztek, lint/typecheck/build, dokumentáció, státuszfrissítés.

## INV-008 – Doboz mozgatás

**Cél / REQ-INV-008:** Tartalom származtatott helye, egyetlen művelet.

**Függőség:** INV-007. **Prioritás:** Magas. **Komplexitás:** M.

**Elfogadás:** A fenti viselkedés működő implementációban demonstrálható; érvénytelen bemenet vagy nem jogosult művelet nem módosít adatot. A modulra vonatkozó részletes specifikáció minden kapcsolódó szabálya teljesül.

**TEST-INV-008:** Készíts reprodukálható pozitív és releváns negatív tesztet a fenti konkrét viselkedésre; állapotmódosításnál ellenőrizd a végállapotot és az ismétlést, UI esetén a látható eredményt és mobil használatot. Dokumentáld a fixture-t, lépéseket, elvárt eredményt és tényleges futást.

**DoD:** implementáció, releváns tesztek, lint/typecheck/build, dokumentáció, státuszfrissítés.

## INV-009 – Kategóriák

**Cél / REQ-INV-009:** 15 seed, két szint, kézi sorrend, törléskor átsorolás.

**Függőség:** INV-008. **Prioritás:** Magas. **Komplexitás:** M.

**Elfogadás:** A fenti viselkedés működő implementációban demonstrálható; érvénytelen bemenet vagy nem jogosult művelet nem módosít adatot. A modulra vonatkozó részletes specifikáció minden kapcsolódó szabálya teljesül.

**TEST-INV-009:** Készíts reprodukálható pozitív és releváns negatív tesztet a fenti konkrét viselkedésre; állapotmódosításnál ellenőrizd a végállapotot és az ismétlést, UI esetén a látható eredményt és mobil használatot. Dokumentáld a fixture-t, lépéseket, elvárt eredményt és tényleges futást.

**DoD:** implementáció, releváns tesztek, lint/typecheck/build, dokumentáció, státuszfrissítés.

## INV-010 – Ikonok és színek

**Cél / REQ-INV-010:** Legalább 100 kereshető ikon, előre definiált paletta, felülírás.

**Függőség:** INV-009. **Prioritás:** Magas. **Komplexitás:** M.

**Elfogadás:** A fenti viselkedés működő implementációban demonstrálható; érvénytelen bemenet vagy nem jogosult művelet nem módosít adatot. A modulra vonatkozó részletes specifikáció minden kapcsolódó szabálya teljesül.

**TEST-INV-010:** Készíts reprodukálható pozitív és releváns negatív tesztet a fenti konkrét viselkedésre; állapotmódosításnál ellenőrizd a végállapotot és az ismétlést, UI esetén a látható eredményt és mobil használatot. Dokumentáld a fixture-t, lépéseket, elvárt eredményt és tényleges futást.

**DoD:** implementáció, releváns tesztek, lint/typecheck/build, dokumentáció, státuszfrissítés.

## INV-011 – Címkék és mezők

**Cél / REQ-INV-011:** Több címke, kategóriafüggő egyszerű szövegmező.

**Függőség:** INV-010. **Prioritás:** Magas. **Komplexitás:** M.

**Elfogadás:** A fenti viselkedés működő implementációban demonstrálható; érvénytelen bemenet vagy nem jogosult művelet nem módosít adatot. A modulra vonatkozó részletes specifikáció minden kapcsolódó szabálya teljesül.

**TEST-INV-011:** Készíts reprodukálható pozitív és releváns negatív tesztet a fenti konkrét viselkedésre; állapotmódosításnál ellenőrizd a végállapotot és az ismétlést, UI esetén a látható eredményt és mobil használatot. Dokumentáld a fixture-t, lépéseket, elvárt eredményt és tényleges futást.

**DoD:** implementáció, releváns tesztek, lint/typecheck/build, dokumentáció, státuszfrissítés.

## INV-012 – Archiválás

**Cél / REQ-INV-012:** Nulla és archivált alapból rejtett, visszaaktiválás.

**Függőség:** INV-011. **Prioritás:** Magas. **Komplexitás:** M.

**Elfogadás:** A fenti viselkedés működő implementációban demonstrálható; érvénytelen bemenet vagy nem jogosult művelet nem módosít adatot. A modulra vonatkozó részletes specifikáció minden kapcsolódó szabálya teljesül.

**TEST-INV-012:** Készíts reprodukálható pozitív és releváns negatív tesztet a fenti konkrét viselkedésre; állapotmódosításnál ellenőrizd a végállapotot és az ismétlést, UI esetén a látható eredményt és mobil használatot. Dokumentáld a fixture-t, lépéseket, elvárt eredményt és tényleges futást.

**DoD:** implementáció, releváns tesztek, lint/typecheck/build, dokumentáció, státuszfrissítés.

## INV-013 – Végleges törlés

**Cél / REQ-INV-013:** Megerősítés, nincs undo/lomtár, aktív kölcsön tilt.

**Függőség:** INV-012. **Prioritás:** Magas. **Komplexitás:** M.

**Elfogadás:** A fenti viselkedés működő implementációban demonstrálható; érvénytelen bemenet vagy nem jogosult művelet nem módosít adatot. A modulra vonatkozó részletes specifikáció minden kapcsolódó szabálya teljesül.

**TEST-INV-013:** Készíts reprodukálható pozitív és releváns negatív tesztet a fenti konkrét viselkedésre; állapotmódosításnál ellenőrizd a végállapotot és az ismétlést, UI esetén a látható eredményt és mobil használatot. Dokumentáld a fixture-t, lépéseket, elvárt eredményt és tényleges futást.

**DoD:** implementáció, releváns tesztek, lint/typecheck/build, dokumentáció, státuszfrissítés.

## INV-014 – Előzmények

**Cél / REQ-INV-014:** Adatlapon ki/mikor/típus, létrehozó és utolsó készletmódosító.

**Függőség:** INV-013. **Prioritás:** Magas. **Komplexitás:** M.

**Elfogadás:** A fenti viselkedés működő implementációban demonstrálható; érvénytelen bemenet vagy nem jogosult művelet nem módosít adatot. A modulra vonatkozó részletes specifikáció minden kapcsolódó szabálya teljesül.

**TEST-INV-014:** Készíts reprodukálható pozitív és releváns negatív tesztet a fenti konkrét viselkedésre; állapotmódosításnál ellenőrizd a végállapotot és az ismétlést, UI esetén a látható eredményt és mobil használatot. Dokumentáld a fixture-t, lépéseket, elvárt eredményt és tényleges futást.

**DoD:** implementáció, releváns tesztek, lint/typecheck/build, dokumentáció, státuszfrissítés.

## INV-015 – Duplikáció

**Cél / REQ-INV-015:** Szerkeszthető másolat, hasonló név figyelmeztetés.

**Függőség:** INV-014. **Prioritás:** Magas. **Komplexitás:** M.

**Elfogadás:** A fenti viselkedés működő implementációban demonstrálható; érvénytelen bemenet vagy nem jogosult művelet nem módosít adatot. A modulra vonatkozó részletes specifikáció minden kapcsolódó szabálya teljesül.

**TEST-INV-015:** Készíts reprodukálható pozitív és releváns negatív tesztet a fenti konkrét viselkedésre; állapotmódosításnál ellenőrizd a végállapotot és az ismétlést, UI esetén a látható eredményt és mobil használatot. Dokumentáld a fixture-t, lépéseket, elvárt eredményt és tényleges futást.

**DoD:** implementáció, releváns tesztek, lint/typecheck/build, dokumentáció, státuszfrissítés.

## INV-016 – Gyors felvétel

**Cél / REQ-INV-016:** Polcról előtöltött hely, mentés és következő, Elhelyezésre vár virtuális hely.

**Függőség:** INV-015. **Prioritás:** Magas. **Komplexitás:** M.

**Elfogadás:** A fenti viselkedés működő implementációban demonstrálható; érvénytelen bemenet vagy nem jogosult művelet nem módosít adatot. A modulra vonatkozó részletes specifikáció minden kapcsolódó szabálya teljesül.

**TEST-INV-016:** Készíts reprodukálható pozitív és releváns negatív tesztet a fenti konkrét viselkedésre; állapotmódosításnál ellenőrizd a végállapotot és az ismétlést, UI esetén a látható eredményt és mobil használatot. Dokumentáld a fixture-t, lépéseket, elvárt eredményt és tényleges futást.

**DoD:** implementáció, releváns tesztek, lint/typecheck/build, dokumentáció, státuszfrissítés.
