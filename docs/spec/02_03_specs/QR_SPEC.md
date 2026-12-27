# QR-rendszer

QR csak saját generált, nincs hagyományos vonalkód vagy Bluetooth printer. Stabil UUID link nem jogosultsági token. QR scan offline csak letöltött jogosult adatokkal. Címke emberi azonosító átnevezhető, link állandó. A QR kód URL originje konfigurált, éles domain változását dokumentáld. PDF magyar karakterek és nyomtatás 100% méret ellenőrzése.

## Kötelező követelmények
- REQ-QR-001: UUID deep link állvány/polc/doboz/egyéb hely, átnevezés nem változtatja
- REQ-QR-002: Helyi, automatikus, rövid emberi ID, törölt objektum hiba
- REQ-QR-003: Fehér/fekete, név/típus/ID/márka, 50×30 alap, 30×30/40×40/60×40/egyedi
- REQ-QR-004: Méret, betűméret, látható mezők, előnézet
- REQ-QR-005: PDF PNG SVG offline, fizikai méret és quiet zone
- REQ-QR-006: Kijelölés, teljes garázs/állvány, margó, köz, példányszám
- REQ-QR-007: Teljes képernyő, hátlapi, auto felismerés, kamera váltás, vaku/zoom ha támogatott
- REQ-QR-008: ZXing, kézi ID, galéria helyi dekódolás, engedély súgó
- REQ-QR-009: Kamera leáll, hely tartalma, vizuális/hang visszajelzés
- REQ-QR-010: Forrás, tárgy/qty, cél, egész doboz, validáció
- REQ-QR-011: Leltár és pakolás, utolsó 10 hely, aktuális hely Garázs módban
- REQ-QR-012: Jogosultság ellenőrzés, iPhone Kamera link, QR/új/keresés PWA shortcut
