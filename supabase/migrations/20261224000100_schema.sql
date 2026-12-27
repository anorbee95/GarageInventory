-- Garage Inventory Pro – 1. séma
-- Minden azonosító UUID, minden időbélyeg timestamptz (UTC), minden hossz egész mm.
create schema if not exists private;
revoke all on schema private from public;

create type public.member_role as enum ('owner', 'editor', 'viewer');
create type public.location_kind as enum ('rack', 'shelf', 'container', 'floor', 'cabinet', 'workbench', 'virtual');
create type public.container_type as enum ('plastic', 'cardboard', 'toolbox', 'organizer', 'other');
create type public.item_condition as enum ('new', 'good', 'used', 'needs_repair', 'broken');
create type public.allocation_kind as enum ('loan', 'in_use', 'missing');
create type public.stocktake_status as enum ('open', 'finished', 'cancelled');
create type public.history_kind as enum (
  'created', 'adjusted', 'corrected', 'moved', 'allocated', 'returned', 'stocktake', 'archived', 'restored', 'deleted'
);

create table public.profiles (
  user_id uuid primary key references auth.users (id) on delete cascade,
  display_name text not null check (char_length(btrim(display_name)) between 1 and 60),
  monogram_color text not null default '#F59E0B' check (monogram_color ~ '^#[0-9A-Fa-f]{6}$'),
  version integer not null default 1,
  updated_at timestamptz not null default now()
);

create table public.garages (
  id uuid primary key,
  name text not null check (char_length(btrim(name)) between 1 and 80),
  layout_version integer not null default 1,
  room_width_mm integer not null check (room_width_mm between 1000 and 50000),
  room_length_mm integer not null check (room_length_mm between 1000 and 50000),
  room_height_mm integer not null check (room_height_mm between 1500 and 10000),
  wall_color text not null default '#2A323D' check (wall_color ~ '^#[0-9A-Fa-f]{6}$'),
  floor_material text not null default 'concrete' check (floor_material in ('concrete', 'epoxy', 'tile', 'wood')),
  created_at timestamptz not null default now()
);

create table public.garage_members (
  garage_id uuid not null references public.garages (id) on delete cascade,
  user_id uuid not null references public.profiles (user_id) on delete cascade,
  role public.member_role not null,
  joined_at timestamptz not null default now(),
  primary key (garage_id, user_id)
);
-- Pontosan egy tulajdonos: a „legfeljebb egy” index, a „legalább egy” a halasztott triggerben (2. migráció).
create unique index garage_members_one_owner on public.garage_members (garage_id) where role = 'owner';
create index garage_members_user on public.garage_members (user_id);

create table public.invitations (
  id uuid primary key default gen_random_uuid(),
  garage_id uuid not null references public.garages (id) on delete cascade,
  email text not null check (email = lower(btrim(email)) and email like '%_@_%'),
  role public.member_role not null check (role <> 'owner'),
  token_hash bytea not null unique,
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  used_at timestamptz,
  revoked_at timestamptz
);
create unique index invitations_one_active on public.invitations (garage_id, email)
  where used_at is null and revoked_at is null;

create table public.locations (
  id uuid primary key,
  garage_id uuid not null references public.garages (id) on delete cascade,
  parent_id uuid,
  kind public.location_kind not null,
  code text not null check (code = btrim(code) and char_length(code) between 1 and 24),
  name text not null check (char_length(btrim(name)) between 1 and 80),
  is_demo boolean not null default false,
  version integer not null default 1,
  updated_at timestamptz not null default now(),
  unique (garage_id, id),
  foreign key (garage_id, parent_id) references public.locations (garage_id, id),
  check (parent_id is null or parent_id <> id),
  check ((kind in ('shelf', 'container')) = (parent_id is not null))
);
create unique index locations_code on public.locations (garage_id, lower(code));
create unique index locations_one_virtual on public.locations (garage_id) where kind = 'virtual';
create index locations_parent on public.locations (garage_id, parent_id);

create table public.shelves (
  location_id uuid primary key,
  garage_id uuid not null,
  rack_id uuid not null,
  level integer not null check (level between 1 and 20),
  height_mm integer not null check (height_mm between 0 and 10000),
  foreign key (garage_id, location_id) references public.locations (garage_id, id) on delete cascade,
  foreign key (garage_id, rack_id) references public.locations (garage_id, id) on delete cascade,
  unique (rack_id, level) deferrable initially deferred
);

create table public.containers (
  location_id uuid primary key,
  garage_id uuid not null,
  type public.container_type not null default 'plastic',
  color text not null default '#F59E0B' check (color ~ '^#[0-9A-Fa-f]{6}$'),
  icon text not null default 'package' check (char_length(icon) between 1 and 40),
  note text not null default '' check (char_length(note) <= 2000),
  foreign key (garage_id, location_id) references public.locations (garage_id, id) on delete cascade
);

