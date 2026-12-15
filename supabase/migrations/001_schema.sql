-- Nashty Menu: tables, roles, row level security, change log.
-- Run this first in the Supabase SQL editor, then 002_seed.sql, then 003_storage.sql.

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------------
-- Staff and roles
-- ---------------------------------------------------------------------------
create table if not exists public.staff (
  user_id uuid primary key references auth.users(id) on delete cascade,
  email text not null,
  display_name text not null check (length(trim(display_name)) > 0),
  role text not null check (role in ('owner', 'operator')),
  created_at timestamptz not null default now()
);

create or replace function public.staff_role() returns text
language sql stable security definer set search_path = public as $$
  select role from public.staff where user_id = auth.uid()
$$;

create or replace function public.is_staff() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.staff where user_id = auth.uid())
$$;

create or replace function public.is_owner() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.staff where user_id = auth.uid() and role = 'owner')
$$;

create or replace function public.staff_name() returns text
language sql stable security definer set search_path = public as $$
  select display_name from public.staff where user_id = auth.uid()
$$;

-- ---------------------------------------------------------------------------
-- Settings
-- ---------------------------------------------------------------------------
create table if not exists public.app_settings (
  id int primary key default 1 check (id = 1),
  highlight_title_id text not null default 'Pilihan hari ini',
  highlight_title_en text not null default 'Today''s picks',
  operator_promo_min_pct int not null default 50 check (operator_promo_min_pct between 1 and 99),
  updated_at timestamptz not null default now(),
  updated_by uuid,
  updated_by_name text
);

create table if not exists public.merch_settings (
  id int primary key default 1 check (id = 1),
  title_id text not null default 'Nashty Merch',
  title_en text not null default 'Nashty Merch',
  subtitle_id text not null default 'Bawa pulang gayanya',
  subtitle_en text not null default 'Take the style home',
  updated_at timestamptz not null default now(),
  updated_by uuid,
  updated_by_name text
);

