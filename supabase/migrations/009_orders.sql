-- Online orders.
-- Guests never write to the orders table directly. They can only call place_order (which works out every
-- price from the menu itself) and claim_paid / get_receipt with the secret token of their own order.
-- Staff read orders; only Operator accounts can move an order on (accept, ready, done, reject).

create table if not exists public.orders (
  id uuid primary key default gen_random_uuid(),
  -- Secret for the guest's own receipt page. Never shown to anyone else.
  token uuid not null unique default gen_random_uuid(),
  -- Ticket number "201226-014": Jakarta date (DDMMYY) and the day's count. Given when the order reaches the
  -- cashier: at once for "pay at the cashier", when the guest taps "I've paid" for QRIS.
  code text unique,
  day date,
  seq int,
  name text not null check (length(trim(name)) between 1 and 40),
  mode text not null check (mode in ('dine', 'pickup')),
  pickup_minutes int check (pickup_minutes in (30, 60)),
  pay_method text not null check (pay_method in ('qris', 'cashier')),
  -- pending: QRIS shown, guest has not tapped "I've paid" (hidden from staff)
  -- new: guest says it is paid by QRIS · unpaid: dine-in, pays at the cashier
  -- accepted: paid and confirmed by the cashier, kitchen starts · ready · done · rejected
  status text not null check (status in ('pending', 'new', 'unpaid', 'accepted', 'ready', 'done', 'rejected')),
  lines jsonb not null check (jsonb_typeof(lines) = 'array'),
  total int not null check (total > 0),
  notes text check (notes is null or length(notes) <= 300),
  created_at timestamptz not null default now(),
  placed_at timestamptz,
  accepted_at timestamptz,
  accepted_by_name text,
  ready_at timestamptz,
  ready_by_name text,
  done_at timestamptz,
  done_by_name text,
  rejected_at timestamptz,
  rejected_by_name text,
  reject_reason text check (reject_reason is null or length(reject_reason) <= 300),
  unique (day, seq),
  check (mode = 'dine' or pay_method = 'qris'),
  check ((mode = 'pickup') = (pickup_minutes is not null))
);
create index if not exists orders_placed_idx on public.orders (placed_at desc);
create index if not exists orders_status_idx on public.orders (status);

alter table public.orders enable row level security;
revoke all on public.orders from anon, authenticated, public;
grant select on public.orders to authenticated;
drop policy if exists orders_staff_read on public.orders;
create policy orders_staff_read on public.orders for select to authenticated
  using (public.is_staff() and status <> 'pending');

-- Gives an order its ticket number for today (Jakarta time). Internal only.
create or replace function public.order_number(p_id uuid) returns text
language plpgsql security definer set search_path = public as $$
declare d date := (now() at time zone 'Asia/Jakarta')::date; n int; c text;
begin
  perform pg_advisory_xact_lock(hashtext('nashty-orders-' || d::text));
  select coalesce(max(seq), 0) + 1 into n from public.orders where day = d;
  c := to_char(d, 'DDMMYY') || '-' || lpad(n::text, 3, '0');
  update public.orders set day = d, seq = n, code = c, placed_at = now() where id = p_id;
  return c;
end $$;

