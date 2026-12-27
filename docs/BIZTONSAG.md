# Biztonsági áttekintés

## Határok
- **Az adatbázis dönt.** A felület elrejti a tiltott gombokat, de a jogosultságot minden hívásnál a szerver ellenőrzi.
- RLS minden publikus táblán; `anon` semmihez nem fér; `authenticated` csak olvas, a saját garázsában.
- `SECURITY DEFINER` csak a `private` sémában (plusz a kizárólag service role által hívható `allow_owner`), rögzített `search_path`, kifejezett session- és szerepellenőrzés.
- JWT-metaadat nem ad jogot. Globális kijelentkezés után a még le nem járt token sem elég: a szerver a session létezését is nézi.
- Tulajdonátadás, garázs- és fióktörlés: 10 percnél nem régebbi OTP.
- Meghívó: 256 bites véletlen token, csak lenyomat tárolva, e-mailhez kötött, egyszeri, 7 nap; óránként 10 próbálkozás, naponta 20 meghívó.
- CSP: idegen szkript, keret és objektum tiltva. A `style-src 'unsafe-inline'` szükséges a felületi könyvtárak miatt; szkriptre nincs engedélyezve.
- Nincs analitika, külső hibafigyelő vagy külső betűtípus.

## Ismert korlátok
- A böngésző tárhelye nem titkosított, erős biztonsági határ nem várható tőle. Az eszközt zárolni kell.
- Visszavont hozzáférésnél a helyi adat csak a következő kapcsolódáskor törlődik, addig legfeljebb 30 napig olvasható.
- A böngésző kilakoltathatja a tárolt adatot. Az alkalmazás tartós tárhelyet kér, de ezt az iOS nem garantálja. Ne hagyj hetekig szinkronizálatlan módosítást.
- A `profiles` nevei a garázstagok számára láthatók, ez szándékos.

## Ellenőrzött negatív esetek (tests/db/security.test.ts)
Anon és idegen tag minden táblán és RPC-n; megtekintő írása; szerepemelés; idegen azonosítók; párhuzamos tulajdonátadás; lejárt, visszavont, felhasznált, más címre szóló meghívó; JWT-metaadat; visszavont session; token hash olvasása; fiók- és garázstörlés. Az XSS ellen a React escape-elése és a CSP véd, a CSV/XLSX képletinjektálást teszt fedi.

## GDPR
Kezelt személyes adat: e-mail, név, műveletnapló, a kölcsönzőhöz beírt név. A felhasználó a Profil oldalon letöltheti és törölheti a sajátját. Az adatvédelmi tájékoztató mintaszöveg, nem jogi tanács: ha a használat túllép a családon, nézesd át szakemberrel. Éles adatot tesztkörnyezetbe ne másolj.
