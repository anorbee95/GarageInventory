# 12. PWA és vizuális finomhangolás

## PWA-001 – Manifest és ikon

**Cél / REQ-PWA-001:** Garage Pro standalone, grafit/narancs garázs logó, favicon, maskable/apple ikon.

**Függőség:** DASH-008. **Prioritás:** Magas. **Komplexitás:** M.

**Elfogadás:** A fenti viselkedés működő implementációban demonstrálható; érvénytelen bemenet vagy nem jogosult művelet nem módosít adatot. A modulra vonatkozó részletes specifikáció minden kapcsolódó szabálya teljesül.

**TEST-PWA-001:** Készíts reprodukálható pozitív és releváns negatív tesztet a fenti konkrét viselkedésre; állapotmódosításnál ellenőrizd a végállapotot és az ismétlést, UI esetén a látható eredményt és mobil használatot. Dokumentáld a fixture-t, lépéseket, elvárt eredményt és tényleges futást.

**DoD:** implementáció, releváns tesztek, lint/typecheck/build, dokumentáció, státuszfrissítés.

## PWA-002 – Safe area

**Cél / REQ-PWA-002:** viewport-fit cover, Dynamic Island alatt kezelők, Home Indicator fölött gombok.

**Függőség:** PWA-001. **Prioritás:** Magas. **Komplexitás:** M.

**Elfogadás:** A fenti viselkedés működő implementációban demonstrálható; érvénytelen bemenet vagy nem jogosult művelet nem módosít adatot. A modulra vonatkozó részletes specifikáció minden kapcsolódó szabálya teljesül.

**TEST-PWA-002:** Készíts reprodukálható pozitív és releváns negatív tesztet a fenti konkrét viselkedésre; állapotmódosításnál ellenőrizd a végállapotot és az ismétlést, UI esetén a látható eredményt és mobil használatot. Dokumentáld a fixture-t, lépéseket, elvárt eredményt és tényleges futást.

**DoD:** implementáció, releváns tesztek, lint/typecheck/build, dokumentáció, státuszfrissítés.

## PWA-003 – Billentyűzet és scroll

**Cél / REQ-PWA-003:** 16px input, zoom megmarad, nav rejtés űrlapnál, 3D scroll izoláció.

**Függőség:** PWA-002. **Prioritás:** Magas. **Komplexitás:** M.

**Elfogadás:** A fenti viselkedés működő implementációban demonstrálható; érvénytelen bemenet vagy nem jogosult művelet nem módosít adatot. A modulra vonatkozó részletes specifikáció minden kapcsolódó szabálya teljesül.

**TEST-PWA-003:** Készíts reprodukálható pozitív és releváns negatív tesztet a fenti konkrét viselkedésre; állapotmódosításnál ellenőrizd a végállapotot és az ismétlést, UI esetén a látható eredményt és mobil használatot. Dokumentáld a fixture-t, lépéseket, elvárt eredményt és tényleges futást.

**DoD:** implementáció, releváns tesztek, lint/typecheck/build, dokumentáció, státuszfrissítés.

## PWA-004 – Adaptív UI

**Cél / REQ-PWA-004:** Álló/fekvő, tablet, desktop resize panel, sidebar collapse.

**Függőség:** PWA-003. **Prioritás:** Magas. **Komplexitás:** M.

**Elfogadás:** A fenti viselkedés működő implementációban demonstrálható; érvénytelen bemenet vagy nem jogosult művelet nem módosít adatot. A modulra vonatkozó részletes specifikáció minden kapcsolódó szabálya teljesül.

**TEST-PWA-004:** Készíts reprodukálható pozitív és releváns negatív tesztet a fenti konkrét viselkedésre; állapotmódosításnál ellenőrizd a végállapotot és az ismétlést, UI esetén a látható eredményt és mobil használatot. Dokumentáld a fixture-t, lépéseket, elvárt eredményt és tényleges futást.

