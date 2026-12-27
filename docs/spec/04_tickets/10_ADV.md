# 10. Haladó inventory

## ADV-001 – Kölcsönadás

**Cél / REQ-ADV-001:** Név/dátum, opcionális határidő, részleges, eredeti hely megmarad.

**Függőség:** QR-012. **Prioritás:** Normál. **Komplexitás:** M.

**Elfogadás:** A fenti viselkedés működő implementációban demonstrálható; érvénytelen bemenet vagy nem jogosult művelet nem módosít adatot. A modulra vonatkozó részletes specifikáció minden kapcsolódó szabálya teljesül.

**TEST-ADV-001:** Készíts reprodukálható pozitív és releváns negatív tesztet a fenti konkrét viselkedésre; állapotmódosításnál ellenőrizd a végállapotot és az ismétlést, UI esetén a látható eredményt és mobil használatot. Dokumentáld a fixture-t, lépéseket, elvárt eredményt és tényleges futást.

**DoD:** implementáció, releváns tesztek, lint/typecheck/build, dokumentáció, státuszfrissítés.

## ADV-002 – Visszavétel

**Cél / REQ-ADV-002:** Eredeti vagy új hely, részleges, elérhető készlet helyreáll.

**Függőség:** ADV-001. **Prioritás:** Normál. **Komplexitás:** M.

**Elfogadás:** A fenti viselkedés működő implementációban demonstrálható; érvénytelen bemenet vagy nem jogosult művelet nem módosít adatot. A modulra vonatkozó részletes specifikáció minden kapcsolódó szabálya teljesül.

**TEST-ADV-002:** Készíts reprodukálható pozitív és releváns negatív tesztet a fenti konkrét viselkedésre; állapotmódosításnál ellenőrizd a végállapotot és az ismétlést, UI esetén a látható eredményt és mobil használatot. Dokumentáld a fixture-t, lépéseket, elvárt eredményt és tényleges futást.

**DoD:** implementáció, releváns tesztek, lint/typecheck/build, dokumentáció, státuszfrissítés.

## ADV-003 – Állapotok

**Cél / REQ-ADV-003:** Új/jó/használt/javítandó/hibás; elérhető/használatban/kölcsön/hiányzik.

**Függőség:** ADV-002. **Prioritás:** Normál. **Komplexitás:** M.

**Elfogadás:** A fenti viselkedés működő implementációban demonstrálható; érvénytelen bemenet vagy nem jogosult művelet nem módosít adatot. A modulra vonatkozó részletes specifikáció minden kapcsolódó szabálya teljesül.

**TEST-ADV-003:** Készíts reprodukálható pozitív és releváns negatív tesztet a fenti konkrét viselkedésre; állapotmódosításnál ellenőrizd a végállapotot és az ismétlést, UI esetén a látható eredményt és mobil használatot. Dokumentáld a fixture-t, lépéseket, elvárt eredményt és tényleges futást.

**DoD:** implementáció, releváns tesztek, lint/typecheck/build, dokumentáció, státuszfrissítés.

## ADV-004 – Kölcsön és hiány lista

**Cél / REQ-ADV-004:** Szűrhető, visszavétel/állapotmódosítás, nincs értesítés.

**Függőség:** ADV-003. **Prioritás:** Normál. **Komplexitás:** M.

**Elfogadás:** A fenti viselkedés működő implementációban demonstrálható; érvénytelen bemenet vagy nem jogosult művelet nem módosít adatot. A modulra vonatkozó részletes specifikáció minden kapcsolódó szabálya teljesül.

**TEST-ADV-004:** Készíts reprodukálható pozitív és releváns negatív tesztet a fenti konkrét viselkedésre; állapotmódosításnál ellenőrizd a végállapotot és az ismétlést, UI esetén a látható eredményt és mobil használatot. Dokumentáld a fixture-t, lépéseket, elvárt eredményt és tényleges futást.

**DoD:** implementáció, releváns tesztek, lint/typecheck/build, dokumentáció, státuszfrissítés.

## ADV-005 – Tömeges művelet

**Cél / REQ-ADV-005:** Mozgatás/kategória/címke/archiválás/törlés, megerősítés.

**Függőség:** ADV-004. **Prioritás:** Normál. **Komplexitás:** M.

**Elfogadás:** A fenti viselkedés működő implementációban demonstrálható; érvénytelen bemenet vagy nem jogosult művelet nem módosít adatot. A modulra vonatkozó részletes specifikáció minden kapcsolódó szabálya teljesül.

