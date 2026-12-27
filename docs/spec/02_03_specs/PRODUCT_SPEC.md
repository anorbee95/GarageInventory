# Termékspecifikáció
## Projektalapok
Új kódbázis, nincs régi adat migráció. Elsődlegesen iPhone PWA, másodlagosan desktop, magyar UI. Két családi felhasználó, egy garázs UI, több garázsra alkalmas adatmodell. Nincs fotó, AI, külső backup, push vagy automatikus értesítés, nyilvános mód, natív app, kapacitásszámítás, minimumkészlet vagy bevásárlólista. OTP és meghívó tranzakciós e-mail kivétel. Minden elfogadott funkció kötelező, prioritás csak sorrend. Angol kódazonosítók, magyar dokumentáció. React Hook Form + Zod, Zustand csak UI, Dexie live queries az adatokhoz. Kisebb technikai döntés dokumentálható, lényeges eltérés jóváhagyandó.
- React TS strict Vite, npm lockfile, LTS pin, lint, format, typecheck és build reprodukálható
- React Router, mobil öt tab, desktop oldalsáv, közvetlen URL és hibahatár
- Industrial Orange, rendszer/világos/sötét, Inter helyi, Lucide, négy paletta
- 44px cél, 16px input, shadcn, sheet három magasság, toast, skeleton, fókusz
- UI-független típusok, repository interfész, Zod, magyar hibák, központi szövegek
- Supabase CLI Docker, env példa, seed, CI lint/typecheck/test/build, nincs deploy
- Végleges shell és illusztratív garázs, demó egyértelműen jelölve
- ADR, státusz JSON, követelmény–ticket–teszt kapcsolatok és licencjegyzék

## Adatbázis és biztonság
Javasolt táblák (pontos DDL a fejlesztés része): profiles(user_id, display_name, monogram_color), garages(id,name,layout_version), garage_members(garage_id,user_id,role), invitations(id,garage_id,email,role,token_hash,expires_at,used_at), locations(id,garage_id,parent_id,type,code,name), layout_objects(id,garage_id,location_id,x_mm,y_mm,width_mm,depth_mm,height_mm,rotation), shelves(location_id,rack_id,level,height_mm), containers(location_id,type,color,icon,note), items(id,garage_id,name,category_id,note,purchase_date,condition,icon_override,color_override,archived_at,created_by), inventory_stock(item_id,location_id,garage_id,quantity,version), categories, tags, item_tags, custom_field_definitions, custom_field_values, favorites, user_preferences, loans, stocktakes, stocktake_lines, item_history, operation_receipts, change_log. Minden módosítható rekord verziózott; composite FK vagy egyenértékű garázshatár. A doboz maga location, fizikai helye szülőből származik. Elhelyezésre vár virtuális location. A készlet elérhető mennyiség; kölcsön külön rekord; használatban/hiányzik mennyiségi szemantika tisztázandó implementáció előtt, ne számolja kétszer. Technikai tombstone nem lomtár. Audit korlátlan, kézi törlés jogosultságát tisztázni; törlés után minimális rekord. RLS minden exponált táblán, explicit GRANT, invoker alapból, definer csak indokolt privát helper, fix search_path és explicit auth ellenőrzés. Ne használj user_metadata-t jogosultságra. Közvetlen írás ne kerülhesse meg az invariánsokat. Snapshot és change cursor commit-sorrendjét ne naiv sequence/max alapján oldd meg: garázsonként tranzakciós számláló zárolással vagy bizonyított alternatíva. Adatmodell és ER-diagram frissítendő tényleges DDL alapján.
- UUID, UTC, verzió, normalizált relációk, garázshatárok, indexek
- Pontosan egy tulajdonos, három szerep, személyes beállítások
- Állvány/polc/doboz/padló/szekrény/munkapad/virtuális hely, ciklus és három dobozszint tiltása
- Közös item, helyenként egyedi stock, nemnegatív egész, nulla megőrzése
- Két kategóriaszint, címkék, szöveges mezők, kedvencek
- Delta, korrekció, részleges és tömeges mozgatás atomi tranzakcióban
- Egyedi doboz, részfa validáció, foglalt hely törlésének tiltása
- Elérhető készlet levonás, részleges visszavétel, aktív kölcsön törlésblokkolás
- Létrehozás/készletváltozás/törlés, történeti név, minimális tombstone, nincs lomtár
- Műveletazonosító és eredmény tranzakcióban, ismétlés nem dupláz
- Konzisztens snapshot, commit-sorrendű tartós változásfolyam, legalább 90 nap
- Default deny, tagság/role minden API-n, explicit grants, privát belső táblák
- Lejárt meghívók és technikai naplók, biztonságos retention és régi művelet tiltása
- pgTAP és valódi párhuzamos tranzakció, RLS negatív tesztek