**DoD:** implementáció, releváns tesztek, lint/typecheck/build, dokumentáció, státuszfrissítés.

## PWA-005 – Témák és animáció

**Cél / REQ-PWA-005:** Rendszer/világos/sötét, 150–250ms, reduced motion, normál/nagy betű.

**Függőség:** PWA-004. **Prioritás:** Magas. **Komplexitás:** M.

**Elfogadás:** A fenti viselkedés működő implementációban demonstrálható; érvénytelen bemenet vagy nem jogosult művelet nem módosít adatot. A modulra vonatkozó részletes specifikáció minden kapcsolódó szabálya teljesül.

**TEST-PWA-005:** Készíts reprodukálható pozitív és releváns negatív tesztet a fenti konkrét viselkedésre; állapotmódosításnál ellenőrizd a végállapotot és az ismétlést, UI esetén a látható eredményt és mobil használatot. Dokumentáld a fixture-t, lépéseket, elvárt eredményt és tényleges futást.

**DoD:** implementáció, releváns tesztek, lint/typecheck/build, dokumentáció, státuszfrissítés.

## PWA-006 – Workbox

**Cél / REQ-PWA-006:** Verziózott precache, network-first navigáció és konzisztens offline shell.

**Függőség:** PWA-005. **Prioritás:** Magas. **Komplexitás:** M.

**Elfogadás:** A fenti viselkedés működő implementációban demonstrálható; érvénytelen bemenet vagy nem jogosult művelet nem módosít adatot. A modulra vonatkozó részletes specifikáció minden kapcsolódó szabálya teljesül.

**TEST-PWA-006:** Készíts reprodukálható pozitív és releváns negatív tesztet a fenti konkrét viselkedésre; állapotmódosításnál ellenőrizd a végállapotot és az ismétlést, UI esetén a látható eredményt és mobil használatot. Dokumentáld a fixture-t, lépéseket, elvárt eredményt és tényleges futást.

**DoD:** implementáció, releváns tesztek, lint/typecheck/build, dokumentáció, státuszfrissítés.

## PWA-007 – Frissítés

**Cél / REQ-PWA-007:** Jóváhagyás biztonságos ponton, dirty form/outbox megőrzés, egyszeri 404 recovery.

**Függőség:** PWA-006. **Prioritás:** Magas. **Komplexitás:** M.

**Elfogadás:** A fenti viselkedés működő implementációban demonstrálható; érvénytelen bemenet vagy nem jogosult művelet nem módosít adatot. A modulra vonatkozó részletes specifikáció minden kapcsolódó szabálya teljesül.

**TEST-PWA-007:** Készíts reprodukálható pozitív és releváns negatív tesztet a fenti konkrét viselkedésre; állapotmódosításnál ellenőrizd a végállapotot és az ismétlést, UI esetén a látható eredményt és mobil használatot. Dokumentáld a fixture-t, lépéseket, elvárt eredményt és tényleges futást.

**DoD:** implementáció, releváns tesztek, lint/typecheck/build, dokumentáció, státuszfrissítés.

## PWA-008 – Offline indítás

**Cél / REQ-PWA-008:** Minden szükséges modul/asset előkészítése, újraindítás repülő módban.

**Függőség:** PWA-007. **Prioritás:** Magas. **Komplexitás:** M.

**Elfogadás:** A fenti viselkedés működő implementációban demonstrálható; érvénytelen bemenet vagy nem jogosult művelet nem módosít adatot. A modulra vonatkozó részletes specifikáció minden kapcsolódó szabálya teljesül.

**TEST-PWA-008:** Készíts reprodukálható pozitív és releváns negatív tesztet a fenti konkrét viselkedésre; állapotmódosításnál ellenőrizd a végállapotot és az ismétlést, UI esetén a látható eredményt és mobil használatot. Dokumentáld a fixture-t, lépéseket, elvárt eredményt és tényleges futást.

**DoD:** implementáció, releváns tesztek, lint/typecheck/build, dokumentáció, státuszfrissítés.

