# Felhasználói folyamatok
```mermaid
flowchart TD
 A[OTP belépés] --> B[Sablon vagy üres garázs]
 B --> C[3D kezdőlap]
 C --> D[Keresés]
 D --> E[Tárgyadatlap]
 E --> F[Megmutatás a garázsban]
 C --> G[QR scan]
 G --> H[Polc tartalma]
 H --> I[Gyors hozzáadás vagy kivétel]
 I --> J[Helyi tranzakció és outbox]
 J --> K[Sync]
 K --> L{Ütközés?}
 L -->|Igen| M[Konfliktusközpont]
 L -->|Nem| N[Szinkronizálva]
```
Mozgatás: forrás → tárgy/qty → cél 3D/2D/lista/QR → ellenőrzés → atomi művelet. Leltár: scope → snapshot → ellenőrzés → megszakítható draft → előnézet → verzióellenőrzés → korrekció → összesítő. Meghívás: owner → email/role → token → OTP → email egyezés → tagság.
