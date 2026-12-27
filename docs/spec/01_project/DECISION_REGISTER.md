# Konszolidált döntési nyilvántartás

A tíz kör döntéseinek követelménycsoportokba rendezett változata, nem szó szerinti 753 kérdés-válasz átirat. A későbbi döntés felülírja a korábbit: egész darab, végleges törlés lomtár nélkül, Undo csak visszafordítható, virtuális hely, szűk audit. A hiányzó pontos paletta és jogosultsági mátrix jelölve.

## BASE
Új kódbázis, nincs régi adat migráció. Elsődlegesen iPhone PWA, másodlagosan desktop, magyar UI. Két családi felhasználó, egy garázs UI, több garázsra alkalmas adatmodell. Nincs fotó, AI, külső backup, push vagy automatikus értesítés, nyilvános mód, natív app, kapacitásszámítás, minimumkészlet vagy bevásárlólista. OTP és meghívó tranzakciós e-mail kivétel. Minden elfogadott funkció kötelező, prioritás csak sorrend. Angol kódazonosítók, magyar dokumentáció. React Hook Form + Zod, Zustand csak UI, Dexie live queries az adatokhoz. Kisebb technikai döntés dokumentálható, lényeges eltérés jóváhagyandó.

## DB
Javasolt táblák (pontos DDL a fejlesztés része): profiles(user_id, display_name, monogram_color), garages(id,name,layout_version), garage_members(garage_id,user_id,role), invitations(id,garage_id,email,role,token_hash,expires_at,used_at), locations(id,garage_id,parent_id,type,code,name), layout_objects(id,garage_id,location_id,x_mm,y_mm,width_mm,depth_mm,height_mm,rotation), shelves(location_id,rack_id,level,height_mm), containers(location_id,type,color,icon,note), items(id,garage_id,name,category_id,note,purchase_date,condition,icon_override,color_override,archived_at,created_by), inventory_stock(item_id,location_id,garage_id,quantity,version), categories, tags, item_tags, custom_field_definitions, custom_field_values, favorites, user_preferences, loans, stocktakes, stocktake_lines, item_history, operation_receipts, change_log. Minden módosítható rekord verziózott; composite FK vagy egyenértékű garázshatár. A doboz maga location, fizikai helye szülőből származik. Elhelyezésre vár virtuális location. A készlet elérhető mennyiség; kölcsön külön rekord; használatban/hiányzik mennyiségi szemantika tisztázandó implementáció előtt, ne számolja kétszer. Technikai tombstone nem lomtár. Audit korlátlan, kézi törlés jogosultságát tisztázni; törlés után minimális rekord. RLS minden exponált táblán, explicit GRANT, invoker alapból, definer csak indokolt privát helper, fix search_path és explicit auth ellenőrzés. Ne használj user_metadata-t jogosultságra. Közvetlen írás ne kerülhesse meg az invariánsokat. Snapshot és change cursor commit-sorrendjét ne naiv sequence/max alapján oldd meg: garázsonként tranzakciós számláló zárolással vagy bizonyított alternatíva. Adatmodell és ER-diagram frissítendő tényleges DDL alapján.

## AUTH
Javasolt szerepmátrix: tulajdonos minden közös művelet, tagkezelés, layout, törlés; szerkesztő készlet/doboz/kategória/leltár/QR/import/export, megtekintő olvasás/keresés/QR; személyes beállítás mindenkinek. A korábbi elfogadott mátrix pontos cellái nem állnak teljesen rendelkezésre: a layout szerkesztés, export és közös végleges törlés szerepköreit ellenőrizd a tulajdonossal, mielőtt véglegesíted. Nincs jelenlét, chat, feladat, privát tárgy. Meghívó email kötött, régi token érvénytelen. Profil és személyes beállítás szinkron, grafika/kamera/listasűrűség készülékspecifikus. Offline revocation csak újracsatlakozáskor észlelhető; böngésző tárhely nem erős biztonsági határ. Fióktörlés tulajdonosnál előbb átadás vagy garázstörlés. Globális logout nem garantál azonnali JWT érvénytelenítést; érzékeny műveleteknél szerveroldali session ellenőrzés. Nincs külső analytics/monitoring. Rate limit, HTTPS, CSP, magyar adatvédelmi tájékoztató.