## Hitelesítés és felhasználók
Javasolt szerepmátrix: tulajdonos minden közös művelet, tagkezelés, layout, törlés; szerkesztő készlet/doboz/kategória/leltár/QR/import/export, megtekintő olvasás/keresés/QR; személyes beállítás mindenkinek. A korábbi elfogadott mátrix pontos cellái nem állnak teljesen rendelkezésre: a layout szerkesztés, export és közös végleges törlés szerepköreit ellenőrizd a tulajdonossal, mielőtt véglegesíted. Nincs jelenlét, chat, feladat, privát tárgy. Meghívó email kötött, régi token érvénytelen. Profil és személyes beállítás szinkron, grafika/kamera/listasűrűség készülékspecifikus. Offline revocation csak újracsatlakozáskor észlelhető; böngésző tárhely nem erős biztonsági határ. Fióktörlés tulajdonosnál előbb átadás vagy garázstörlés. Globális logout nem garantál azonnali JWT érvénytelenítést; érzékeny műveleteknél szerveroldali session ellenőrzés. Nincs külső analytics/monitoring. Rate limit, HTTPS, CSP, magyar adatvédelmi tájékoztató.
- Engedélyezett e-mail, 10 perc OTP, 60 mp újrakérés, nincs publikus regisztráció
- iOS one-time-code, paste, magyar hibák, session megújítás
- Magyar HTML OTP és meghívó, egyedi SMTP, titkok szerveren
- Kötelező név, monogram/szín, e-mail módosítás újrahitelesítéssel
- Tulajdonos, 7 nap, hash-elt egyszeri token e-mailhez kötve, visszavonás/újraküldés
- Tulajdonos/szerkesztő/megtekintő, eltávolítás, role változtatás
- Atomi átadás, tulajdonos nem léphet ki átadás nélkül
- 30 nap utolsó online hitelesítéstől, első login online, revocation és helyi purge
- JSON export, fióktörlés anonimizálással, közös tárgyak maradnak
- Online reauth, név begépelése, QR invalid, függő műveletek figyelmeztetése, globális logout