**TEST-ADV-005:** Készíts reprodukálható pozitív és releváns negatív tesztet a fenti konkrét viselkedésre; állapotmódosításnál ellenőrizd a végállapotot és az ismétlést, UI esetén a látható eredményt és mobil használatot. Dokumentáld a fixture-t, lépéseket, elvárt eredményt és tényleges futást.

**DoD:** implementáció, releváns tesztek, lint/typecheck/build, dokumentáció, státuszfrissítés.

## ADV-006 – Leltár indítás

**Cél / REQ-ADV-006:** Garázs/állvány/polc/QR, snapshot verzió.

**Függőség:** ADV-005. **Prioritás:** Normál. **Komplexitás:** M.

**Elfogadás:** A fenti viselkedés működő implementációban demonstrálható; érvénytelen bemenet vagy nem jogosult művelet nem módosít adatot. A modulra vonatkozó részletes specifikáció minden kapcsolódó szabálya teljesül.

**TEST-ADV-006:** Készíts reprodukálható pozitív és releváns negatív tesztet a fenti konkrét viselkedésre; állapotmódosításnál ellenőrizd a végállapotot és az ismétlést, UI esetén a látható eredményt és mobil használatot. Dokumentáld a fixture-t, lépéseket, elvárt eredményt és tényleges futást.

**DoD:** implementáció, releváns tesztek, lint/typecheck/build, dokumentáció, státuszfrissítés.

## ADV-007 – Leltár munkafolyamat

**Cél / REQ-ADV-007:** Tárgyanként tényleges qty, hiány, új tárgy, progress, offline folytatás.

**Függőség:** ADV-006. **Prioritás:** Normál. **Komplexitás:** M.

**Elfogadás:** A fenti viselkedés működő implementációban demonstrálható; érvénytelen bemenet vagy nem jogosult művelet nem módosít adatot. A modulra vonatkozó részletes specifikáció minden kapcsolódó szabálya teljesül.

**TEST-ADV-007:** Készíts reprodukálható pozitív és releváns negatív tesztet a fenti konkrét viselkedésre; állapotmódosításnál ellenőrizd a végállapotot és az ismétlést, UI esetén a látható eredményt és mobil használatot. Dokumentáld a fixture-t, lépéseket, elvárt eredményt és tényleges futást.

**DoD:** implementáció, releváns tesztek, lint/typecheck/build, dokumentáció, státuszfrissítés.

## ADV-008 – Leltár lezárás

**Cél / REQ-ADV-008:** Előnézet, konfliktus, atomi korrekció, összesítő és előzmény.

**Függőség:** ADV-007. **Prioritás:** Normál. **Komplexitás:** M.

**Elfogadás:** A fenti viselkedés működő implementációban demonstrálható; érvénytelen bemenet vagy nem jogosult művelet nem módosít adatot. A modulra vonatkozó részletes specifikáció minden kapcsolódó szabálya teljesül.

**TEST-ADV-008:** Készíts reprodukálható pozitív és releváns negatív tesztet a fenti konkrét viselkedésre; állapotmódosításnál ellenőrizd a végállapotot és az ismétlést, UI esetén a látható eredményt és mobil használatot. Dokumentáld a fixture-t, lépéseket, elvárt eredményt és tényleges futást.

**DoD:** implementáció, releváns tesztek, lint/typecheck/build, dokumentáció, státuszfrissítés.

## ADV-009 – CSV export

**Cél / REQ-ADV-009:** Teljes/szűrt, helyenként sor, opcionális összesítő, sync jelzés.

**Függőség:** ADV-008. **Prioritás:** Normál. **Komplexitás:** M.

**Elfogadás:** A fenti viselkedés működő implementációban demonstrálható; érvénytelen bemenet vagy nem jogosult művelet nem módosít adatot. A modulra vonatkozó részletes specifikáció minden kapcsolódó szabálya teljesül.

**TEST-ADV-009:** Készíts reprodukálható pozitív és releváns negatív tesztet a fenti konkrét viselkedésre; állapotmódosításnál ellenőrizd a végállapotot és az ismétlést, UI esetén a látható eredményt és mobil használatot. Dokumentáld a fixture-t, lépéseket, elvárt eredményt és tényleges futást.

**DoD:** implementáció, releváns tesztek, lint/typecheck/build, dokumentáció, státuszfrissítés.

## ADV-010 – XLSX export

**Cél / REQ-ADV-010:** Azonos adatok, biztonságos cellatípusok.

**Függőség:** ADV-009. **Prioritás:** Normál. **Komplexitás:** M.