## PWA-009 – Cache kezelés

**Cél / REQ-PWA-009:** Nem törölhet unsynced adatot, manuális update, build ID, changelog.

**Függőség:** PWA-008. **Prioritás:** Magas. **Komplexitás:** M.

**Elfogadás:** A fenti viselkedés működő implementációban demonstrálható; érvénytelen bemenet vagy nem jogosult művelet nem módosít adatot. A modulra vonatkozó részletes specifikáció minden kapcsolódó szabálya teljesül.

**TEST-PWA-009:** Készíts reprodukálható pozitív és releváns negatív tesztet a fenti konkrét viselkedésre; állapotmódosításnál ellenőrizd a végállapotot és az ismétlést, UI esetén a látható eredményt és mobil használatot. Dokumentáld a fixture-t, lépéseket, elvárt eredményt és tényleges futást.

**DoD:** implementáció, releváns tesztek, lint/typecheck/build, dokumentáció, státuszfrissítés.

## PWA-010 – Diagnosztika

**Cél / REQ-PWA-010:** Kapcsolat/tárhely/WebGL/sync, érzékeny adat nélkül.

**Függőség:** PWA-009. **Prioritás:** Magas. **Komplexitás:** M.

**Elfogadás:** A fenti viselkedés működő implementációban demonstrálható; érvénytelen bemenet vagy nem jogosult művelet nem módosít adatot. A modulra vonatkozó részletes specifikáció minden kapcsolódó szabálya teljesül.

**TEST-PWA-010:** Készíts reprodukálható pozitív és releváns negatív tesztet a fenti konkrét viselkedésre; állapotmódosításnál ellenőrizd a végállapotot és az ismétlést, UI esetén a látható eredményt és mobil használatot. Dokumentáld a fixture-t, lépéseket, elvárt eredményt és tényleges futást.

**DoD:** implementáció, releváns tesztek, lint/typecheck/build, dokumentáció, státuszfrissítés.

## PWA-011 – Telepítési útmutató

**Cél / REQ-PWA-011:** Safari és desktop, standalone esetén rejtett.

**Függőség:** PWA-010. **Prioritás:** Magas. **Komplexitás:** M.

**Elfogadás:** A fenti viselkedés működő implementációban demonstrálható; érvénytelen bemenet vagy nem jogosult művelet nem módosít adatot. A modulra vonatkozó részletes specifikáció minden kapcsolódó szabálya teljesül.

**TEST-PWA-011:** Készíts reprodukálható pozitív és releváns negatív tesztet a fenti konkrét viselkedésre; állapotmódosításnál ellenőrizd a végállapotot és az ismétlést, UI esetén a látható eredményt és mobil használatot. Dokumentáld a fixture-t, lépéseket, elvárt eredményt és tényleges futást.

**DoD:** implementáció, releváns tesztek, lint/typecheck/build, dokumentáció, státuszfrissítés.

## PWA-012 – Akadálymentesítés

**Cél / REQ-PWA-012:** WCAG 2.2 AA cél, VoiceOver alternatíva, fókusz, szöveges állapot.

**Függőség:** PWA-011. **Prioritás:** Magas. **Komplexitás:** M.

**Elfogadás:** A fenti viselkedés működő implementációban demonstrálható; érvénytelen bemenet vagy nem jogosult művelet nem módosít adatot. A modulra vonatkozó részletes specifikáció minden kapcsolódó szabálya teljesül.

**TEST-PWA-012:** Készíts reprodukálható pozitív és releváns negatív tesztet a fenti konkrét viselkedésre; állapotmódosításnál ellenőrizd a végállapotot és az ismétlést, UI esetén a látható eredményt és mobil használatot. Dokumentáld a fixture-t, lépéseket, elvárt eredményt és tényleges futást.

**DoD:** implementáció, releváns tesztek, lint/typecheck/build, dokumentáció, státuszfrissítés.