## Offline és szinkronizáció
Állapotgép: offline → pending → syncing → synced / retry / conflict / rejected. Elküldött de nem nyugtázott művelet nem törölhető vakon; retry ugyanazzal az ID-val. Szerver receipt retention fedje a támogatott retry ablakot; régi művelet karantén, nem vak replay. Kliensóra nem dönt konfliktust. Teljes újraszinkron előtt outbox megőrzése és snapshot után újrabázisolás. Jogosultság visszavonásakor függő művelet elutasítás, helyi purge; normál logoutnál sync vagy kifejezett elvetés. 30 nap offline hozzáférés lejártakor zárolás, outbox megmarad. iOS háttérsync nem előfeltétel. Minden készletfunkció, layout, kölcsön, leltár, import/export, QR offline; auth, tagkezelés, tulajdonátadás, fiók/garázstörlés online. Böngésző adatkilakoltatás nem zárható ki.
- Felhasználó/garázs izoláció, verziózott migráció, reaktív query
- Teljes jogosult készlet és layout, konzisztens kurzor
- Helyi módosítás és UUID művelet egy tranzakcióban
- Helyi azonnali megjelenítés, szerver alap és függő műveletek újrajátszása
- Függőségi sorrend, korlátozott batch, egyedi eredmény
- Tartós kurzor, törlési jelzők, lapozás és atomikus helyi alkalmazás
- Elveszett válasz esetén ugyanaz az ID, backoff jitter
- Indítás, online, foreground, művelet, 30 mp szükség szerint, Realtime csak jelzés
- Egy sync vezető, tab kommunikáció és biztonságos failover
- Két növelés összeadódik, negatív kivétel elutasítva
- Eltérő mezők merge, azonos mező döntés, törlés nyer
- Verzió és részfa ellenőrzés, választható hely
- Kiinduló verzió és újraegyeztetés
- Helyi/szerver érték, függő blokkolás csak érintetteknél, új ID javításkor
- Utolsó siker, függő szám/lista, manuális sync, helyi mentve állapot
- Csak biztosan el nem küldött függőségmentes művelet vagy ellenművelet
- Függő outbox megőrzése, régi kurzor snapshot, lejárt ID nem fut vakon
- Persist kérés ahol lehet, quota kezelés, hálózatvesztés és két kliens teszt

## Inventory alapfunkciók
15 kategória: Szerszámok, Gépek, Csavarok, Villamosság, Autós, Kertészet, Festés, Építőanyag, Sport, Szezonális, Tisztítás, Háztartás, Kábelek, Gyerekholmik, Egyéb. Nincs gyári szám, vételár, becsült érték, garancia, fotó, márka/modell alapmező. Darab kizárólag egész. Doboz típus: műanyag, karton, szerszámosláda, rekesz, egyéb. Tárgy állapota opcionális. Kedvencek személyesek. Előzmény csak tárgyadatlapon, nincs központi aktivitásnapló. Undo csak visszafordítható műveletnél.
- Név/hely kötelező, alap 1 db, kategória/megjegyzés opcionális
- Helyenként készlet, ikon/szín, vásárlási dátum, állapot, címke, szöveges egyedi mező
- ±1/5/10, egyedi egész, negatív tiltás
- Tényleges mennyiség, audit, verzió
- Részleges és teljes, célhely összevonás
- Típus/szín/ikon/név/hely/megjegyzés, automatikus szerkeszthető azonosító
- Kereshető hierarchia, max 3, üres doboz és üres duplikáció
- Tartalom származtatott helye, egyetlen művelet
- 15 seed, két szint, kézi sorrend, törléskor átsorolás
- Legalább 100 kereshető ikon, előre definiált paletta, felülírás
- Több címke, kategóriafüggő egyszerű szövegmező
- Nulla és archivált alapból rejtett, visszaaktiválás
- Megerősítés, nincs undo/lomtár, aktív kölcsön tilt
- Adatlapon ki/mikor/típus, létrehozó és utolsó készletmódosító
- Szerkeszthető másolat, hasonló név figyelmeztetés
- Polcról előtöltött hely, mentés és következő, Elhelyezésre vár virtuális hely

## Garázsszerkesztő és 2D
Alaprajz: 4 m hossz × 2,5 m széles, állvány 900×400 mm, 5 polc, 400 mm polcköz, középfolyosó kb. 1700 mm. Bal B1–B3 alulra igazítva, B1 fölött ajtó a bal oldalfalon; jobb J1–J4. Ajtó pontos mérete, nyitásiránya, állványköz és teljes magasság feltételezés, szerkeszthető. A JSON koordináták sablonértékek, nem felmért méretek. Polc legalul 1. Nincs valós kapacitásbecslés.
- Egész mm, közös 2D/3D koordináták, validáció
- 4000×2500 mm, bal 3 jobb 4, 35 polc, ajtó B1 fölött bal falon
- Szerkeszthető téglalap, onboarding választás
- Kattintható állványok, ajtó, folyosó, kiválasztás
- Külön 2D edit mód élő 3D előnézettel
- Név, szélesség, mélység, magasság, pozíció, forgatás, polcszám
- Alulról számozás, egyedi magasság, stabil ID és megjelenítési név
- 5 cm kapcsolható grid, átfedés és szobán kívül tiltás
- Ajtó, munkapad, szekrény, padlózónák
- Üres szerkezeti másolat, foglalt hely nem törölhető
- Szerkesztő draft, külön mentés, verzióütközés
- Opcionális egyszerű járható út bejárattól, nincs út esetén jelzés