-- Bumped on every content change. Guests watch this one tiny row (realtime + polling).
create table if not exists public.menu_version (
  id int primary key default 1 check (id = 1),
  changed_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Menu
-- ---------------------------------------------------------------------------
create table if not exists public.menu_categories (
  id uuid primary key default gen_random_uuid(),
  name_id text not null check (length(trim(name_id)) > 0),
  name_en text not null check (length(trim(name_en)) > 0),
  subtitle_id text,
  subtitle_en text,
  sort_order int not null default 0,
  chip_group text not null default gen_random_uuid()::text,
  chip_label_id text,
  chip_label_en text,
  chip_subtitle_id text,
  chip_subtitle_en text,
  layout text not null default 'list' check (layout in ('list', 'hero')),
  is_visible boolean not null default true,
  starts_at timestamptz,
  ends_at timestamptz,
  is_highlight boolean not null default false,
  deleted_at timestamptz,
  deleted_by_name text,
  updated_at timestamptz not null default now(),
  updated_by uuid,
  updated_by_name text,
  check (ends_at is null or starts_at is null or ends_at > starts_at)
);

create table if not exists public.menu_items (
  id uuid primary key default gen_random_uuid(),
  category_id uuid not null references public.menu_categories(id),
  sort_order int not null default 0,
  name_id text not null check (length(trim(name_id)) > 0),
  name_en text not null check (length(trim(name_en)) > 0),
  desc_id text,
  desc_en text,
  price int not null check (price > 0 and price <= 10000000),
  sizes jsonb,
  price_note text,
  price_wings int check (price_wings is null or price_wings > 0),
  price_verify boolean not null default false,
  options_id text,
  options_en text,
  addon_note_id text,
  addon_note_en text,
  time_note_id text,
  time_note_en text,
  featured boolean not null default false,
  promo_price int,
  promo_label text,
  promo_active boolean not null default false,
  promo_starts_at timestamptz,
  promo_ends_at timestamptz,
  is_highlight boolean not null default false,
  highlight_order int not null default 0,
  highlight_badge text,
  heat_min int check (heat_min between 1 and 3),
  heat_max int check (heat_max between 1 and 3),
  tags text[] not null default '{}' check (cardinality(tags) <= 2),
  image_url text,
  image_prev text,
  include_in_new_menu boolean,
  available boolean not null default true,
  is_visible boolean not null default false,
  deleted_at timestamptz,
  deleted_by_name text,
  updated_at timestamptz not null default now(),
  updated_by uuid,
  updated_by_name text,
  check (promo_price is null or (promo_price > 0 and promo_price < price)),
  check (heat_min is null or heat_max is null or heat_min <= heat_max),
  check (promo_ends_at is null or promo_starts_at is null or promo_ends_at > promo_starts_at)
);
create index if not exists menu_items_category_idx on public.menu_items(category_id, sort_order);

create table if not exists public.merch_items (
  id uuid primary key default gen_random_uuid(),
  name_id text not null check (length(trim(name_id)) > 0),
  name_en text not null check (length(trim(name_en)) > 0),
  desc_id text,
  desc_en text,
  price int check (price is null or (price > 0 and price <= 10000000)),
  price_note text,
  sizes text[],
  image_url text,
  image_prev text,
  available boolean not null default true,
  is_visible boolean not null default false,
  sort_order int not null default 0,
  promo_price int,
  promo_label text,
  promo_active boolean not null default false,
  promo_starts_at timestamptz,
  promo_ends_at timestamptz,
  deleted_at timestamptz,
  deleted_by_name text,
  updated_at timestamptz not null default now(),
  updated_by uuid,
  updated_by_name text,
  check (promo_price is null or (price is not null and promo_price > 0 and promo_price < price)),
  check (promo_ends_at is null or promo_starts_at is null or promo_ends_at > promo_starts_at)
);

-- ---------------------------------------------------------------------------
-- Change log
-- ---------------------------------------------------------------------------
create table if not exists public.change_log (
  id bigserial primary key,
  at timestamptz not null default now(),
  actor uuid,
  actor_name text,
  table_name text not null,
  row_id text not null,
  action text not null,
  label text,
  old_data jsonb,
  new_data jsonb
);
create index if not exists change_log_at_idx on public.change_log(at desc);

-- ---------------------------------------------------------------------------
-- Triggers
-- ---------------------------------------------------------------------------
create or replace function public.set_audit_fields() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  new.updated_at := now();
  new.updated_by := auth.uid();
  new.updated_by_name := coalesce(public.staff_name(), 'Sistem');
  if tg_op = 'UPDATE' and to_jsonb(new) ? 'deleted_at' then
    if (to_jsonb(new)->>'deleted_at') is not null and (to_jsonb(old)->>'deleted_at') is null then
      new := jsonb_populate_record(new, jsonb_build_object('deleted_by_name', new.updated_by_name));
    end if;
  end if;
  return new;
end $$;

-- Operators may only change the daily-task columns. Everything else is owner only.
create or replace function public.guard_operator() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  allowed text[];
  changed text;
  min_pct int;
  audit text[] := array['updated_at', 'updated_by', 'updated_by_name'];
begin
  if public.staff_role() is distinct from 'operator' then
    return new;
  end if;
  if tg_table_name = 'menu_items' then
    allowed := array['available', 'image_url', 'image_prev', 'is_highlight', 'highlight_order',
      'highlight_badge', 'promo_active', 'promo_price', 'promo_label', 'promo_starts_at', 'promo_ends_at'];
  elsif tg_table_name = 'merch_items' then
    allowed := array['available', 'image_url', 'image_prev', 'price_note', 'is_visible',
      'promo_active', 'promo_price', 'promo_label', 'promo_starts_at', 'promo_ends_at'];
  elsif tg_table_name = 'app_settings' then
    allowed := array['highlight_title_id', 'highlight_title_en'];
  else
    allowed := array[]::text[];
  end if;

  select string_agg(key, ', ') into changed
  from jsonb_each(to_jsonb(new)) n
  where not (key = any(allowed || audit))
    and n.value is distinct from (to_jsonb(old) -> key);

  if changed is not null then
    raise exception 'Hanya owner yang boleh mengubah: %', changed using errcode = '42501';
  end if;

  if tg_table_name in ('menu_items', 'merch_items')
     and (to_jsonb(new)->>'promo_price') is not null
     and (to_jsonb(new)->'promo_price') is distinct from (to_jsonb(old)->'promo_price') then
    select operator_promo_min_pct into min_pct from public.app_settings where id = 1;
    if (to_jsonb(new)->>'promo_price')::int < ceil((to_jsonb(new)->>'price')::numeric * coalesce(min_pct, 50) / 100) then
      raise exception 'Harga promo terlalu rendah. Batas operator: % persen dari harga normal.', coalesce(min_pct, 50)
        using errcode = '42501';
    end if;
  end if;
  return new;
end $$;

create or replace function public.log_change() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  o jsonb := case when tg_op in ('UPDATE', 'DELETE') then to_jsonb(old) end;
  n jsonb := case when tg_op in ('INSERT', 'UPDATE') then to_jsonb(new) end;
  r jsonb := coalesce(n, o);
begin
  if tg_op = 'UPDATE' and (o - array['updated_at', 'updated_by', 'updated_by_name']) = (n - array['updated_at', 'updated_by', 'updated_by_name']) then
    return null;
  end if;
  insert into public.change_log(actor, actor_name, table_name, row_id, action, label, old_data, new_data)
  values (auth.uid(), coalesce(public.staff_name(), 'Sistem'), tg_table_name, r->>'id', lower(tg_op),
          coalesce(r->>'name_id', r->>'highlight_title_id', r->>'title_id', tg_table_name), o, n);
  update public.menu_version set changed_at = now() where id = 1;
  return null;
end $$;

do $$
declare t text;
begin
  foreach t in array array['menu_categories', 'menu_items', 'merch_items', 'app_settings', 'merch_settings'] loop
    execute format('drop trigger if exists audit_fields on public.%I', t);
    execute format('create trigger audit_fields before insert or update on public.%I for each row execute function public.set_audit_fields()', t);
    execute format('drop trigger if exists log_changes on public.%I', t);
    execute format('create trigger log_changes after insert or update or delete on public.%I for each row execute function public.log_change()', t);
  end loop;
  foreach t in array array['menu_items', 'merch_items', 'app_settings', 'merch_settings'] loop
    execute format('drop trigger if exists guard_operator on public.%I', t);
    execute format('create trigger guard_operator before update on public.%I for each row execute function public.guard_operator()', t);
  end loop;
end $$;

-- Keep at least one owner.
create or replace function public.keep_one_owner() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if (tg_op = 'DELETE' and old.role = 'owner') or (tg_op = 'UPDATE' and old.role = 'owner' and new.role <> 'owner') then
    if (select count(*) from public.staff where role = 'owner' and user_id <> old.user_id) = 0 then
      raise exception 'Harus ada minimal satu owner.';
    end if;
  end if;
  return coalesce(new, old);
end $$;
drop trigger if exists keep_one_owner on public.staff;
create trigger keep_one_owner before update or delete on public.staff
  for each row execute function public.keep_one_owner();

-- ---------------------------------------------------------------------------
-- Functions the dashboard calls
-- ---------------------------------------------------------------------------

-- Owner adds an existing Supabase Auth user (created in the dashboard) to the staff list.
create or replace function public.add_staff(p_email text, p_name text, p_role text) returns void
language plpgsql security definer set search_path = public, auth as $$
declare uid uuid;
begin
  if not public.is_owner() then
    raise exception 'Hanya owner yang boleh mengelola akun.' using errcode = '42501';
  end if;
  select id into uid from auth.users where lower(email) = lower(trim(p_email));
  if uid is null then
    raise exception 'Email belum terdaftar di Supabase Auth. Buat user-nya dulu.';
  end if;
  insert into public.staff(user_id, email, display_name, role)
  values (uid, lower(trim(p_email)), trim(p_name), p_role)
  on conflict (user_id) do update set display_name = excluded.display_name, role = excluded.role;
end $$;

-- Owner restores a row to how it was before a logged change.
create or replace function public.restore_change(p_log_id bigint) returns void
language plpgsql security definer set search_path = public as $$
declare
  rec public.change_log;
  cols text;
begin
  if not public.is_owner() then
    raise exception 'Hanya owner yang boleh mengembalikan perubahan.' using errcode = '42501';
  end if;
  select * into rec from public.change_log where id = p_log_id;
  if rec.id is null or rec.old_data is null then
    raise exception 'Perubahan ini tidak bisa dikembalikan.';
  end if;
  select string_agg(quote_ident(column_name), ', ') into cols
  from information_schema.columns
  where table_schema = 'public' and table_name = rec.table_name
    and column_name not in ('id', 'updated_at', 'updated_by', 'updated_by_name');
  if rec.action = 'delete' then
    execute format('insert into public.%I select * from jsonb_populate_record(null::public.%I, $1)', rec.table_name, rec.table_name)
      using rec.old_data;
  else
    execute format('update public.%I set (%s) = (select %s from jsonb_populate_record(null::public.%I, $1)) where id::text = $2',
      rec.table_name, cols, cols, rec.table_name) using rec.old_data, rec.row_id;
  end if;
end $$;

-- Permanently removes trash older than 30 days. Schedule it daily (see README).
create or replace function public.purge_trash() returns void
language plpgsql security definer set search_path = public as $$
begin
  delete from public.menu_items where deleted_at < now() - interval '30 days';
  delete from public.merch_items where deleted_at < now() - interval '30 days';
  delete from public.menu_categories c where c.deleted_at < now() - interval '30 days'
    and not exists (select 1 from public.menu_items i where i.category_id = c.id);
end $$;

-- ---------------------------------------------------------------------------
-- Row level security
-- ---------------------------------------------------------------------------
alter table public.staff enable row level security;
alter table public.app_settings enable row level security;
alter table public.merch_settings enable row level security;
alter table public.menu_version enable row level security;
alter table public.menu_categories enable row level security;
alter table public.menu_items enable row level security;
alter table public.merch_items enable row level security;
alter table public.change_log enable row level security;

drop policy if exists staff_read on public.staff;
create policy staff_read on public.staff for select to authenticated
  using (user_id = auth.uid() or public.is_owner());
drop policy if exists staff_owner_write on public.staff;
create policy staff_owner_write on public.staff for all to authenticated
  using (public.is_owner()) with check (public.is_owner());

drop policy if exists settings_read on public.app_settings;
create policy settings_read on public.app_settings for select to anon, authenticated using (true);
drop policy if exists settings_staff_update on public.app_settings;
create policy settings_staff_update on public.app_settings for update to authenticated
  using (public.is_staff()) with check (public.is_staff());

drop policy if exists merch_settings_read on public.merch_settings;
create policy merch_settings_read on public.merch_settings for select to anon, authenticated using (true);
drop policy if exists merch_settings_staff_update on public.merch_settings;
create policy merch_settings_staff_update on public.merch_settings for update to authenticated
  using (public.is_staff()) with check (public.is_staff());

drop policy if exists version_read on public.menu_version;
create policy version_read on public.menu_version for select to anon, authenticated using (true);

drop policy if exists categories_public_read on public.menu_categories;
create policy categories_public_read on public.menu_categories for select to anon, authenticated
  using (is_visible and deleted_at is null);
drop policy if exists categories_staff_read on public.menu_categories;
create policy categories_staff_read on public.menu_categories for select to authenticated
  using (public.is_staff());
drop policy if exists categories_owner_insert on public.menu_categories;
create policy categories_owner_insert on public.menu_categories for insert to authenticated
  with check (public.is_owner());
drop policy if exists categories_owner_update on public.menu_categories;
create policy categories_owner_update on public.menu_categories for update to authenticated
  using (public.is_owner()) with check (public.is_owner());
drop policy if exists categories_owner_delete on public.menu_categories;
create policy categories_owner_delete on public.menu_categories for delete to authenticated
  using (public.is_owner());

drop policy if exists items_public_read on public.menu_items;
create policy items_public_read on public.menu_items for select to anon, authenticated
  using (is_visible and deleted_at is null);
drop policy if exists items_staff_read on public.menu_items;
create policy items_staff_read on public.menu_items for select to authenticated
  using (public.is_staff());
drop policy if exists items_owner_insert on public.menu_items;
create policy items_owner_insert on public.menu_items for insert to authenticated
  with check (public.is_owner());
drop policy if exists items_staff_update on public.menu_items;
create policy items_staff_update on public.menu_items for update to authenticated
  using (public.is_staff()) with check (public.is_staff());
drop policy if exists items_owner_delete on public.menu_items;
create policy items_owner_delete on public.menu_items for delete to authenticated
  using (public.is_owner());

drop policy if exists merch_public_read on public.merch_items;
create policy merch_public_read on public.merch_items for select to anon, authenticated
  using (is_visible and deleted_at is null);
drop policy if exists merch_staff_read on public.merch_items;
create policy merch_staff_read on public.merch_items for select to authenticated
  using (public.is_staff());
drop policy if exists merch_owner_insert on public.merch_items;
create policy merch_owner_insert on public.merch_items for insert to authenticated
  with check (public.is_owner());
drop policy if exists merch_staff_update on public.merch_items;
create policy merch_staff_update on public.merch_items for update to authenticated
  using (public.is_staff()) with check (public.is_staff());
drop policy if exists merch_owner_delete on public.merch_items;
create policy merch_owner_delete on public.merch_items for delete to authenticated
  using (public.is_owner());

drop policy if exists log_owner_read on public.change_log;
create policy log_owner_read on public.change_log for select to authenticated
  using (public.is_owner());

-- ---------------------------------------------------------------------------
-- Table privileges (defence in depth on top of RLS)
-- ---------------------------------------------------------------------------
revoke all on public.staff, public.app_settings, public.merch_settings, public.menu_version,
  public.menu_categories, public.menu_items, public.merch_items, public.change_log from anon;
revoke all on public.change_log from authenticated;
revoke insert, update, delete on public.menu_version from authenticated;

grant select on public.app_settings, public.merch_settings, public.menu_version, public.menu_categories to anon;
grant select on public.change_log to authenticated;

-- Guests never see staff-only columns (price_wings, include_in_new_menu, old photo, who edited).
grant select (id, category_id, sort_order, name_id, name_en, desc_id, desc_en, price, sizes, price_note,
  options_id, options_en, addon_note_id, addon_note_en, time_note_id, time_note_en, featured,
  promo_price, promo_label, promo_active, promo_starts_at, promo_ends_at, is_highlight, highlight_order,
  highlight_badge, heat_min, heat_max, tags, image_url, available, is_visible, deleted_at, updated_at)
  on public.menu_items to anon;
grant select (id, name_id, name_en, desc_id, desc_en, price, price_note, sizes, image_url, available,
  is_visible, sort_order, promo_price, promo_label, promo_active, promo_starts_at, promo_ends_at, deleted_at, updated_at)
  on public.merch_items to anon;

revoke execute on function public.add_staff(text, text, text) from anon, public;
revoke execute on function public.restore_change(bigint) from anon, public;
revoke execute on function public.purge_trash() from anon, authenticated, public;
grant execute on function public.add_staff(text, text, text) to authenticated;
grant execute on function public.restore_change(bigint) to authenticated;

insert into public.app_settings(id) values (1) on conflict do nothing;
insert into public.merch_settings(id) values (1) on conflict do nothing;
insert into public.menu_version(id) values (1) on conflict do nothing;

-- Realtime: guests only listen to menu_version.
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'menu_version') then
      alter publication supabase_realtime add table public.menu_version;
    end if;
  end if;
end $$;
