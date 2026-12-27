# Offline és szinkronizáció

Állapotgép: offline → pending → syncing → synced / retry / conflict / rejected. Elküldött de nem nyugtázott művelet nem törölhető vakon; retry ugyanazzal az ID-val. Szerver receipt retention fedje a támogatott retry ablakot; régi művelet karantén, nem vak replay. Kliensóra nem dönt konfliktust. Teljes újraszinkron előtt outbox megőrzése és snapshot után újrabázisolás. Jogosultság visszavonásakor függő művelet elutasítás, helyi purge; normál logoutnál sync vagy kifejezett elvetés. 30 nap offline hozzáférés lejártakor zárolás, outbox megmarad. iOS háttérsync nem előfeltétel. Minden készletfunkció, layout, kölcsön, leltár, import/export, QR offline; auth, tagkezelés, tulajdonátadás, fiók/garázstörlés online. Böngésző adatkilakoltatás nem zárható ki.

## Kötelező követelmények
- REQ-SYNC-001: Felhasználó/garázs izoláció, verziózott migráció, reaktív query
- REQ-SYNC-002: Teljes jogosult készlet és layout, konzisztens kurzor
- REQ-SYNC-003: Helyi módosítás és UUID művelet egy tranzakcióban
- REQ-SYNC-004: Helyi azonnali megjelenítés, szerver alap és függő műveletek újrajátszása
- REQ-SYNC-005: Függőségi sorrend, korlátozott batch, egyedi eredmény
- REQ-SYNC-006: Tartós kurzor, törlési jelzők, lapozás és atomikus helyi alkalmazás
- REQ-SYNC-007: Elveszett válasz esetén ugyanaz az ID, backoff jitter
- REQ-SYNC-008: Indítás, online, foreground, művelet, 30 mp szükség szerint, Realtime csak jelzés
- REQ-SYNC-009: Egy sync vezető, tab kommunikáció és biztonságos failover
- REQ-SYNC-010: Két növelés összeadódik, negatív kivétel elutasítva
- REQ-SYNC-011: Eltérő mezők merge, azonos mező döntés, törlés nyer
- REQ-SYNC-012: Verzió és részfa ellenőrzés, választható hely
- REQ-SYNC-013: Kiinduló verzió és újraegyeztetés
- REQ-SYNC-014: Helyi/szerver érték, függő blokkolás csak érintetteknél, új ID javításkor
- REQ-SYNC-015: Utolsó siker, függő szám/lista, manuális sync, helyi mentve állapot
- REQ-SYNC-016: Csak biztosan el nem küldött függőségmentes művelet vagy ellenművelet
- REQ-SYNC-017: Függő outbox megőrzése, régi kurzor snapshot, lejárt ID nem fut vakon
- REQ-SYNC-018: Persist kérés ahol lehet, quota kezelés, hálózatvesztés és két kliens teszt