## Interaktív 3D garázs
Nincs first-person bejárás. 3D alapnézet, 2D/lista alternatíva, utolsó nézet személyes. Helyi GLB/glTF, licencek dokumentálva. 60 FPS cél, szükség esetén 30 és 2D. Minden találati hely kiemelése, opcionális útvonal. Állványcímke név, foglalt polc és tárgytípus; polc címke ID és tartalom. A modellek illusztratívak.
- Three/R3F/Drei, izometrikus prémium stílus, helyi assetek
- Valós arányú fémváz, polcok, geometria újrafelhasználás
- Kamera szerint eltűnő falak, választható anyag/szín
- Izometrikus/felülnézet/perspektíva, reset, felhasználói utolsó kamera
- Egyujjas forgatás, kétujjas zoom/pan, nincs oldalmozgás
- Kamera zoom, más állványok halványulnak, számlálók
- Kamera zoom, bottom sheet, polcazonosító, üres polc add
- Típus/szín/név/ID, rövid nyitási animáció
- 15–25 low-poly generikus modell, kategória automatikus és override
- Egy modell ×N, rendezett elhelyezés, +N túlcsordulás, S/M/L illusztratív
- Összes találati hely jelölése, kiválasztott hely kamera
- 3D/2D/lista, desktop opcionális drag/drop
- 350–600ms kamera, reduced motion, breadcrumb/back
- Elrejthető UI, nincs idle forgás
- Instancing, demand render, adaptív DPR, auto/low/medium/high
- Context loss recovery, 2D fallback, FPS, offline assetek

## Keresés és felhasználói élmény
Kereső relevancia/név/hely/mennyiség/dátum rendezés. Mentett szűrők, előzmény, kedvenc személyes. Középső + menü: új tárgy, új doboz, készletnövelés. Kezdőlapi gyors művelet: új tárgy, doboz, mozgatás, leltár. Listában +/-; hosszú nyomás: edit/move/duplicate/favorite/archive/delete. Garázs módban hang alapból ki, rezgés kikapcsolható, wake lock opcionális. Továbbiak: dashboard, címkék, leltár, kölcsön/hiány, beállítás, súgó. Nem kell időbeli készletgrafikon.
- 3D alap, kereső, tárgytípus/doboz/polc szám, gyors műveletek
- Garázs/Keresés/+/QR/Továbbiak, profil jobb fent, desktop sidebar
- Fuse, ékezetfüggetlen, név/kategória/címke/megjegyzés/mező/doboz/hely
- Kombinált kategória/hely/állapot/kedvenc/elérhetőség, mentett szűrők
- Ikon/név/qty/kategória/útvonal, adatlap és Megmutatás a garázsban
- Felhasználónként törölhető, korábbi és névjavaslatok
- Sheet/modal, utolsó hely/kategória, helypicker QR/hierarchia/térkép
- Lista/kártyarács, sűrűség, összecsukható állvány/polc/doboz, üres szűrő
- Swipe, long press, több kijelölés, törlés megerősítés
- Nagy gomb, QR, gyors készlet, wake lock/hang/rezgés feature detection
- Sablon, opcionális demo, átugorható guide, magyar kereshető súgó
- Dirty form guard, toast, skeleton, billentyűzet, szomszéd polc navigáció

