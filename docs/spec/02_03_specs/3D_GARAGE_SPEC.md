# Interaktív 3D garázs

Nincs first-person bejárás. 3D alapnézet, 2D/lista alternatíva, utolsó nézet személyes. Helyi GLB/glTF, licencek dokumentálva. 60 FPS cél, szükség esetén 30 és 2D. Minden találati hely kiemelése, opcionális útvonal. Állványcímke név, foglalt polc és tárgytípus; polc címke ID és tartalom. A modellek illusztratívak.

## Kötelező követelmények
- REQ-3D-001: Three/R3F/Drei, izometrikus prémium stílus, helyi assetek
- REQ-3D-002: Valós arányú fémváz, polcok, geometria újrafelhasználás
- REQ-3D-003: Kamera szerint eltűnő falak, választható anyag/szín
- REQ-3D-004: Izometrikus/felülnézet/perspektíva, reset, felhasználói utolsó kamera
- REQ-3D-005: Egyujjas forgatás, kétujjas zoom/pan, nincs oldalmozgás
- REQ-3D-006: Kamera zoom, más állványok halványulnak, számlálók
- REQ-3D-007: Kamera zoom, bottom sheet, polcazonosító, üres polc add
- REQ-3D-008: Típus/szín/név/ID, rövid nyitási animáció
- REQ-3D-009: 15–25 low-poly generikus modell, kategória automatikus és override
- REQ-3D-010: Egy modell ×N, rendezett elhelyezés, +N túlcsordulás, S/M/L illusztratív
- REQ-3D-011: Összes találati hely jelölése, kiválasztott hely kamera
- REQ-3D-012: 3D/2D/lista, desktop opcionális drag/drop
- REQ-3D-013: 350–600ms kamera, reduced motion, breadcrumb/back
- REQ-3D-014: Elrejthető UI, nincs idle forgás
- REQ-3D-015: Instancing, demand render, adaptív DPR, auto/low/medium/high
- REQ-3D-016: Context loss recovery, 2D fallback, FPS, offline assetek
