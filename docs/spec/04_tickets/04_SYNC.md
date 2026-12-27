# 4. Offline és szinkronizáció

## SYNC-001 – Dexie séma

**Cél / REQ-SYNC-001:** Felhasználó/garázs izoláció, verziózott migráció, reaktív query.

**Függőség:** AUTH-010. **Prioritás:** Kritikus. **Komplexitás:** L.

**Elfogadás:** A fenti viselkedés működő implementációban demonstrálható; érvénytelen bemenet vagy nem jogosult művelet nem módosít adatot. A modulra vonatkozó részletes specifikáció minden kapcsolódó szabálya teljesül.

**TEST-SYNC-001:** Készíts reprodukálható pozitív és releváns negatív tesztet a fenti konkrét viselkedésre; állapotmódosításnál ellenőrizd a végállapotot és az ismétlést, UI esetén a látható eredményt és mobil használatot. Dokumentáld a fixture-t, lépéseket, elvárt eredményt és tényleges futást.

**DoD:** implementáció, releváns tesztek, lint/typecheck/build, dokumentáció, státuszfrissítés.

## SYNC-002 – Első snapshot

**Cél / REQ-SYNC-002:** Teljes jogosult készlet és layout, konzisztens kurzor.

**Függőség:** SYNC-001. **Prioritás:** Kritikus. **Komplexitás:** L.

**Elfogadás:** A fenti viselkedés működő implementációban demonstrálható; érvénytelen bemenet vagy nem jogosult művelet nem módosít adatot. A modulra vonatkozó részletes specifikáció minden kapcsolódó szabálya teljesül.

**TEST-SYNC-002:** Készíts reprodukálható pozitív és releváns negatív tesztet a fenti konkrét viselkedésre; állapotmódosításnál ellenőrizd a végállapotot és az ismétlést, UI esetén a látható eredményt és mobil használatot. Dokumentáld a fixture-t, lépéseket, elvárt eredményt és tényleges futást.

**DoD:** implementáció, releváns tesztek, lint/typecheck/build, dokumentáció, státuszfrissítés.

## SYNC-003 – Outbox

**Cél / REQ-SYNC-003:** Helyi módosítás és UUID művelet egy tranzakcióban.

**Függőség:** SYNC-002. **Prioritás:** Kritikus. **Komplexitás:** L.

**Elfogadás:** A fenti viselkedés működő implementációban demonstrálható; érvénytelen bemenet vagy nem jogosult művelet nem módosít adatot. A modulra vonatkozó részletes specifikáció minden kapcsolódó szabálya teljesül.

**TEST-SYNC-003:** Készíts reprodukálható pozitív és releváns negatív tesztet a fenti konkrét viselkedésre; állapotmódosításnál ellenőrizd a végállapotot és az ismétlést, UI esetén a látható eredményt és mobil használatot. Dokumentáld a fixture-t, lépéseket, elvárt eredményt és tényleges futást.

**DoD:** implementáció, releváns tesztek, lint/typecheck/build, dokumentáció, státuszfrissítés.

## SYNC-004 – Optimista állapot

**Cél / REQ-SYNC-004:** Helyi azonnali megjelenítés, szerver alap és függő műveletek újrajátszása.

**Függőség:** SYNC-003. **Prioritás:** Kritikus. **Komplexitás:** L.

**Elfogadás:** A fenti viselkedés működő implementációban demonstrálható; érvénytelen bemenet vagy nem jogosult művelet nem módosít adatot. A modulra vonatkozó részletes specifikáció minden kapcsolódó szabálya teljesül.

**TEST-SYNC-004:** Készíts reprodukálható pozitív és releváns negatív tesztet a fenti konkrét viselkedésre; állapotmódosításnál ellenőrizd a végállapotot és az ismétlést, UI esetén a látható eredményt és mobil használatot. Dokumentáld a fixture-t, lépéseket, elvárt eredményt és tényleges futást.

**DoD:** implementáció, releváns tesztek, lint/typecheck/build, dokumentáció, státuszfrissítés.

## SYNC-005 – Push

**Cél / REQ-SYNC-005:** Függőségi sorrend, korlátozott batch, egyedi eredmény.

**Függőség:** SYNC-004. **Prioritás:** Kritikus. **Komplexitás:** L.

**Elfogadás:** A fenti viselkedés működő implementációban demonstrálható; érvénytelen bemenet vagy nem jogosult művelet nem módosít adatot. A modulra vonatkozó részletes specifikáció minden kapcsolódó szabálya teljesül.