create table public.layout_objects (
  id uuid primary key,
  garage_id uuid not null references public.garages (id) on delete cascade,
  kind text not null check (kind in ('rack', 'door', 'workbench', 'cabinet', 'floor')),
  location_id uuid,
  name text not null check (char_length(btrim(name)) between 1 and 80),
  wall text check (wall in ('left', 'right', 'top', 'bottom')),
  x_mm integer not null check (x_mm >= 0),
  y_mm integer not null check (y_mm >= 0),
  width_mm integer not null check (width_mm between 50 and 20000),
  depth_mm integer not null check (depth_mm between 10 and 20000),
  height_mm integer not null check (height_mm between 0 and 10000),
  rotation integer not null default 0 check (rotation in (0, 90, 180, 270)),
  foreign key (garage_id, location_id) references public.locations (garage_id, id) on delete cascade,
  check ((kind = 'door') = (location_id is null)),
  check ((kind = 'door') = (wall is not null)),
  check (location_id is null or location_id = id)
);
create index layout_objects_garage on public.layout_objects (garage_id);

create table public.categories (
  id uuid primary key,
  garage_id uuid not null references public.garages (id) on delete cascade,
  parent_id uuid,
  name text not null check (char_length(btrim(name)) between 1 and 60),
  icon text not null default 'tag' check (char_length(icon) between 1 and 40),
  color text not null default '#8D98A8' check (color ~ '^#[0-9A-Fa-f]{6}$'),
  position integer not null default 0,
  version integer not null default 1,
  unique (garage_id, id),
  foreign key (garage_id, parent_id) references public.categories (garage_id, id),
  check (parent_id is null or parent_id <> id)
);
create unique index categories_name on public.categories
  (garage_id, coalesce(parent_id, '00000000-0000-0000-0000-000000000000'::uuid), lower(name));

create table public.tags (
  id uuid primary key,
  garage_id uuid not null references public.garages (id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 40),
  color text not null default '#8D98A8' check (color ~ '^#[0-9A-Fa-f]{6}$'),
  version integer not null default 1,
  unique (garage_id, id)
);
create unique index tags_name on public.tags (garage_id, lower(name));

create table public.custom_field_definitions (
  id uuid primary key,
  garage_id uuid not null references public.garages (id) on delete cascade,
  category_id uuid,
  name text not null check (char_length(btrim(name)) between 1 and 60),
  position integer not null default 0,
  version integer not null default 1,
  unique (garage_id, id),
  foreign key (garage_id, category_id) references public.categories (garage_id, id) on delete cascade
);

create table public.items (
  id uuid primary key,
  garage_id uuid not null references public.garages (id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 120),
  category_id uuid,
  note text not null default '' check (char_length(note) <= 4000),
  purchase_date date,
  condition public.item_condition,
  icon_override text check (char_length(icon_override) between 1 and 40),
  color_override text check (color_override ~ '^#[0-9A-Fa-f]{6}$'),
  model_override text check (char_length(model_override) between 1 and 40),
  size_hint text not null default 'M' check (size_hint in ('S', 'M', 'L')),
  archived_at timestamptz,
  is_demo boolean not null default false,
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  version integer not null default 1,
  unique (garage_id, id),
  foreign key (garage_id, category_id) references public.categories (garage_id, id)
);
create index items_category on public.items (garage_id, category_id);

create table public.item_tags (
  garage_id uuid not null,
  item_id uuid not null,
  tag_id uuid not null,
  primary key (item_id, tag_id),
  foreign key (garage_id, item_id) references public.items (garage_id, id) on delete cascade,
  foreign key (garage_id, tag_id) references public.tags (garage_id, id) on delete cascade
);
create index item_tags_tag on public.item_tags (tag_id);

create table public.custom_field_values (
  garage_id uuid not null,
  item_id uuid not null,
  field_id uuid not null,
  value text not null check (char_length(value) between 1 and 500),
  primary key (item_id, field_id),
  foreign key (garage_id, item_id) references public.items (garage_id, id) on delete cascade,
  foreign key (garage_id, field_id) references public.custom_field_definitions (garage_id, id) on delete cascade
);
create index custom_field_values_field on public.custom_field_values (field_id);

-- A quantity az ELÉRHETŐ darabszám. A kölcsönadott / használatban lévő / hiányzó darab az allocations táblában él.
create table public.inventory_stock (
  garage_id uuid not null,
  item_id uuid not null,
  location_id uuid not null,
  quantity integer not null check (quantity between 0 and 1000000),
  version integer not null default 1,
  updated_by uuid references auth.users (id) on delete set null,
  updated_at timestamptz not null default now(),
  primary key (item_id, location_id),
  foreign key (garage_id, item_id) references public.items (garage_id, id) on delete cascade,
  foreign key (garage_id, location_id) references public.locations (garage_id, id)
);
create index inventory_stock_location on public.inventory_stock (garage_id, location_id);