**Elfogadás:** A fenti viselkedés működő implementációban demonstrálható; érvénytelen bemenet vagy nem jogosult művelet nem módosít adatot. A modulra vonatkozó részletes specifikáció minden kapcsolódó szabálya teljesül.

**TEST-ADV-010:** Készíts reprodukálható pozitív és releváns negatív tesztet a fenti konkrét viselkedésre; állapotmódosításnál ellenőrizd a végállapotot és az ismétlést, UI esetén a látható eredményt és mobil használatot. Dokumentáld a fixture-t, lépéseket, elvárt eredményt és tényleges futást.

**DoD:** implementáció, releváns tesztek, lint/typecheck/build, dokumentáció, státuszfrissítés.

## ADV-011 – CSV sablon és mapping

**Cél / REQ-ADV-011:** Magyar oszlopok, példák, előnézet, hely hozzárendelés.

**Függőség:** ADV-010. **Prioritás:** Normál. **Komplexitás:** M.

**Elfogadás:** A fenti viselkedés működő implementációban demonstrálható; érvénytelen bemenet vagy nem jogosult művelet nem módosít adatot. A modulra vonatkozó részletes specifikáció minden kapcsolódó szabálya teljesül.

**TEST-ADV-011:** Készíts reprodukálható pozitív és releváns negatív tesztet a fenti konkrét viselkedésre; állapotmódosításnál ellenőrizd a végállapotot és az ismétlést, UI esetén a látható eredményt és mobil használatot. Dokumentáld a fixture-t, lépéseket, elvárt eredményt és tényleges futást.

**DoD:** implementáció, releváns tesztek, lint/typecheck/build, dokumentáció, státuszfrissítés.

## ADV-012 – Import validáció

**Cél / REQ-ADV-012:** Duplikáció kihagy/növel/új, hibás sor javítás, jóváhagyás, offline outbox.

**Függőség:** ADV-011. **Prioritás:** Normál. **Komplexitás:** M.

**Elfogadás:** A fenti viselkedés működő implementációban demonstrálható; érvénytelen bemenet vagy nem jogosult művelet nem módosít adatot. A modulra vonatkozó részletes specifikáció minden kapcsolódó szabálya teljesül.

**TEST-ADV-012:** Készíts reprodukálható pozitív és releváns negatív tesztet a fenti konkrét viselkedésre; állapotmódosításnál ellenőrizd a végállapotot és az ismétlést, UI esetén a látható eredményt és mobil használatot. Dokumentáld a fixture-t, lépéseket, elvárt eredményt és tényleges futást.

**DoD:** implementáció, releváns tesztek, lint/typecheck/build, dokumentáció, státuszfrissítés.

## ADV-013 – Képletinjektálás

**Cél / REQ-ADV-013:** CSV és XLSX veszélyes szöveg biztonságos exportja.

**Függőség:** ADV-012. **Prioritás:** Normál. **Komplexitás:** M.

**Elfogadás:** A fenti viselkedés működő implementációban demonstrálható; érvénytelen bemenet vagy nem jogosult művelet nem módosít adatot. A modulra vonatkozó részletes specifikáció minden kapcsolódó szabálya teljesül.

**TEST-ADV-013:** Készíts reprodukálható pozitív és releváns negatív tesztet a fenti konkrét viselkedésre; állapotmódosításnál ellenőrizd a végállapotot és az ismétlést, UI esetén a látható eredményt és mobil használatot. Dokumentáld a fixture-t, lépéseket, elvárt eredményt és tényleges futást.

**DoD:** implementáció, releváns tesztek, lint/typecheck/build, dokumentáció, státuszfrissítés.

## ADV-014 – Demo készlet

**Cél / REQ-ADV-014:** Opcionális seed és csak demó rekordok biztonságos törlése.

**Függőség:** ADV-013. **Prioritás:** Normál. **Komplexitás:** M.

**Elfogadás:** A fenti viselkedés működő implementációban demonstrálható; érvénytelen bemenet vagy nem jogosult művelet nem módosít adatot. A modulra vonatkozó részletes specifikáció minden kapcsolódó szabálya teljesül.

**TEST-ADV-014:** Készíts reprodukálható pozitív és releváns negatív tesztet a fenti konkrét viselkedésre; állapotmódosításnál ellenőrizd a végállapotot és az ismétlést, UI esetén a látható eredményt és mobil használatot. Dokumentáld a fixture-t, lépéseket, elvárt eredményt és tényleges futást.

**DoD:** implementáció, releváns tesztek, lint/typecheck/build, dokumentáció, státuszfrissítés.