## QR-rendszer
QR csak saját generált, nincs hagyományos vonalkód vagy Bluetooth printer. Stabil UUID link nem jogosultsági token. QR scan offline csak letöltött jogosult adatokkal. Címke emberi azonosító átnevezhető, link állandó. A QR kód URL originje konfigurált, éles domain változását dokumentáld. PDF magyar karakterek és nyomtatás 100% méret ellenőrzése.
- UUID deep link állvány/polc/doboz/egyéb hely, átnevezés nem változtatja
- Helyi, automatikus, rövid emberi ID, törölt objektum hiba
- Fehér/fekete, név/típus/ID/márka, 50×30 alap, 30×30/40×40/60×40/egyedi
- Méret, betűméret, látható mezők, előnézet
- PDF PNG SVG offline, fizikai méret és quiet zone
- Kijelölés, teljes garázs/állvány, margó, köz, példányszám
- Teljes képernyő, hátlapi, auto felismerés, kamera váltás, vaku/zoom ha támogatott
- ZXing, kézi ID, galéria helyi dekódolás, engedély súgó
- Kamera leáll, hely tartalma, vizuális/hang visszajelzés
- Forrás, tárgy/qty, cél, egész doboz, validáció
- Leltár és pakolás, utolsó 10 hely, aktuális hely Garázs módban
- Jogosultság ellenőrzés, iPhone Kamera link, QR/új/keresés PWA shortcut

## Haladó inventory

- Név/dátum, opcionális határidő, részleges, eredeti hely megmarad
- Eredeti vagy új hely, részleges, elérhető készlet helyreáll
- Új/jó/használt/javítandó/hibás; elérhető/használatban/kölcsön/hiányzik
- Szűrhető, visszavétel/állapotmódosítás, nincs értesítés
- Mozgatás/kategória/címke/archiválás/törlés, megerősítés
- Garázs/állvány/polc/QR, snapshot verzió
- Tárgyanként tényleges qty, hiány, új tárgy, progress, offline folytatás
- Előnézet, konfliktus, atomi korrekció, összesítő és előzmény
- Teljes/szűrt, helyenként sor, opcionális összesítő, sync jelzés
- Azonos adatok, biztonságos cellatípusok
- Magyar oszlopok, példák, előnézet, hely hozzárendelés
- Duplikáció kihagy/növel/új, hibás sor javítás, jóváhagyás, offline outbox
- CSV és XLSX veszélyes szöveg biztonságos exportja
- Opcionális seed és csak demó rekordok biztonságos törlése

## Dashboard és intelligens javaslatok

- Tárgytípus, darab, doboz, üres/foglalt polc, kategória
- Kattintható kategória megoszlás, Recharts, szűrés
- Tárgytípus és foglalt polc száma
- 5–10 új tárgy, készletművelet alapú gyakoriság
- Személyes kedvencek, virtuális hely gyors elhelyezése
- Kategória/címke/hely max 3, korábbi választások, nincs AI
- Gyakori/utolsó művelet, javaslat kikapcsolható, nem automatikus elfogadás
- Negatív/hibás hely/hierarchia/duplikáció jelzés, nincs automatikus javítás