create table public.allocations (
  id uuid primary key,
  garage_id uuid not null,
  item_id uuid not null,
  location_id uuid,
  location_name text not null,
  kind public.allocation_kind not null,
  quantity integer not null check (quantity >= 0),
  original_quantity integer not null check (original_quantity > 0),
  person text not null default '' check (char_length(person) <= 80),
  note text not null default '' check (char_length(note) <= 1000),
  start_date date not null,
  due_date date,
  closed_at timestamptz,
  created_by uuid references auth.users (id) on delete set null,
  version integer not null default 1,
  foreign key (garage_id, item_id) references public.items (garage_id, id) on delete cascade,
  foreign key (garage_id, location_id) references public.locations (garage_id, id),
  check (quantity <= original_quantity),
  check ((quantity = 0) = (closed_at is not null)),
  check (closed_at is not null or location_id is not null),
  check (kind <> 'loan' or char_length(btrim(person)) > 0),
  check (due_date is null or due_date >= start_date)
);
create index allocations_item on public.allocations (garage_id, item_id);
create index allocations_location on public.allocations (location_id) where closed_at is null;

create table public.stocktakes (
  id uuid primary key,
  garage_id uuid not null references public.garages (id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 120),
  scope_location_ids uuid[] not null,
  status public.stocktake_status not null default 'open',
  started_by uuid references auth.users (id) on delete set null,
  started_at timestamptz not null default now(),
  finished_at timestamptz,
  summary jsonb,
  version integer not null default 1,
  unique (garage_id, id)
);

create table public.stocktake_lines (
  id uuid primary key,
  garage_id uuid not null,
  stocktake_id uuid not null,
  item_id uuid,
  item_name text not null,
  location_id uuid,
  location_name text not null,
  expected integer not null check (expected >= 0),
  counted integer check (counted between 0 and 1000000),
  version integer not null default 1,
  foreign key (garage_id, stocktake_id) references public.stocktakes (garage_id, id) on delete cascade,
  unique (stocktake_id, item_id, location_id)
);
create index stocktake_lines_item on public.stocktake_lines (item_id);
create index stocktake_lines_location on public.stocktake_lines (location_id);

-- Az előzmény szándékosan nem hivatkozik FK-val az itemre: a törlés minimális bejegyzése megmarad.
create table public.item_history (
  id uuid primary key default gen_random_uuid(),
  garage_id uuid not null references public.garages (id) on delete cascade,
  item_id uuid not null,
  item_name text not null,
  kind public.history_kind not null,
  detail text,
  delta integer,
  quantity_after integer,
  location_name text,
  to_location_name text,
  actor_id uuid references auth.users (id) on delete set null,
  at timestamptz not null default now()
);
create index item_history_item on public.item_history (garage_id, item_id, at desc);

create table public.favorites (
  garage_id uuid not null,
  user_id uuid not null references public.profiles (user_id) on delete cascade,
  item_id uuid not null,
  created_at timestamptz not null default now(),
  primary key (user_id, item_id),
  foreign key (garage_id, item_id) references public.items (garage_id, id) on delete cascade
);
create index favorites_item on public.favorites (item_id);

create table public.user_preferences (
  garage_id uuid not null references public.garages (id) on delete cascade,
  user_id uuid not null references public.profiles (user_id) on delete cascade,
  data jsonb not null default '{}'::jsonb check (jsonb_typeof(data) = 'object' and pg_column_size(data) < 65536),
  version integer not null default 1,
  primary key (garage_id, user_id)
);

-- Szinkron: garázsonkénti tranzakciós számláló. A sor zárolása commitig tart, ezért seq sorrend = commit sorrend.
create table public.garage_sync_state (
  garage_id uuid primary key references public.garages (id) on delete cascade,
  seq bigint not null default 0,
  tombstone_floor bigint not null default 0,
  receipt_floor bigint not null default 0,
  updated_at timestamptz not null default now()
);

-- Entitásonként egy sor, mindig a legutolsó változás sorszámával; törlésnél tombstone.
create table public.change_log (
  garage_id uuid not null references public.garages (id) on delete cascade,
  entity text not null,
  entity_id text not null,
  user_id uuid,
  seq bigint not null,
  deleted boolean not null default false,
  at timestamptz not null default now(),
  primary key (garage_id, entity, entity_id)
);
create index change_log_seq on public.change_log (garage_id, seq);
create index change_log_tombstones on public.change_log (at) where deleted;

create table private.operation_receipts (
  op_id uuid primary key,
  garage_id uuid not null references public.garages (id) on delete cascade,
  user_id uuid,
  request_hash bytea not null,
  result jsonb not null,
  seq bigint not null,
  at timestamptz not null default now()
);
create index operation_receipts_at on private.operation_receipts (garage_id, at);

-- Garázst csak engedélyezett (bootstrapelt) e-mail hozhat létre.
create table private.owner_allowlist (
  email text primary key check (email = lower(btrim(email))),
  created_at timestamptz not null default now()
);
create table private.rate_limits (
  key text not null,
  at timestamptz not null default now()
);
create index rate_limits_key on private.rate_limits (key, at);