**TEST-SYNC-005:** Készíts reprodukálható pozitív és releváns negatív tesztet a fenti konkrét viselkedésre; állapotmódosításnál ellenőrizd a végállapotot és az ismétlést, UI esetén a látható eredményt és mobil használatot. Dokumentáld a fixture-t, lépéseket, elvárt eredményt és tényleges futást.

**DoD:** implementáció, releváns tesztek, lint/typecheck/build, dokumentáció, státuszfrissítés.

## SYNC-006 – Pull

**Cél / REQ-SYNC-006:** Tartós kurzor, törlési jelzők, lapozás és atomikus helyi alkalmazás.

**Függőség:** SYNC-005. **Prioritás:** Kritikus. **Komplexitás:** L.

**Elfogadás:** A fenti viselkedés működő implementációban demonstrálható; érvénytelen bemenet vagy nem jogosult művelet nem módosít adatot. A modulra vonatkozó részletes specifikáció minden kapcsolódó szabálya teljesül.

**TEST-SYNC-006:** Készíts reprodukálható pozitív és releváns negatív tesztet a fenti konkrét viselkedésre; állapotmódosításnál ellenőrizd a végállapotot és az ismétlést, UI esetén a látható eredményt és mobil használatot. Dokumentáld a fixture-t, lépéseket, elvárt eredményt és tényleges futást.

**DoD:** implementáció, releváns tesztek, lint/typecheck/build, dokumentáció, státuszfrissítés.

## SYNC-007 – Idempotens retry

**Cél / REQ-SYNC-007:** Elveszett válasz esetén ugyanaz az ID, backoff jitter.

**Függőség:** SYNC-006. **Prioritás:** Kritikus. **Komplexitás:** L.

**Elfogadás:** A fenti viselkedés működő implementációban demonstrálható; érvénytelen bemenet vagy nem jogosult művelet nem módosít adatot. A modulra vonatkozó részletes specifikáció minden kapcsolódó szabálya teljesül.

**TEST-SYNC-007:** Készíts reprodukálható pozitív és releváns negatív tesztet a fenti konkrét viselkedésre; állapotmódosításnál ellenőrizd a végállapotot és az ismétlést, UI esetén a látható eredményt és mobil használatot. Dokumentáld a fixture-t, lépéseket, elvárt eredményt és tényleges futást.

**DoD:** implementáció, releváns tesztek, lint/typecheck/build, dokumentáció, státuszfrissítés.

## SYNC-008 – Trigger

**Cél / REQ-SYNC-008:** Indítás, online, foreground, művelet, 30 mp szükség szerint, Realtime csak jelzés.

**Függőség:** SYNC-007. **Prioritás:** Kritikus. **Komplexitás:** L.

**Elfogadás:** A fenti viselkedés működő implementációban demonstrálható; érvénytelen bemenet vagy nem jogosult művelet nem módosít adatot. A modulra vonatkozó részletes specifikáció minden kapcsolódó szabálya teljesül.

**TEST-SYNC-008:** Készíts reprodukálható pozitív és releváns negatív tesztet a fenti konkrét viselkedésre; állapotmódosításnál ellenőrizd a végállapotot és az ismétlést, UI esetén a látható eredményt és mobil használatot. Dokumentáld a fixture-t, lépéseket, elvárt eredményt és tényleges futást.

**DoD:** implementáció, releváns tesztek, lint/typecheck/build, dokumentáció, státuszfrissítés.

## SYNC-009 – Többlapos koordináció

**Cél / REQ-SYNC-009:** Egy sync vezető, tab kommunikáció és biztonságos failover.

**Függőség:** SYNC-008. **Prioritás:** Kritikus. **Komplexitás:** L.

**Elfogadás:** A fenti viselkedés működő implementációban demonstrálható; érvénytelen bemenet vagy nem jogosult művelet nem módosít adatot. A modulra vonatkozó részletes specifikáció minden kapcsolódó szabálya teljesül.

**TEST-SYNC-009:** Készíts reprodukálható pozitív és releváns negatív tesztet a fenti konkrét viselkedésre; állapotmódosításnál ellenőrizd a végállapotot és az ismétlést, UI esetén a látható eredményt és mobil használatot. Dokumentáld a fixture-t, lépéseket, elvárt eredményt és tényleges futást.

**DoD:** implementáció, releváns tesztek, lint/typecheck/build, dokumentáció, státuszfrissítés.

