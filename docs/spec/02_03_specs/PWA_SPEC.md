# PWA és vizuális finomhangolás

Industrial Orange: #101318 #1C222B #F59E0B #F4F4F5 #8D98A8. Garázs logó, teljes/kompakt/világos/sötét, nincs szlogen. A másik három korábban bemutatott paletta pontos színkódjai nem állnak rendelkezésre; a design token fájlban javasolt alternatívák, jóváhagyandók. Glass csak nav/lebegő panel, finom gradient, nincs dekoratív animáció. Márkázott in-app splash, iOS natív launch viselkedés platformfüggő. Nincs user-scalable=no. Cache és app verzió összhang: új HTML csak hozzá tartozó assetekkel, régi aktív kliens ne veszítse el asseteit. Egy recovery reload, utána érthető hiba. Nem törölhet IndexedDB-t cache javításkor.

## Kötelező követelmények
- REQ-PWA-001: Garage Pro standalone, grafit/narancs garázs logó, favicon, maskable/apple ikon
- REQ-PWA-002: viewport-fit cover, Dynamic Island alatt kezelők, Home Indicator fölött gombok
- REQ-PWA-003: 16px input, zoom megmarad, nav rejtés űrlapnál, 3D scroll izoláció
- REQ-PWA-004: Álló/fekvő, tablet, desktop resize panel, sidebar collapse
- REQ-PWA-005: Rendszer/világos/sötét, 150–250ms, reduced motion, normál/nagy betű
- REQ-PWA-006: Verziózott precache, network-first navigáció és konzisztens offline shell
- REQ-PWA-007: Jóváhagyás biztonságos ponton, dirty form/outbox megőrzés, egyszeri 404 recovery
- REQ-PWA-008: Minden szükséges modul/asset előkészítése, újraindítás repülő módban
- REQ-PWA-009: Nem törölhet unsynced adatot, manuális update, build ID, changelog
- REQ-PWA-010: Kapcsolat/tárhely/WebGL/sync, érzékeny adat nélkül
- REQ-PWA-011: Safari és desktop, standalone esetén rejtett
- REQ-PWA-012: WCAG 2.2 AA cél, VoiceOver alternatíva, fókusz, szöveges állapot
