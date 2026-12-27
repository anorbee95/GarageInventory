# Folytatás új munkamenetben

1. Bontsd ki a legutóbbi ZIP-et, majd `npm ci`.
2. Olvasd el: `docs/RELEASE_REPORT.md`, `PROGRESS_TRACKER.json`, `docs/adr/README.md`.
3. Futtasd: `npm run check && npm run test:db && npm run build:test && npm run test:e2e`.

Kész prompt:

> Folytasd a mellékelt Garage Inventory Pro projektet. Ne kezdd újra. Olvasd el a README.md, a docs/RELEASE_REPORT.md, a docs/adr/README.md és a PROGRESS_TRACKER.json fájlt, és futtasd a teszteket. A következő feladat: [UAT-hiba leírása / új igény]. Hibajavításnál előbb írj reprodukáló tesztet. Nem futtatott teszt nem sikeres. Ne használj éles Supabase-, Vercel- vagy GitHub-hozzáférést.

Nyitott tételek: a `partial` és `blocked` ticketek a `PROGRESS_TRACKER.json` fájlban, valamint a `docs/UAT.md` sorai.