## SYNC
Állapotgép: offline → pending → syncing → synced / retry / conflict / rejected. Elküldött de nem nyugtázott művelet nem törölhető vakon; retry ugyanazzal az ID-val. Szerver receipt retention fedje a támogatott retry ablakot; régi művelet karantén, nem vak replay. Kliensóra nem dönt konfliktust. Teljes újraszinkron előtt outbox megőrzése és snapshot után újrabázisolás. Jogosultság visszavonásakor függő művelet elutasítás, helyi purge; normál logoutnál sync vagy kifejezett elvetés. 30 nap offline hozzáférés lejártakor zárolás, outbox megmarad. iOS háttérsync nem előfeltétel. Minden készletfunkció, layout, kölcsön, leltár, import/export, QR offline; auth, tagkezelés, tulajdonátadás, fiók/garázstörlés online. Böngésző adatkilakoltatás nem zárható ki.

## INV
15 kategória: Szerszámok, Gépek, Csavarok, Villamosság, Autós, Kertészet, Festés, Építőanyag, Sport, Szezonális, Tisztítás, Háztartás, Kábelek, Gyerekholmik, Egyéb. Nincs gyári szám, vételár, becsült érték, garancia, fotó, márka/modell alapmező. Darab kizárólag egész. Doboz típus: műanyag, karton, szerszámosláda, rekesz, egyéb. Tárgy állapota opcionális. Kedvencek személyesek. Előzmény csak tárgyadatlapon, nincs központi aktivitásnapló. Undo csak visszafordítható műveletnél.

## LAY
Alaprajz: 4 m hossz × 2,5 m széles, állvány 900×400 mm, 5 polc, 400 mm polcköz, középfolyosó kb. 1700 mm. Bal B1–B3 alulra igazítva, B1 fölött ajtó a bal oldalfalon; jobb J1–J4. Ajtó pontos mérete, nyitásiránya, állványköz és teljes magasság feltételezés, szerkeszthető. A JSON koordináták sablonértékek, nem felmért méretek. Polc legalul 1. Nincs valós kapacitásbecslés.

## 3D
Nincs first-person bejárás. 3D alapnézet, 2D/lista alternatíva, utolsó nézet személyes. Helyi GLB/glTF, licencek dokumentálva. 60 FPS cél, szükség esetén 30 és 2D. Minden találati hely kiemelése, opcionális útvonal. Állványcímke név, foglalt polc és tárgytípus; polc címke ID és tartalom. A modellek illusztratívak.

## UX
Kereső relevancia/név/hely/mennyiség/dátum rendezés. Mentett szűrők, előzmény, kedvenc személyes. Középső + menü: új tárgy, új doboz, készletnövelés. Kezdőlapi gyors művelet: új tárgy, doboz, mozgatás, leltár. Listában +/-; hosszú nyomás: edit/move/duplicate/favorite/archive/delete. Garázs módban hang alapból ki, rezgés kikapcsolható, wake lock opcionális. Továbbiak: dashboard, címkék, leltár, kölcsön/hiány, beállítás, súgó. Nem kell időbeli készletgrafikon.

## QR
QR csak saját generált, nincs hagyományos vonalkód vagy Bluetooth printer. Stabil UUID link nem jogosultsági token. QR scan offline csak letöltött jogosult adatokkal. Címke emberi azonosító átnevezhető, link állandó. A QR kód URL originje konfigurált, éles domain változását dokumentáld. PDF magyar karakterek és nyomtatás 100% méret ellenőrzése.