## SYNC-010 – Delta konfliktus

**Cél / REQ-SYNC-010:** Két növelés összeadódik, negatív kivétel elutasítva.

**Függőség:** SYNC-009. **Prioritás:** Kritikus. **Komplexitás:** L.

**Elfogadás:** A fenti viselkedés működő implementációban demonstrálható; érvénytelen bemenet vagy nem jogosult művelet nem módosít adatot. A modulra vonatkozó részletes specifikáció minden kapcsolódó szabálya teljesül.

**TEST-SYNC-010:** Készíts reprodukálható pozitív és releváns negatív tesztet a fenti konkrét viselkedésre; állapotmódosításnál ellenőrizd a végállapotot és az ismétlést, UI esetén a látható eredményt és mobil használatot. Dokumentáld a fixture-t, lépéseket, elvárt eredményt és tényleges futást.

**DoD:** implementáció, releváns tesztek, lint/typecheck/build, dokumentáció, státuszfrissítés.

## SYNC-011 – Mezőkonfliktus

**Cél / REQ-SYNC-011:** Eltérő mezők merge, azonos mező döntés, törlés nyer.

**Függőség:** SYNC-010. **Prioritás:** Kritikus. **Komplexitás:** L.

**Elfogadás:** A fenti viselkedés működő implementációban demonstrálható; érvénytelen bemenet vagy nem jogosult művelet nem módosít adatot. A modulra vonatkozó részletes specifikáció minden kapcsolódó szabálya teljesül.

**TEST-SYNC-011:** Készíts reprodukálható pozitív és releváns negatív tesztet a fenti konkrét viselkedésre; állapotmódosításnál ellenőrizd a végállapotot és az ismétlést, UI esetén a látható eredményt és mobil használatot. Dokumentáld a fixture-t, lépéseket, elvárt eredményt és tényleges futást.

**DoD:** implementáció, releváns tesztek, lint/typecheck/build, dokumentáció, státuszfrissítés.

## SYNC-012 – Layout és doboz konfliktus

**Cél / REQ-SYNC-012:** Verzió és részfa ellenőrzés, választható hely.

**Függőség:** SYNC-011. **Prioritás:** Kritikus. **Komplexitás:** L.

**Elfogadás:** A fenti viselkedés működő implementációban demonstrálható; érvénytelen bemenet vagy nem jogosult művelet nem módosít adatot. A modulra vonatkozó részletes specifikáció minden kapcsolódó szabálya teljesül.

**TEST-SYNC-012:** Készíts reprodukálható pozitív és releváns negatív tesztet a fenti konkrét viselkedésre; állapotmódosításnál ellenőrizd a végállapotot és az ismétlést, UI esetén a látható eredményt és mobil használatot. Dokumentáld a fixture-t, lépéseket, elvárt eredményt és tényleges futást.

**DoD:** implementáció, releváns tesztek, lint/typecheck/build, dokumentáció, státuszfrissítés.

## SYNC-013 – Leltár konfliktus

**Cél / REQ-SYNC-013:** Kiinduló verzió és újraegyeztetés.

**Függőség:** SYNC-012. **Prioritás:** Kritikus. **Komplexitás:** L.

**Elfogadás:** A fenti viselkedés működő implementációban demonstrálható; érvénytelen bemenet vagy nem jogosult művelet nem módosít adatot. A modulra vonatkozó részletes specifikáció minden kapcsolódó szabálya teljesül.

**TEST-SYNC-013:** Készíts reprodukálható pozitív és releváns negatív tesztet a fenti konkrét viselkedésre; állapotmódosításnál ellenőrizd a végállapotot és az ismétlést, UI esetén a látható eredményt és mobil használatot. Dokumentáld a fixture-t, lépéseket, elvárt eredményt és tényleges futást.

**DoD:** implementáció, releváns tesztek, lint/typecheck/build, dokumentáció, státuszfrissítés.

## SYNC-014 – Konfliktusközpont

**Cél / REQ-SYNC-014:** Helyi/szerver érték, függő blokkolás csak érintetteknél, új ID javításkor.

**Függőség:** SYNC-013. **Prioritás:** Kritikus. **Komplexitás:** L.

**Elfogadás:** A fenti viselkedés működő implementációban demonstrálható; érvénytelen bemenet vagy nem jogosult művelet nem módosít adatot. A modulra vonatkozó részletes specifikáció minden kapcsolódó szabálya teljesül.

