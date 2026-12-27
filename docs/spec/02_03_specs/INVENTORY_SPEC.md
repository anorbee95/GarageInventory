# Inventory alapfunkciók

15 kategória: Szerszámok, Gépek, Csavarok, Villamosság, Autós, Kertészet, Festés, Építőanyag, Sport, Szezonális, Tisztítás, Háztartás, Kábelek, Gyerekholmik, Egyéb. Nincs gyári szám, vételár, becsült érték, garancia, fotó, márka/modell alapmező. Darab kizárólag egész. Doboz típus: műanyag, karton, szerszámosláda, rekesz, egyéb. Tárgy állapota opcionális. Kedvencek személyesek. Előzmény csak tárgyadatlapon, nincs központi aktivitásnapló. Undo csak visszafordítható műveletnél.

## Kötelező követelmények
- REQ-INV-001: Név/hely kötelező, alap 1 db, kategória/megjegyzés opcionális
- REQ-INV-002: Helyenként készlet, ikon/szín, vásárlási dátum, állapot, címke, szöveges egyedi mező
- REQ-INV-003: ±1/5/10, egyedi egész, negatív tiltás
- REQ-INV-004: Tényleges mennyiség, audit, verzió
- REQ-INV-005: Részleges és teljes, célhely összevonás
- REQ-INV-006: Típus/szín/ikon/név/hely/megjegyzés, automatikus szerkeszthető azonosító
- REQ-INV-007: Kereshető hierarchia, max 3, üres doboz és üres duplikáció
- REQ-INV-008: Tartalom származtatott helye, egyetlen művelet
- REQ-INV-009: 15 seed, két szint, kézi sorrend, törléskor átsorolás
- REQ-INV-010: Legalább 100 kereshető ikon, előre definiált paletta, felülírás
- REQ-INV-011: Több címke, kategóriafüggő egyszerű szövegmező
- REQ-INV-012: Nulla és archivált alapból rejtett, visszaaktiválás
- REQ-INV-013: Megerősítés, nincs undo/lomtár, aktív kölcsön tilt
- REQ-INV-014: Adatlapon ki/mikor/típus, létrehozó és utolsó készletmódosító
- REQ-INV-015: Szerkeszthető másolat, hasonló név figyelmeztetés
- REQ-INV-016: Polcról előtöltött hely, mentés és következő, Elhelyezésre vár virtuális hely