## PWA
Industrial Orange: #101318 #1C222B #F59E0B #F4F4F5 #8D98A8. Garázs logó, teljes/kompakt/világos/sötét, nincs szlogen. A másik három korábban bemutatott paletta pontos színkódjai nem állnak rendelkezésre; a design token fájlban javasolt alternatívák, jóváhagyandók. Glass csak nav/lebegő panel, finom gradient, nincs dekoratív animáció. Márkázott in-app splash, iOS natív launch viselkedés platformfüggő. Nincs user-scalable=no. Cache és app verzió összhang: új HTML csak hozzá tartozó assetekkel, régi aktív kliens ne veszítse el asseteit. Egy recovery reload, utána érthető hiba. Nem törölhet IndexedDB-t cache javításkor.

## QA
Normál 1000 item, 100ms keresés, 200ms helyi mentés, 2s warm offline cél, mérési környezet és percentilis dokumentálva. Nem garantált. Tesztstátusz: not run/pass/fail/blocked; csak tényleges futás pass. Fizikai iPhone, QR nyomtatás, két fiók és valódi e-mail manuális UAT. Kritikus teszt hibája megállítja a függő munkát. Tesztet csak igazolt teszthiba esetén módosíts.

## REL
Nincs éles hozzáférés Claude számára, nincs GitHub push, deploy, titok vagy production adat. Helyi Supabase CLI/Docker, Vite, opcionális staging; éles telepítés tulajdonos által. Aktuális szolgáltatói dokumentáció és changelog ellenőrzése implementációkor, pontos csomagverziók rögzítése. Supabase backup csomagfüggő, ne ígérj automatikus külső mentést. ZIP minden lezárt fázis után ahol lehetséges. SemVer, build ID, release report, licencjegyzék, követelmény mátrix. Jövőbeli ötletek külön scope-on kívül.

