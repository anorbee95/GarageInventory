-- 5. publikus RPC felület (invoker burkolók), RLS és explicit jogosultságok
create function public.get_snapshot(p_garage uuid) returns jsonb language sql stable security invoker set search_path = '' as $$ select private.get_snapshot(p_garage) $$;
create function public.pull_changes(p_garage uuid, p_since bigint, p_limit integer default 500) returns jsonb language sql stable security invoker set search_path = '' as $$ select private.pull_changes(p_garage, p_since, p_limit) $$;
create function public.get_my_context() returns jsonb language sql stable security invoker set search_path = '' as $$ select private.get_my_context() $$;
create function public.save_profile(p_name text, p_color text) returns void language sql security invoker set search_path = '' as $$ select private.save_profile(p_name, p_color) $$;
create function public.create_garage(p_id uuid, p_layout jsonb) returns uuid language sql security invoker set search_path = '' as $$ select private.create_garage(p_id, p_layout) $$;
create function public.create_invitation(p_garage uuid, p_email text, p_role public.member_role) returns jsonb language sql security invoker set search_path = '' as $$ select private.create_invitation(p_garage, p_email, p_role) $$;
create function public.revoke_invitation(p_id uuid) returns void language sql security invoker set search_path = '' as $$ select private.revoke_invitation(p_id) $$;
create function public.accept_invitation(p_token text) returns jsonb language sql security invoker set search_path = '' as $$ select private.accept_invitation(p_token) $$;
create function public.set_member_role(p_garage uuid, p_user uuid, p_role public.member_role) returns void language sql security invoker set search_path = '' as $$ select private.set_member_role(p_garage, p_user, p_role) $$;
create function public.remove_member(p_garage uuid, p_user uuid) returns void language sql security invoker set search_path = '' as $$ select private.remove_member(p_garage, p_user) $$;
create function public.transfer_ownership(p_garage uuid, p_user uuid) returns void language sql security invoker set search_path = '' as $$ select private.transfer_ownership(p_garage, p_user) $$;
create function public.delete_garage(p_garage uuid, p_name text) returns void language sql security invoker set search_path = '' as $$ select private.delete_garage(p_garage, p_name) $$;
create function public.export_my_data() returns jsonb language sql stable security invoker set search_path = '' as $$ select private.export_my_data() $$;
create function public.delete_account() returns void language sql security invoker set search_path = '' as $$ select private.delete_account() $$;

-- Alapból minden tiltott (a Supabase alapértelmezett grantjait is visszavonjuk).
do $$ declare t record; begin
  for t in select tablename from pg_tables where schemaname = 'public' loop
    execute format('alter table public.%I enable row level security', t.tablename);
    execute format('alter table public.%I force row level security', t.tablename);
    execute format('revoke all on public.%I from public, anon, authenticated', t.tablename);
  end loop;
end $$;
revoke all on all tables in schema private from public, anon, authenticated;
revoke all on all functions in schema private from public, anon, authenticated;
revoke all on all functions in schema public from public, anon, authenticated;
alter default privileges in schema public revoke all on tables from anon, authenticated;
alter default privileges in schema public revoke execute on functions from public, anon, authenticated;
alter default privileges in schema private revoke execute on functions from public;

-- FORCE RLS mellett a definer függvények tulajdonosának is kell szabály; a Supabase postgres szerepköre BYPASSRLS.
do $$ declare t record; begin
  if not (select rolbypassrls or rolsuper from pg_roles where rolname = current_user) then
    for t in select tablename from pg_tables where schemaname = 'public' loop
      execute format('alter table public.%I no force row level security', t.tablename);
    end loop;
  end if;
end $$;

-- Olvasás: csak a saját garázs. Írási jog egyetlen táblán sincs, minden módosítás RPC.
do $$ declare t text; begin
  foreach t in array array['garage_members', 'locations', 'shelves', 'containers', 'layout_objects', 'categories', 'tags',
    'custom_field_definitions', 'items', 'item_tags', 'custom_field_values', 'inventory_stock', 'allocations', 'stocktakes',
    'stocktake_lines', 'item_history', 'garage_sync_state'] loop
    execute format('create policy member_read on public.%I for select to authenticated using ((select private.is_member(garage_id)))', t);
    execute format('grant select on public.%I to authenticated', t);
  end loop;
end $$;
create policy member_read on public.garages for select to authenticated using ((select private.is_member(id)));
create policy own_or_shared_read on public.profiles for select to authenticated using (user_id = (select auth.uid()) or (select private.shares_garage(user_id)));
create policy own_read on public.favorites for select to authenticated using (user_id = (select auth.uid()) and (select private.is_member(garage_id)));
create policy own_read on public.user_preferences for select to authenticated using (user_id = (select auth.uid()) and (select private.is_member(garage_id)));
create policy owner_read on public.invitations for select to authenticated using ((select private.current_role_in(garage_id)) = 'owner');
grant select on public.garages, public.profiles, public.favorites, public.user_preferences to authenticated;
-- A token hash oszlop senkinek nem olvasható.
grant select (id, garage_id, email, role, created_at, expires_at, used_at, revoked_at) on public.invitations to authenticated;
-- change_log: nincs grant, csak pull_changes éri el.

grant usage on schema private to authenticated, service_role;
grant execute on function private.is_member(uuid), private.shares_garage(uuid), private.current_role_in(uuid),
  private.apply_operations(uuid, jsonb), private.get_snapshot(uuid), private.pull_changes(uuid, bigint, integer), private.get_my_context(),
  private.save_profile(text, text), private.create_garage(uuid, jsonb), private.create_invitation(uuid, text, public.member_role),
  private.revoke_invitation(uuid), private.accept_invitation(text), private.set_member_role(uuid, uuid, public.member_role),
  private.remove_member(uuid, uuid), private.transfer_ownership(uuid, uuid), private.delete_garage(uuid, text),
  private.export_my_data(), private.delete_account() to authenticated;
grant execute on function public.apply_operations(uuid, jsonb), public.get_snapshot(uuid), public.pull_changes(uuid, bigint, integer),
  public.get_my_context(), public.save_profile(text, text), public.create_garage(uuid, jsonb),
  public.create_invitation(uuid, text, public.member_role), public.revoke_invitation(uuid), public.accept_invitation(text),
  public.set_member_role(uuid, uuid, public.member_role), public.remove_member(uuid, uuid), public.transfer_ownership(uuid, uuid),
  public.delete_garage(uuid, text), public.export_my_data(), public.delete_account() to authenticated;
grant execute on function public.allow_owner(text), private.run_maintenance(interval) to service_role;

-- Realtime csak jelzés: a számláló sorának változása. A publikáció csak Supabase környezetben létezik.
do $$ begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.garage_sync_state;
  end if;
end $$;

-- Napi karbantartás, ha a pg_cron elérhető. Ha nem, lásd docs/TELEPITES.md.
do $$ begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    create extension if not exists pg_cron;
    perform cron.schedule('gip-maintenance', '17 3 * * *', 'select private.run_maintenance()');
  end if;
exception when others then
  raise notice 'pg_cron ütemezés kihagyva: %', sqlerrm;
end $$;
