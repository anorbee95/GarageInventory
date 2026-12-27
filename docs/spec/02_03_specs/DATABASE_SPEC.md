# Adatbázis és biztonság

Javasolt táblák (pontos DDL a fejlesztés része): profiles(user_id, display_name, monogram_color), garages(id,name,layout_version), garage_members(garage_id,user_id,role), invitations(id,garage_id,email,role,token_hash,expires_at,used_at), locations(id,garage_id,parent_id,type,code,name), layout_objects(id,garage_id,location_id,x_mm,y_mm,width_mm,depth_mm,height_mm,rotation), shelves(location_id,rack_id,level,height_mm), containers(location_id,type,color,icon,note), items(id,garage_id,name,category_id,note,purchase_date,condition,icon_override,color_override,archived_at,created_by), inventory_stock(item_id,location_id,garage_id,quantity,version), categories, tags, item_tags, custom_field_definitions, custom_field_values, favorites, user_preferences, loans, stocktakes, stocktake_lines, item_history, operation_receipts, change_log. Minden módosítható rekord verziózott; composite FK vagy egyenértékű garázshatár. A doboz maga location, fizikai helye szülőből származik. Elhelyezésre vár virtuális location. A készlet elérhető mennyiség; kölcsön külön rekord; használatban/hiányzik mennyiségi szemantika tisztázandó implementáció előtt, ne számolja kétszer. Technikai tombstone nem lomtár. Audit korlátlan, kézi törlés jogosultságát tisztázni; törlés után minimális rekord. RLS minden exponált táblán, explicit GRANT, invoker alapból, definer csak indokolt privát helper, fix search_path és explicit auth ellenőrzés. Ne használj user_metadata-t jogosultságra. Közvetlen írás ne kerülhesse meg az invariánsokat. Snapshot és change cursor commit-sorrendjét ne naiv sequence/max alapján oldd meg: garázsonként tranzakciós számláló zárolással vagy bizonyított alternatíva. Adatmodell és ER-diagram frissítendő tényleges DDL alapján.

## Kötelező követelmények
- REQ-DB-001: UUID, UTC, verzió, normalizált relációk, garázshatárok, indexek
- REQ-DB-002: Pontosan egy tulajdonos, három szerep, személyes beállítások
- REQ-DB-003: Állvány/polc/doboz/padló/szekrény/munkapad/virtuális hely, ciklus és három dobozszint tiltása
- REQ-DB-004: Közös item, helyenként egyedi stock, nemnegatív egész, nulla megőrzése
- REQ-DB-005: Két kategóriaszint, címkék, szöveges mezők, kedvencek
- REQ-DB-006: Delta, korrekció, részleges és tömeges mozgatás atomi tranzakcióban
- REQ-DB-007: Egyedi doboz, részfa validáció, foglalt hely törlésének tiltása
- REQ-DB-008: Elérhető készlet levonás, részleges visszavétel, aktív kölcsön törlésblokkolás
- REQ-DB-009: Létrehozás/készletváltozás/törlés, történeti név, minimális tombstone, nincs lomtár
- REQ-DB-010: Műveletazonosító és eredmény tranzakcióban, ismétlés nem dupláz
- REQ-DB-011: Konzisztens snapshot, commit-sorrendű tartós változásfolyam, legalább 90 nap
- REQ-DB-012: Default deny, tagság/role minden API-n, explicit grants, privát belső táblák
- REQ-DB-013: Lejárt meghívók és technikai naplók, biztonságos retention és régi művelet tiltása
- REQ-DB-014: pgTAP és valódi párhuzamos tranzakció, RLS negatív tesztek
