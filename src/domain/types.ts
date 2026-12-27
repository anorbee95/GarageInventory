export type UUID = string;
export type Role = 'owner' | 'editor' | 'viewer';
export type LocationKind = 'rack' | 'shelf' | 'container' | 'floor' | 'cabinet' | 'workbench' | 'virtual';
export type ContainerType = 'plastic' | 'cardboard' | 'toolbox' | 'organizer' | 'other';
export type Condition = 'new' | 'good' | 'used' | 'needs_repair' | 'broken';
export type AllocationKind = 'loan' | 'in_use' | 'missing';
export type SizeHint = 'S' | 'M' | 'L';
export type Wall = 'left' | 'right' | 'top' | 'bottom';
export type FloorMaterial = 'concrete' | 'epoxy' | 'tile' | 'wood';
export type LayoutKind = 'rack' | 'door' | 'workbench' | 'cabinet' | 'floor';

export interface Garage {
  id: UUID;
  name: string;
  layout_version: number;
  room_width_mm: number;
  room_length_mm: number;
  room_height_mm: number;
  wall_color: string;
  floor_material: FloorMaterial;
  created_at: string;
}
export interface Member {
  id: UUID;
  role: Role;
  display_name: string;
  monogram_color: string;
  joined_at: string;
}
export interface Location {
  id: UUID;
  parent_id: UUID | null;
  kind: LocationKind;
  code: string;
  name: string;
  is_demo: boolean;
  version: number;
  level: number | null;
  height_mm: number | null;
  container_type: ContainerType | null;
  color: string | null;
  icon: string | null;
  note: string | null;
}
export interface LayoutObject {
  id: UUID;
  kind: LayoutKind;
  location_id: UUID | null;
  name: string;
  wall: Wall | null;
  x_mm: number;
  y_mm: number;
  width_mm: number;
  depth_mm: number;
  height_mm: number;
  rotation: number;
}
export interface Category {
  id: UUID;
  parent_id: UUID | null;
  name: string;
  icon: string;
  color: string;
  position: number;
  version: number;
}
export interface Tag {
  id: UUID;
  name: string;
  color: string;
  version: number;
}
export interface FieldDef {
  id: UUID;
  category_id: UUID | null;
  name: string;
  position: number;
  version: number;
}
export interface Item {
  id: UUID;
  name: string;
  category_id: UUID | null;
  note: string;
  purchase_date: string | null;
  condition: Condition | null;
  icon_override: string | null;
  color_override: string | null;
  model_override: string | null;
  size_hint: SizeHint;
  archived_at: string | null;
  is_demo: boolean;
  created_by: UUID | null;
  created_at: string;
  updated_at: string;
  version: number;
  tag_ids: UUID[];
  custom: Record<UUID, string>;
}
/** A quantity az elérhető darabszám; a kiadott darabok az Allocation rekordokban vannak. */
export interface Stock {
  id: string;
  item_id: UUID;
  location_id: UUID;
  quantity: number;
  version: number;
  updated_by: UUID | null;
  updated_at: string;
}
export interface Allocation {
  id: UUID;
  item_id: UUID;
  location_id: UUID | null;
  location_name: string;
  kind: AllocationKind;
  quantity: number;
  original_quantity: number;
  person: string;
  note: string;
  start_date: string;
  due_date: string | null;
  closed_at: string | null;
  created_by: UUID | null;
  version: number;
}
export interface StocktakeSummary {
  matching: number;
  corrected: number;
  surplus: number;
  shortage: number;
  uncounted: number;
}
export interface Stocktake {
  id: UUID;
  name: string;
  scope_location_ids: UUID[];
  status: 'open' | 'finished' | 'cancelled';
  started_by: UUID | null;
  started_at: string;
  finished_at: string | null;
  summary: StocktakeSummary | null;
  version: number;
}
export interface StocktakeLine {
  id: UUID;
  stocktake_id: UUID;
  item_id: UUID;
  item_name: string;
  location_id: UUID;
  location_name: string;
  expected: number;
  counted: number | null;
  version: number;
}
export type HistoryKind =
  | 'created'
  | 'adjusted'
  | 'corrected'
  | 'moved'
  | 'allocated'
  | 'returned'
  | 'stocktake'
  | 'archived'
  | 'restored'
  | 'deleted';
export interface HistoryEntry {
  id: string;
  item_id: UUID;
  item_name: string;
  kind: HistoryKind;
  detail: string | null;
  delta: number | null;
  quantity_after: number | null;
  location_name: string | null;
  to_location_name: string | null;
  actor_id: UUID | null;
  at: string;
}
export interface Favorite {
  id: UUID;
}
export interface SavedFilter {
  id: string;
  name: string;
  query: string;
  filters: ItemFilters;
}
export interface ItemFilters {
  categoryId?: UUID;
  tagIds?: UUID[];
  locationId?: UUID;
  condition?: Condition;
  favorite?: boolean;
  availability?: 'available' | 'zero' | AllocationKind;
  includeZero?: boolean;
  includeArchived?: boolean;
  sort?: 'relevance' | 'name' | 'location' | 'quantity' | 'date';
}
export interface Prefs {
  id: 'me';
  theme?: 'system' | 'light' | 'dark';
  palette?: string;
  large_text?: boolean;
  last_view?: '3d' | '2d' | 'list';
  suggestions?: boolean;
  search_history?: string[];
  saved_filters?: SavedFilter[];
  sound?: boolean;
  vibration?: boolean;
  onboarding_done?: boolean;
  quick_action?: 'frequent' | 'last';
  last_location_id?: UUID;
  last_category_id?: UUID;
}

export interface EntityMap {
  garage: Garage;
  member: Member;
  location: Location;
  layout: LayoutObject;
  category: Category;
  tag: Tag;
  field: FieldDef;
  item: Item;
  stock: Stock;
  allocation: Allocation;
  stocktake: Stocktake;
  stocktake_line: StocktakeLine;
  history: HistoryEntry;
  favorite: Favorite;
  prefs: Prefs;
}
export type EntityName = keyof EntityMap;
export const ENTITY_NAMES = [
  'garage',
  'member',
  'location',
  'layout',
  'category',
  'tag',
  'field',
  'item',
  'stock',
  'allocation',
  'stocktake',
  'stocktake_line',
  'history',
  'favorite',
  'prefs',
] as const satisfies readonly EntityName[];

export const stockId = (itemId: UUID, locationId: UUID) => `${itemId}:${locationId}`;
