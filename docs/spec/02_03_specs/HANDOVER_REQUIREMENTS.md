# Release és átadás

Nincs éles hozzáférés Claude számára, nincs GitHub push, deploy, titok vagy production adat. Helyi Supabase CLI/Docker, Vite, opcionális staging; éles telepítés tulajdonos által. Aktuális szolgáltatói dokumentáció és changelog ellenőrzése implementációkor, pontos csomagverziók rögzítése. Supabase backup csomagfüggő, ne ígérj automatikus külső mentést. ZIP minden lezárt fázis után ahol lehetséges. SemVer, build ID, release report, licencjegyzék, követelmény mátrix. Jövőbeli ötletek külön scope-on kívül.

## Kötelező követelmények
- REQ-REL-001: Magyar felhasználói és fejlesztői kézikönyv, ADR és ER
- REQ-REL-002: Supabase/Resend/GitHub/Vercel manuális, tiszta DB, env
- REQ-REL-003: CSP, RLS, RPC, titkok, licencek és dependency audit
- REQ-REL-004: Minden követelmény tickethez és tényleges teszteredményhez kötve
- REQ-REL-005: Kész funkciók, parancsok, eredmények, blokkolók, UAT függő
- REQ-REL-006: Frontend és kompatibilis DB, szolgáltatói backup feltételek dokumentálása
- REQ-REL-007: Forrás, lockfile, migráció, teszt, docs; nincs titok/node_modules
- REQ-REL-008: Auth/RLS/QR/PWA/offline/sync smoke, későbbi ticket és regresszió
