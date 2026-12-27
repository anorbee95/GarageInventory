# Indulási checklist

Státusz: **egyik sem futott**, élesítés után a tulajdonos tölti ki.

## Telepítés előtt
- [ ] `npm run check`, `npm run test:db`, `npm run test:e2e` zöld a saját gépen
- [ ] `npx supabase test db` zöld a helyi Docker stacken
- [ ] `npm run secrets` és `npm audit` tiszta
- [ ] Végleges domain eldöntve

## Éles smoke teszt
- [ ] OTP: a kód magyar levélben, 1 percen belül megérkezik; 10 perc után lejár
- [ ] Ismeretlen cím nem kap levelet, és a felület nem árulja el
- [ ] Garázs létrejön az alapsablonnal: 7 állvány, 35 polc
- [ ] Meghívó megérkezik, elfogadható, másodszor nem
- [ ] RLS: kijelentkezve a `https://<ref>.supabase.co/rest/v1/items` hívás a publishable kulccsal hibát vagy üres választ ad
- [ ] QR: nyomtatott címkét az iPhone Kamera és az alkalmazás is megnyit
- [ ] Offline: repülő módban új tárgy, visszakapcsolás után pontosan egyszer jelenik meg
- [ ] Szinkron: a másik eszközön frissítés nélkül megjelenik (Realtime), legfeljebb 30 mp alatt
- [ ] PWA: Főképernyőhöz adva önálló ablakban indul
- [ ] Fejlécek: a CSP és a HSTS megjelenik a válaszban
- [ ] `select * from cron.job_run_details order by start_time desc limit 1;` másnap sikeres

## Hiba esetén
Diagnosztika oldal › Mentés fájlba (nem tartalmaz személyes adatot). A javítás előtt írj rá regressziós tesztet.