-- The guest's order. p_lines: [{"item_id": uuid, "size": text|null, "mods": ["group.option"], "qty": int}].
-- Returns the token, ticket number (null until a QRIS order is claimed paid), status, lines and total,
-- all worked out here from the menu, so nothing the guest's phone sends can change a price.
create or replace function public.place_order(p_name text, p_mode text, p_minutes int, p_pay text,
  p_lines jsonb, p_notes text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  ln jsonb; it public.menu_items; cat public.menu_categories; g jsonb; o jsonb; k text; other text;
  mods text[]; picked text[]; sz jsonb; base int; extra int; qty int; unit int;
  out_lines jsonb := '[]'::jsonb; total int := 0; per_item jsonb := '{}'::jsonb;
  ex_id text[]; ex_en text[]; names_id text[]; names_en text[];
  new_id uuid; new_token uuid; new_code text; st text;
begin
  -- Basic checks on what the guest typed.
  if p_name is null or length(trim(p_name)) not between 1 and 40 then raise exception 'Nama wajib diisi (maks. 40 huruf).'; end if;
  if p_mode not in ('dine', 'pickup') then raise exception 'Tipe pesanan tidak dikenal.'; end if;
  if p_pay not in ('qris', 'cashier') then raise exception 'Cara bayar tidak dikenal.'; end if;
  if p_pay = 'cashier' and p_mode <> 'dine' then raise exception 'Bayar di kasir hanya untuk makan di sini.'; end if;
  if p_mode = 'pickup' and (p_minutes is null or p_minutes not in (30, 60)) then raise exception 'Waktu ambil tidak dikenal.'; end if;
  if p_notes is not null and length(p_notes) > 300 then raise exception 'Catatan maks. 300 huruf.'; end if;
  if jsonb_typeof(p_lines) <> 'array' or jsonb_array_length(p_lines) not between 1 and 40 then
    raise exception 'Keranjang kosong atau terlalu banyak baris.';
  end if;
  -- A rough brake on floods: no more than 30 new orders a minute for the whole outlet.
  if (select count(*) from public.orders where created_at > now() - interval '1 minute') >= 30 then
    raise exception 'Sedang ramai. Coba lagi sebentar.';
  end if;

  for ln in select * from jsonb_array_elements(p_lines) loop
    qty := (ln->>'qty')::int;
    if qty is null or qty < 1 or qty > 10 then raise exception 'Jumlah tidak valid.'; end if;
    select * into it from public.menu_items where id = (ln->>'item_id')::uuid;
    if not found or it.deleted_at is not null or not it.is_visible or not it.available then
      raise exception 'Ada menu yang sudah habis atau tidak tersedia. Muat ulang menu, lalu coba lagi.';
    end if;
    select * into cat from public.menu_categories where id = it.category_id;
    if not found or cat.deleted_at is not null or not cat.is_visible
       or (cat.starts_at is not null and now() < cat.starts_at) or (cat.ends_at is not null and now() >= cat.ends_at) then
      raise exception 'Ada menu yang sudah habis atau tidak tersedia. Muat ulang menu, lalu coba lagi.';
    end if;
    per_item := jsonb_set(per_item, array[it.id::text], to_jsonb(coalesce((per_item->>it.id::text)::int, 0) + qty));
    if (per_item->>it.id::text)::int > 10 then raise exception 'Maks. 10 per menu.'; end if;

    -- Base price: the chosen size, or the promo price when live, or the normal price.
    if it.sizes is not null and jsonb_typeof(it.sizes) = 'array' and jsonb_array_length(it.sizes) > 0 then
      select s into sz from jsonb_array_elements(it.sizes) s where s->>'label' = ln->>'size' limit 1;
      if sz is null or coalesce((sz->>'price')::int, 0) <= 0 then raise exception 'Ukuran tidak dikenal.'; end if;
      base := (sz->>'price')::int;
    else
      if ln->>'size' is not null then raise exception 'Ukuran tidak dikenal.'; end if;
      if it.promo_active and it.promo_price is not null and it.promo_price < it.price
         and (it.promo_starts_at is null or now() >= it.promo_starts_at)
         and (it.promo_ends_at is null or now() < it.promo_ends_at) then
        base := it.promo_price;
      else
        base := it.price;
      end if;
    end if;

    -- Options: each must exist, no clashes, each group between its min and max.
    mods := coalesce(array(select jsonb_array_elements_text(coalesce(ln->'mods', '[]'::jsonb))), '{}');
    if array_length(mods, 1) is not null and (select count(distinct m) from unnest(mods) m) <> array_length(mods, 1) then
      raise exception 'Pilihan ganda.';
    end if;
    extra := 0;
    foreach k in array mods loop
      select og into g from jsonb_array_elements(coalesce(it.modifiers, '[]'::jsonb)) og where og->>'id' = split_part(k, '.', 1);
      if g is null then raise exception 'Pilihan tidak dikenal.'; end if;
      select oo into o from jsonb_array_elements(g->'options') oo where oo->>'id' = split_part(k, '.', 2);
      if o is null then raise exception 'Pilihan tidak dikenal.'; end if;
      extra := extra + coalesce((o->>'price')::int, 0);
      foreach other in array mods loop
        if other <> k and coalesce(o->'not_with', '[]'::jsonb) ? other then raise exception 'Pilihan tidak bisa digabung.'; end if;
      end loop;
    end loop;
    ex_id := '{}'; ex_en := '{}';
    for g in select og from jsonb_array_elements(coalesce(it.modifiers, '[]'::jsonb)) og loop
      picked := array(select m from unnest(mods) m where split_part(m, '.', 1) = g->>'id');
      if coalesce(array_length(picked, 1), 0) < (g->>'min')::int or coalesce(array_length(picked, 1), 0) > (g->>'max')::int then
        raise exception 'Pilihan untuk % belum lengkap.', g->>'name_id';
      end if;
      if array_length(picked, 1) is not null then
        names_id := array(select oo->>'name_id' from jsonb_array_elements(g->'options') oo where (g->>'id') || '.' || (oo->>'id') = any(picked));
        names_en := array(select coalesce(nullif(oo->>'name_en', ''), oo->>'name_id') from jsonb_array_elements(g->'options') oo where (g->>'id') || '.' || (oo->>'id') = any(picked));
        ex_id := ex_id || ((g->>'name_id') || ': ' || array_to_string(names_id, ', '));
        ex_en := ex_en || (coalesce(nullif(g->>'name_en', ''), g->>'name_id') || ': ' || array_to_string(names_en, ', '));
      end if;
    end loop;

    unit := base + extra;
    total := total + unit * qty;
    out_lines := out_lines || jsonb_build_object(
      'item_id', it.id, 'size', ln->>'size', 'mods', to_jsonb(mods), 'qty', qty, 'unit', unit, 'total', unit * qty,
      'name_id', it.name_id || coalesce(' (' || (ln->>'size') || ')', ''),
      'name_en', coalesce(nullif(it.name_en, ''), it.name_id) || coalesce(' (' || (ln->>'size') || ')', ''),
      'extras_id', to_jsonb(ex_id), 'extras_en', to_jsonb(ex_en));
  end loop;

  st := case when p_pay = 'cashier' then 'unpaid' else 'pending' end;
  insert into public.orders (name, mode, pickup_minutes, pay_method, status, lines, total, notes)
  values (trim(p_name), p_mode, case when p_mode = 'pickup' then p_minutes end, p_pay, st, out_lines, total,
          nullif(trim(coalesce(p_notes, '')), ''))
  returning id, token into new_id, new_token;
  if st = 'unpaid' then new_code := public.order_number(new_id); end if;

  return jsonb_build_object('token', new_token, 'code', new_code, 'status', st, 'lines', out_lines, 'total', total);
end $$;

-- The guest tapped "I've paid" on a QRIS order: it now shows to the cashier with a ticket number.
create or replace function public.claim_paid(p_token uuid) returns text
language plpgsql security definer set search_path = public as $$
declare r public.orders;
begin
  select * into r from public.orders where token = p_token for update;
  if not found or r.pay_method <> 'qris' then raise exception 'Pesanan tidak ditemukan.'; end if;
  if r.status <> 'pending' then return r.code; end if;
  if r.created_at < now() - interval '1 day' then raise exception 'Pesanan ini sudah kedaluwarsa.'; end if;
  update public.orders set status = 'new' where id = r.id;
  return public.order_number(r.id);
end $$;

-- The guest's receipt: only with the order's secret token.
create or replace function public.get_receipt(p_token uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('code', code, 'name', name, 'mode', mode, 'pickup_minutes', pickup_minutes,
    'pay_method', pay_method, 'lines', lines, 'total', total, 'notes', notes, 'placed_at', placed_at,
    'accepted_at', accepted_at,
    'state', case when status in ('accepted', 'ready', 'done') then 'paid'
                  when status = 'rejected' then 'rejected'
                  when status = 'unpaid' then 'unpaid' else 'waiting' end)
  from public.orders where token = p_token and status <> 'pending'
$$;

-- Staff moves an order on. Operator accounts only.
--   accept: new (QRIS checked) or unpaid (paid at the cashier) -> accepted
--   ready: accepted -> ready · done: ready -> done
--   reject: new, unpaid or accepted -> rejected, with a reason
create or replace function public.order_action(p_id uuid, p_action text, p_reason text default null) returns void
language plpgsql security definer set search_path = public as $$
declare r public.orders; who text;
begin
  if public.staff_role() is distinct from 'operator' then
    raise exception 'Hanya akun Operator yang dapat memproses pesanan.';
  end if;
  who := public.staff_name();
  select * into r from public.orders where id = p_id and status <> 'pending' for update;
  if not found then raise exception 'Pesanan tidak ditemukan.'; end if;
  if p_action = 'accept' and r.status in ('new', 'unpaid') then
    update public.orders set status = 'accepted', accepted_at = now(), accepted_by_name = who where id = p_id;
  elsif p_action = 'ready' and r.status = 'accepted' then
    update public.orders set status = 'ready', ready_at = now(), ready_by_name = who where id = p_id;
  elsif p_action = 'done' and r.status = 'ready' then
    update public.orders set status = 'done', done_at = now(), done_by_name = who where id = p_id;
  elsif p_action = 'reject' and r.status in ('new', 'unpaid', 'accepted') then
    if p_reason is null or length(trim(p_reason)) = 0 then raise exception 'Alasan penolakan wajib diisi.'; end if;
    update public.orders set status = 'rejected', rejected_at = now(), rejected_by_name = who,
      reject_reason = left(trim(p_reason), 300) where id = p_id;
  else
    raise exception 'Status pesanan sudah berubah. Muat ulang daftar pesanan.';
  end if;
end $$;

revoke execute on function public.order_number(uuid) from anon, authenticated, public;
revoke execute on function public.place_order(text, text, int, text, jsonb, text), public.claim_paid(uuid),
  public.get_receipt(uuid), public.order_action(uuid, text, text) from public;
grant execute on function public.place_order(text, text, int, text, jsonb, text), public.claim_paid(uuid),
  public.get_receipt(uuid) to anon, authenticated;
revoke execute on function public.order_action(uuid, text, text) from anon;
grant execute on function public.order_action(uuid, text, text) to authenticated;

-- New orders reach the staff screen at once (row level security still applies).
do $$ begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'orders') then
    alter publication supabase_realtime add table public.orders;
  end if;
end $$;
