# Adatmodell

A tényleges DDL (`supabase/migrations`) alapján. Minden garázshoz kötött tábla összetett idegen kulccsal (`garage_id, id`) hivatkozik, így garázsok között nem lehet kapcsolatot létrehozni.

```mermaid
erDiagram
  auth_users ||--o| profiles : ""
  garages ||--|{ garage_members : "pontosan egy tulajdonos"
  profiles ||--o{ garage_members : ""
  garages ||--o{ invitations : "token hash, 7 nap"
  garages ||--|{ locations : ""
  locations ||--o{ locations : "parent_id"
  locations ||--o| shelves : "szint, magasság"
  locations ||--o| containers : "típus, szín, ikon"
  locations ||--o| layout_objects : "helyzet mm-ben"
  garages ||--o{ layout_objects : "ajtó: hely nélkül"
  garages ||--o{ categories : ""
  categories ||--o{ categories : "legfeljebb 2 szint"
  categories ||--o{ custom_field_definitions : ""
  categories ||--o{ items : ""
  items ||--o{ item_tags : ""
  tags ||--o{ item_tags : ""
  items ||--o{ custom_field_values : ""
  custom_field_definitions ||--o{ custom_field_values : ""
  items ||--o{ inventory_stock : "elérhető darab helyenként"
  locations ||--o{ inventory_stock : ""
  items ||--o{ allocations : "kölcsön, használatban, hiányzik"
  locations |o--o{ allocations : "eredeti hely"
  garages ||--o{ stocktakes : ""
  stocktakes ||--|{ stocktake_lines : "pillanatkép és számolt"
  items |o--o{ item_history : "FK nélkül, törlés után is marad"
  items ||--o{ favorites : "személyes"
  profiles ||--o{ user_preferences : "személyes"
  garages ||--|| garage_sync_state : "seq, floor"
  garages ||--o{ change_log : "entitásonként egy sor"
  garages ||--o{ operation_receipts : "private séma"
```

| Fogalom | Szabály |
|---|---|
| Készlet | `inventory_stock.quantity` = **elérhető** darab. Teljes = elérhető + nyitott `allocations.quantity`. Kétszer nem számol. |
| Hely | rack, shelf, container, floor, cabinet, workbench, virtual. Tárgy rackre nem kerülhet, csak polcra. |
| Dobozmélység | állvány › polc › doboz › doboz; a harmadik dobozszint tiltott |
| `change_log` | entitásonként a legutolsó változás sorszáma; a törlésjelző 90 napig él |
| `private.*` | `operation_receipts`, `owner_allowlist`, `rate_limits`: a Data API-n nem érhetők el |