**TEST-SYNC-014:** Készíts reprodukálható pozitív és releváns negatív tesztet a fenti konkrét viselkedésre; állapotmódosításnál ellenőrizd a végállapotot és az ismétlést, UI esetén a látható eredményt és mobil használatot. Dokumentáld a fixture-t, lépéseket, elvárt eredményt és tényleges futást.

**DoD:** implementáció, releváns tesztek, lint/typecheck/build, dokumentáció, státuszfrissítés.

## SYNC-015 – Sync panel

**Cél / REQ-SYNC-015:** Utolsó siker, függő szám/lista, manuális sync, helyi mentve állapot.

**Függőség:** SYNC-014. **Prioritás:** Kritikus. **Komplexitás:** L.

**Elfogadás:** A fenti viselkedés működő implementációban demonstrálható; érvénytelen bemenet vagy nem jogosult művelet nem módosít adatot. A modulra vonatkozó részletes specifikáció minden kapcsolódó szabálya teljesül.

**TEST-SYNC-015:** Készíts reprodukálható pozitív és releváns negatív tesztet a fenti konkrét viselkedésre; állapotmódosításnál ellenőrizd a végállapotot és az ismétlést, UI esetén a látható eredményt és mobil használatot. Dokumentáld a fixture-t, lépéseket, elvárt eredményt és tényleges futást.

**DoD:** implementáció, releváns tesztek, lint/typecheck/build, dokumentáció, státuszfrissítés.

## SYNC-016 – Visszavonás

**Cél / REQ-SYNC-016:** Csak biztosan el nem küldött függőségmentes művelet vagy ellenművelet.

**Függőség:** SYNC-015. **Prioritás:** Kritikus. **Komplexitás:** L.

**Elfogadás:** A fenti viselkedés működő implementációban demonstrálható; érvénytelen bemenet vagy nem jogosult művelet nem módosít adatot. A modulra vonatkozó részletes specifikáció minden kapcsolódó szabálya teljesül.

**TEST-SYNC-016:** Készíts reprodukálható pozitív és releváns negatív tesztet a fenti konkrét viselkedésre; állapotmódosításnál ellenőrizd a végállapotot és az ismétlést, UI esetén a látható eredményt és mobil használatot. Dokumentáld a fixture-t, lépéseket, elvárt eredményt és tényleges futást.

**DoD:** implementáció, releváns tesztek, lint/typecheck/build, dokumentáció, státuszfrissítés.

## SYNC-017 – Újraszinkron

**Cél / REQ-SYNC-017:** Függő outbox megőrzése, régi kurzor snapshot, lejárt ID nem fut vakon.

**Függőség:** SYNC-016. **Prioritás:** Kritikus. **Komplexitás:** L.

**Elfogadás:** A fenti viselkedés működő implementációban demonstrálható; érvénytelen bemenet vagy nem jogosult művelet nem módosít adatot. A modulra vonatkozó részletes specifikáció minden kapcsolódó szabálya teljesül.

**TEST-SYNC-017:** Készíts reprodukálható pozitív és releváns negatív tesztet a fenti konkrét viselkedésre; állapotmódosításnál ellenőrizd a végállapotot és az ismétlést, UI esetén a látható eredményt és mobil használatot. Dokumentáld a fixture-t, lépéseket, elvárt eredményt és tényleges futást.

**DoD:** implementáció, releváns tesztek, lint/typecheck/build, dokumentáció, státuszfrissítés.

## SYNC-018 – Tárhely és teszt

**Cél / REQ-SYNC-018:** Persist kérés ahol lehet, quota kezelés, hálózatvesztés és két kliens teszt.

**Függőség:** SYNC-017. **Prioritás:** Kritikus. **Komplexitás:** L.

**Elfogadás:** A fenti viselkedés működő implementációban demonstrálható; érvénytelen bemenet vagy nem jogosult művelet nem módosít adatot. A modulra vonatkozó részletes specifikáció minden kapcsolódó szabálya teljesül.

**TEST-SYNC-018:** Készíts reprodukálható pozitív és releváns negatív tesztet a fenti konkrét viselkedésre; állapotmódosításnál ellenőrizd a végállapotot és az ismétlést, UI esetén a látható eredményt és mobil használatot. Dokumentáld a fixture-t, lépéseket, elvárt eredményt és tényleges futást.

**DoD:** implementáció, releváns tesztek, lint/typecheck/build, dokumentáció, státuszfrissítés.
