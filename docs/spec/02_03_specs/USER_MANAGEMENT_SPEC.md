# Hitelesítés és felhasználók

Javasolt szerepmátrix: tulajdonos minden közös művelet, tagkezelés, layout, törlés; szerkesztő készlet/doboz/kategória/leltár/QR/import/export, megtekintő olvasás/keresés/QR; személyes beállítás mindenkinek. A korábbi elfogadott mátrix pontos cellái nem állnak teljesen rendelkezésre: a layout szerkesztés, export és közös végleges törlés szerepköreit ellenőrizd a tulajdonossal, mielőtt véglegesíted. Nincs jelenlét, chat, feladat, privát tárgy. Meghívó email kötött, régi token érvénytelen. Profil és személyes beállítás szinkron, grafika/kamera/listasűrűség készülékspecifikus. Offline revocation csak újracsatlakozáskor észlelhető; böngésző tárhely nem erős biztonsági határ. Fióktörlés tulajdonosnál előbb átadás vagy garázstörlés. Globális logout nem garantál azonnali JWT érvénytelenítést; érzékeny műveleteknél szerveroldali session ellenőrzés. Nincs külső analytics/monitoring. Rate limit, HTTPS, CSP, magyar adatvédelmi tájékoztató.

## Kötelező követelmények
- REQ-AUTH-001: Engedélyezett e-mail, 10 perc OTP, 60 mp újrakérés, nincs publikus regisztráció
- REQ-AUTH-002: iOS one-time-code, paste, magyar hibák, session megújítás
- REQ-AUTH-003: Magyar HTML OTP és meghívó, egyedi SMTP, titkok szerveren
- REQ-AUTH-004: Kötelező név, monogram/szín, e-mail módosítás újrahitelesítéssel
- REQ-AUTH-005: Tulajdonos, 7 nap, hash-elt egyszeri token e-mailhez kötve, visszavonás/újraküldés
- REQ-AUTH-006: Tulajdonos/szerkesztő/megtekintő, eltávolítás, role változtatás
- REQ-AUTH-007: Atomi átadás, tulajdonos nem léphet ki átadás nélkül
- REQ-AUTH-008: 30 nap utolsó online hitelesítéstől, első login online, revocation és helyi purge
- REQ-AUTH-009: JSON export, fióktörlés anonimizálással, közös tárgyak maradnak
- REQ-AUTH-010: Online reauth, név begépelése, QR invalid, függő műveletek figyelmeztetése, globális logout