## PWA és vizuális finomhangolás
Industrial Orange: #101318 #1C222B #F59E0B #F4F4F5 #8D98A8. Garázs logó, teljes/kompakt/világos/sötét, nincs szlogen. A másik három korábban bemutatott paletta pontos színkódjai nem állnak rendelkezésre; a design token fájlban javasolt alternatívák, jóváhagyandók. Glass csak nav/lebegő panel, finom gradient, nincs dekoratív animáció. Márkázott in-app splash, iOS natív launch viselkedés platformfüggő. Nincs user-scalable=no. Cache és app verzió összhang: új HTML csak hozzá tartozó assetekkel, régi aktív kliens ne veszítse el asseteit. Egy recovery reload, utána érthető hiba. Nem törölhet IndexedDB-t cache javításkor.
- Garage Pro standalone, grafit/narancs garázs logó, favicon, maskable/apple ikon
- viewport-fit cover, Dynamic Island alatt kezelők, Home Indicator fölött gombok
- 16px input, zoom megmarad, nav rejtés űrlapnál, 3D scroll izoláció
- Álló/fekvő, tablet, desktop resize panel, sidebar collapse
- Rendszer/világos/sötét, 150–250ms, reduced motion, normál/nagy betű
- Verziózott precache, network-first navigáció és konzisztens offline shell
- Jóváhagyás biztonságos ponton, dirty form/outbox megőrzés, egyszeri 404 recovery
- Minden szükséges modul/asset előkészítése, újraindítás repülő módban
- Nem törölhet unsynced adatot, manuális update, build ID, changelog
- Kapcsolat/tárhely/WebGL/sync, érzékeny adat nélkül
- Safari és desktop, standalone esetén rejtett
- WCAG 2.2 AA cél, VoiceOver alternatíva, fókusz, szöveges állapot

## Integrációs és biztonsági tesztelés
Normál 1000 item, 100ms keresés, 200ms helyi mentés, 2s warm offline cél, mérési környezet és percentilis dokumentálva. Nem garantált. Tesztstátusz: not run/pass/fail/blocked; csak tényleges futás pass. Fizikai iPhone, QR nyomtatás, két fiók és valódi e-mail manuális UAT. Kritikus teszt hibája megállítja a függő munkát. Tesztet csak igazolt teszthiba esetén módosíts.
- Vitest, kritikus domain/sync 90% branch cél, tényleges mérés
- RTL, űrlapok, hibák, jogosultság és a11y
- Playwright, két context, teljes inventory folyamat
- Valódi IndexedDB, hálózatvesztés, újraindítás, outbox
- Valódi PostgreSQL párhuzamos delta, negatív tiltás, idempotencia
- Három szerep, idegen garázs, direkt API, token, RPC grant
- Ciklus, max mélység, foglalt törlés, párhuzamos mozgatás
- Szerver és Dexie upgrade, régi kliens, függő művelet
- Régi cache, hashed asset 404, dirty form, update
- Decode, törölt ID, PDF méret, CSV/XLSX injektálás
- Világos/sötét, mobil/desktop, orientáció, axe, 3D tolerancia
- 1000 normál/10000 nagy, 30 állvány/200 hely, keresés/mentés/indulás mérés
- 60 FPS cél, 30 fallback, ismételt nézetváltás, bundle budget
- iPhone 16 Plus, két valódi fiók, kamera, nyomtatás, fizikai leltár; nem futtatott függő

## Release és átadás
Nincs éles hozzáférés Claude számára, nincs GitHub push, deploy, titok vagy production adat. Helyi Supabase CLI/Docker, Vite, opcionális staging; éles telepítés tulajdonos által. Aktuális szolgáltatói dokumentáció és changelog ellenőrzése implementációkor, pontos csomagverziók rögzítése. Supabase backup csomagfüggő, ne ígérj automatikus külső mentést. ZIP minden lezárt fázis után ahol lehetséges. SemVer, build ID, release report, licencjegyzék, követelmény mátrix. Jövőbeli ötletek külön scope-on kívül.
- Magyar felhasználói és fejlesztői kézikönyv, ADR és ER
- Supabase/Resend/GitHub/Vercel manuális, tiszta DB, env
- CSP, RLS, RPC, titkok, licencek és dependency audit
- Minden követelmény tickethez és tényleges teszteredményhez kötve
- Kész funkciók, parancsok, eredmények, blokkolók, UAT függő
- Frontend és kompatibilis DB, szolgáltatói backup feltételek dokumentálása
- Forrás, lockfile, migráció, teszt, docs; nincs titok/node_modules
- Auth/RLS/QR/PWA/offline/sync smoke, későbbi ticket és regresszió