- **REQ-BASE-001** React TS strict Vite, npm lockfile, LTS pin, lint, format, typecheck és build reprodukálható
- **REQ-BASE-002** React Router, mobil öt tab, desktop oldalsáv, közvetlen URL és hibahatár
- **REQ-BASE-003** Industrial Orange, rendszer/világos/sötét, Inter helyi, Lucide, négy paletta
- **REQ-BASE-004** 44px cél, 16px input, shadcn, sheet három magasság, toast, skeleton, fókusz
- **REQ-BASE-005** UI-független típusok, repository interfész, Zod, magyar hibák, központi szövegek
- **REQ-BASE-006** Supabase CLI Docker, env példa, seed, CI lint/typecheck/test/build, nincs deploy
- **REQ-BASE-007** Végleges shell és illusztratív garázs, demó egyértelműen jelölve
- **REQ-BASE-008** ADR, státusz JSON, követelmény–ticket–teszt kapcsolatok és licencjegyzék
- **REQ-DB-001** UUID, UTC, verzió, normalizált relációk, garázshatárok, indexek
- **REQ-DB-002** Pontosan egy tulajdonos, három szerep, személyes beállítások
- **REQ-DB-003** Állvány/polc/doboz/padló/szekrény/munkapad/virtuális hely, ciklus és három dobozszint tiltása
- **REQ-DB-004** Közös item, helyenként egyedi stock, nemnegatív egész, nulla megőrzése
- **REQ-DB-005** Két kategóriaszint, címkék, szöveges mezők, kedvencek
- **REQ-DB-006** Delta, korrekció, részleges és tömeges mozgatás atomi tranzakcióban
- **REQ-DB-007** Egyedi doboz, részfa validáció, foglalt hely törlésének tiltása
- **REQ-DB-008** Elérhető készlet levonás, részleges visszavétel, aktív kölcsön törlésblokkolás
- **REQ-DB-009** Létrehozás/készletváltozás/törlés, történeti név, minimális tombstone, nincs lomtár
- **REQ-DB-010** Műveletazonosító és eredmény tranzakcióban, ismétlés nem dupláz
- **REQ-DB-011** Konzisztens snapshot, commit-sorrendű tartós változásfolyam, legalább 90 nap
- **REQ-DB-012** Default deny, tagság/role minden API-n, explicit grants, privát belső táblák
- **REQ-DB-013** Lejárt meghívók és technikai naplók, biztonságos retention és régi művelet tiltása
- **REQ-DB-014** pgTAP és valódi párhuzamos tranzakció, RLS negatív tesztek
- **REQ-AUTH-001** Engedélyezett e-mail, 10 perc OTP, 60 mp újrakérés, nincs publikus regisztráció
- **REQ-AUTH-002** iOS one-time-code, paste, magyar hibák, session megújítás
- **REQ-AUTH-003** Magyar HTML OTP és meghívó, egyedi SMTP, titkok szerveren
- **REQ-AUTH-004** Kötelező név, monogram/szín, e-mail módosítás újrahitelesítéssel
- **REQ-AUTH-005** Tulajdonos, 7 nap, hash-elt egyszeri token e-mailhez kötve, visszavonás/újraküldés
- **REQ-AUTH-006** Tulajdonos/szerkesztő/megtekintő, eltávolítás, role változtatás
- **REQ-AUTH-007** Atomi átadás, tulajdonos nem léphet ki átadás nélkül
- **REQ-AUTH-008** 30 nap utolsó online hitelesítéstől, első login online, revocation és helyi purge
- **REQ-AUTH-009** JSON export, fióktörlés anonimizálással, közös tárgyak maradnak
- **REQ-AUTH-010** Online reauth, név begépelése, QR invalid, függő műveletek figyelmeztetése, globális logout
- **REQ-SYNC-001** Felhasználó/garázs izoláció, verziózott migráció, reaktív query
- **REQ-SYNC-002** Teljes jogosult készlet és layout, konzisztens kurzor
- **REQ-SYNC-003** Helyi módosítás és UUID művelet egy tranzakcióban
- **REQ-SYNC-004** Helyi azonnali megjelenítés, szerver alap és függő műveletek újrajátszása
- **REQ-SYNC-005** Függőségi sorrend, korlátozott batch, egyedi eredmény
- **REQ-SYNC-006** Tartós kurzor, törlési jelzők, lapozás és atomikus helyi alkalmazás
- **REQ-SYNC-007** Elveszett válasz esetén ugyanaz az ID, backoff jitter
- **REQ-SYNC-008** Indítás, online, foreground, művelet, 30 mp szükség szerint, Realtime csak jelzés
- **REQ-SYNC-009** Egy sync vezető, tab kommunikáció és biztonságos failover
- **REQ-SYNC-010** Két növelés összeadódik, negatív kivétel elutasítva
- **REQ-SYNC-011** Eltérő mezők merge, azonos mező döntés, törlés nyer
- **REQ-SYNC-012** Verzió és részfa ellenőrzés, választható hely
- **REQ-SYNC-013** Kiinduló verzió és újraegyeztetés
- **REQ-SYNC-014** Helyi/szerver érték, függő blokkolás csak érintetteknél, új ID javításkor
- **REQ-SYNC-015** Utolsó siker, függő szám/lista, manuális sync, helyi mentve állapot
- **REQ-SYNC-016** Csak biztosan el nem küldött függőségmentes művelet vagy ellenművelet
- **REQ-SYNC-017** Függő outbox megőrzése, régi kurzor snapshot, lejárt ID nem fut vakon
- **REQ-SYNC-018** Persist kérés ahol lehet, quota kezelés, hálózatvesztés és két kliens teszt
- **REQ-INV-001** Név/hely kötelező, alap 1 db, kategória/megjegyzés opcionális
- **REQ-INV-002** Helyenként készlet, ikon/szín, vásárlási dátum, állapot, címke, szöveges egyedi mező
- **REQ-INV-003** ±1/5/10, egyedi egész, negatív tiltás
- **REQ-INV-004** Tényleges mennyiség, audit, verzió
- **REQ-INV-005** Részleges és teljes, célhely összevonás
- **REQ-INV-006** Típus/szín/ikon/név/hely/megjegyzés, automatikus szerkeszthető azonosító
- **REQ-INV-007** Kereshető hierarchia, max 3, üres doboz és üres duplikáció
- **REQ-INV-008** Tartalom származtatott helye, egyetlen művelet
- **REQ-INV-009** 15 seed, két szint, kézi sorrend, törléskor átsorolás
- **REQ-INV-010** Legalább 100 kereshető ikon, előre definiált paletta, felülírás
- **REQ-INV-011** Több címke, kategóriafüggő egyszerű szövegmező
- **REQ-INV-012** Nulla és archivált alapból rejtett, visszaaktiválás
- **REQ-INV-013** Megerősítés, nincs undo/lomtár, aktív kölcsön tilt
- **REQ-INV-014** Adatlapon ki/mikor/típus, létrehozó és utolsó készletmódosító
- **REQ-INV-015** Szerkeszthető másolat, hasonló név figyelmeztetés
- **REQ-INV-016** Polcról előtöltött hely, mentés és következő, Elhelyezésre vár virtuális hely
- **REQ-LAY-001** Egész mm, közös 2D/3D koordináták, validáció
- **REQ-LAY-002** 4000×2500 mm, bal 3 jobb 4, 35 polc, ajtó B1 fölött bal falon
- **REQ-LAY-003** Szerkeszthető téglalap, onboarding választás
- **REQ-LAY-004** Kattintható állványok, ajtó, folyosó, kiválasztás
- **REQ-LAY-005** Külön 2D edit mód élő 3D előnézettel
- **REQ-LAY-006** Név, szélesség, mélység, magasság, pozíció, forgatás, polcszám
- **REQ-LAY-007** Alulról számozás, egyedi magasság, stabil ID és megjelenítési név
- **REQ-LAY-008** 5 cm kapcsolható grid, átfedés és szobán kívül tiltás
- **REQ-LAY-009** Ajtó, munkapad, szekrény, padlózónák
- **REQ-LAY-010** Üres szerkezeti másolat, foglalt hely nem törölhető
- **REQ-LAY-011** Szerkesztő draft, külön mentés, verzióütközés
- **REQ-LAY-012** Opcionális egyszerű járható út bejárattól, nincs út esetén jelzés
- **REQ-3D-001** Three/R3F/Drei, izometrikus prémium stílus, helyi assetek
- **REQ-3D-002** Valós arányú fémváz, polcok, geometria újrafelhasználás
- **REQ-3D-003** Kamera szerint eltűnő falak, választható anyag/szín
- **REQ-3D-004** Izometrikus/felülnézet/perspektíva, reset, felhasználói utolsó kamera
- **REQ-3D-005** Egyujjas forgatás, kétujjas zoom/pan, nincs oldalmozgás
- **REQ-3D-006** Kamera zoom, más állványok halványulnak, számlálók
- **REQ-3D-007** Kamera zoom, bottom sheet, polcazonosító, üres polc add
- **REQ-3D-008** Típus/szín/név/ID, rövid nyitási animáció
- **REQ-3D-009** 15–25 low-poly generikus modell, kategória automatikus és override
- **REQ-3D-010** Egy modell ×N, rendezett elhelyezés, +N túlcsordulás, S/M/L illusztratív
- **REQ-3D-011** Összes találati hely jelölése, kiválasztott hely kamera
- **REQ-3D-012** 3D/2D/lista, desktop opcionális drag/drop
- **REQ-3D-013** 350–600ms kamera, reduced motion, breadcrumb/back
- **REQ-3D-014** Elrejthető UI, nincs idle forgás
- **REQ-3D-015** Instancing, demand render, adaptív DPR, auto/low/medium/high
- **REQ-3D-016** Context loss recovery, 2D fallback, FPS, offline assetek
- **REQ-UX-001** 3D alap, kereső, tárgytípus/doboz/polc szám, gyors műveletek
- **REQ-UX-002** Garázs/Keresés/+/QR/Továbbiak, profil jobb fent, desktop sidebar
- **REQ-UX-003** Fuse, ékezetfüggetlen, név/kategória/címke/megjegyzés/mező/doboz/hely
- **REQ-UX-004** Kombinált kategória/hely/állapot/kedvenc/elérhetőség, mentett szűrők
- **REQ-UX-005** Ikon/név/qty/kategória/útvonal, adatlap és Megmutatás a garázsban
- **REQ-UX-006** Felhasználónként törölhető, korábbi és névjavaslatok
- **REQ-UX-007** Sheet/modal, utolsó hely/kategória, helypicker QR/hierarchia/térkép
- **REQ-UX-008** Lista/kártyarács, sűrűség, összecsukható állvány/polc/doboz, üres szűrő
- **REQ-UX-009** Swipe, long press, több kijelölés, törlés megerősítés
- **REQ-UX-010** Nagy gomb, QR, gyors készlet, wake lock/hang/rezgés feature detection
- **REQ-UX-011** Sablon, opcionális demo, átugorható guide, magyar kereshető súgó
- **REQ-UX-012** Dirty form guard, toast, skeleton, billentyűzet, szomszéd polc navigáció
- **REQ-QR-001** UUID deep link állvány/polc/doboz/egyéb hely, átnevezés nem változtatja
- **REQ-QR-002** Helyi, automatikus, rövid emberi ID, törölt objektum hiba
- **REQ-QR-003** Fehér/fekete, név/típus/ID/márka, 50×30 alap, 30×30/40×40/60×40/egyedi
- **REQ-QR-004** Méret, betűméret, látható mezők, előnézet
- **REQ-QR-005** PDF PNG SVG offline, fizikai méret és quiet zone
- **REQ-QR-006** Kijelölés, teljes garázs/állvány, margó, köz, példányszám
- **REQ-QR-007** Teljes képernyő, hátlapi, auto felismerés, kamera váltás, vaku/zoom ha támogatott
- **REQ-QR-008** ZXing, kézi ID, galéria helyi dekódolás, engedély súgó
- **REQ-QR-009** Kamera leáll, hely tartalma, vizuális/hang visszajelzés
- **REQ-QR-010** Forrás, tárgy/qty, cél, egész doboz, validáció
- **REQ-QR-011** Leltár és pakolás, utolsó 10 hely, aktuális hely Garázs módban
- **REQ-QR-012** Jogosultság ellenőrzés, iPhone Kamera link, QR/új/keresés PWA shortcut
- **REQ-ADV-001** Név/dátum, opcionális határidő, részleges, eredeti hely megmarad
- **REQ-ADV-002** Eredeti vagy új hely, részleges, elérhető készlet helyreáll
- **REQ-ADV-003** Új/jó/használt/javítandó/hibás; elérhető/használatban/kölcsön/hiányzik
- **REQ-ADV-004** Szűrhető, visszavétel/állapotmódosítás, nincs értesítés
- **REQ-ADV-005** Mozgatás/kategória/címke/archiválás/törlés, megerősítés
- **REQ-ADV-006** Garázs/állvány/polc/QR, snapshot verzió
- **REQ-ADV-007** Tárgyanként tényleges qty, hiány, új tárgy, progress, offline folytatás
- **REQ-ADV-008** Előnézet, konfliktus, atomi korrekció, összesítő és előzmény
- **REQ-ADV-009** Teljes/szűrt, helyenként sor, opcionális összesítő, sync jelzés
- **REQ-ADV-010** Azonos adatok, biztonságos cellatípusok
- **REQ-ADV-011** Magyar oszlopok, példák, előnézet, hely hozzárendelés
- **REQ-ADV-012** Duplikáció kihagy/növel/új, hibás sor javítás, jóváhagyás, offline outbox
- **REQ-ADV-013** CSV és XLSX veszélyes szöveg biztonságos exportja
- **REQ-ADV-014** Opcionális seed és csak demó rekordok biztonságos törlése
- **REQ-DASH-001** Tárgytípus, darab, doboz, üres/foglalt polc, kategória
- **REQ-DASH-002** Kattintható kategória megoszlás, Recharts, szűrés
- **REQ-DASH-003** Tárgytípus és foglalt polc száma
- **REQ-DASH-004** 5–10 új tárgy, készletművelet alapú gyakoriság
- **REQ-DASH-005** Személyes kedvencek, virtuális hely gyors elhelyezése
- **REQ-DASH-006** Kategória/címke/hely max 3, korábbi választások, nincs AI
- **REQ-DASH-007** Gyakori/utolsó művelet, javaslat kikapcsolható, nem automatikus elfogadás
- **REQ-DASH-008** Negatív/hibás hely/hierarchia/duplikáció jelzés, nincs automatikus javítás
- **REQ-PWA-001** Garage Pro standalone, grafit/narancs garázs logó, favicon, maskable/apple ikon
- **REQ-PWA-002** viewport-fit cover, Dynamic Island alatt kezelők, Home Indicator fölött gombok
- **REQ-PWA-003** 16px input, zoom megmarad, nav rejtés űrlapnál, 3D scroll izoláció
- **REQ-PWA-004** Álló/fekvő, tablet, desktop resize panel, sidebar collapse
- **REQ-PWA-005** Rendszer/világos/sötét, 150–250ms, reduced motion, normál/nagy betű
- **REQ-PWA-006** Verziózott precache, network-first navigáció és konzisztens offline shell
- **REQ-PWA-007** Jóváhagyás biztonságos ponton, dirty form/outbox megőrzés, egyszeri 404 recovery
- **REQ-PWA-008** Minden szükséges modul/asset előkészítése, újraindítás repülő módban
- **REQ-PWA-009** Nem törölhet unsynced adatot, manuális update, build ID, changelog
- **REQ-PWA-010** Kapcsolat/tárhely/WebGL/sync, érzékeny adat nélkül
- **REQ-PWA-011** Safari és desktop, standalone esetén rejtett
- **REQ-PWA-012** WCAG 2.2 AA cél, VoiceOver alternatíva, fókusz, szöveges állapot
- **REQ-QA-001** Vitest, kritikus domain/sync 90% branch cél, tényleges mérés
- **REQ-QA-002** RTL, űrlapok, hibák, jogosultság és a11y
- **REQ-QA-003** Playwright, két context, teljes inventory folyamat
- **REQ-QA-004** Valódi IndexedDB, hálózatvesztés, újraindítás, outbox
- **REQ-QA-005** Valódi PostgreSQL párhuzamos delta, negatív tiltás, idempotencia
- **REQ-QA-006** Három szerep, idegen garázs, direkt API, token, RPC grant
- **REQ-QA-007** Ciklus, max mélység, foglalt törlés, párhuzamos mozgatás
- **REQ-QA-008** Szerver és Dexie upgrade, régi kliens, függő művelet
- **REQ-QA-009** Régi cache, hashed asset 404, dirty form, update
- **REQ-QA-010** Decode, törölt ID, PDF méret, CSV/XLSX injektálás
- **REQ-QA-011** Világos/sötét, mobil/desktop, orientáció, axe, 3D tolerancia
- **REQ-QA-012** 1000 normál/10000 nagy, 30 állvány/200 hely, keresés/mentés/indulás mérés
- **REQ-QA-013** 60 FPS cél, 30 fallback, ismételt nézetváltás, bundle budget
- **REQ-QA-014** iPhone 16 Plus, két valódi fiók, kamera, nyomtatás, fizikai leltár; nem futtatott függő
- **REQ-REL-001** Magyar felhasználói és fejlesztői kézikönyv, ADR és ER
- **REQ-REL-002** Supabase/Resend/GitHub/Vercel manuális, tiszta DB, env
- **REQ-REL-003** CSP, RLS, RPC, titkok, licencek és dependency audit
- **REQ-REL-004** Minden követelmény tickethez és tényleges teszteredményhez kötve
- **REQ-REL-005** Kész funkciók, parancsok, eredmények, blokkolók, UAT függő
- **REQ-REL-006** Frontend és kompatibilis DB, szolgáltatói backup feltételek dokumentálása
- **REQ-REL-007** Forrás, lockfile, migráció, teszt, docs; nincs titok/node_modules
- **REQ-REL-008** Auth/RLS/QR/PWA/offline/sync smoke, későbbi ticket és regresszió
