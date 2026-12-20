-- Security tests. Each test runs one statement as a role and expects it to be allowed or blocked.
-- "Blocked" means an error OR zero rows affected (RLS hides rows silently). All changes are rolled back.
\set QUIET on
\pset tuples_only on
insert into public.staff(user_id, email, display_name, role) values
  ('00000000-0000-4000-a000-000000000001', 'owner@test.local', 'Owner Test', 'owner'),
  ('00000000-0000-4000-a000-000000000002', 'operator@test.local', 'Kasir Test', 'operator');

create table pg_temp.results(name text, ok boolean, detail text);

create function pg_temp.t(p_name text, p_role text, p_uid text, p_stmt text, p_expect_allowed boolean) returns void
language plpgsql as $$
declare n bigint := -1; err text;
begin
  begin
    perform set_config('request.jwt.claim.sub', coalesce(p_uid, ''), true);
    execute format('set local role %I', p_role);
    execute p_stmt;
    get diagnostics n = row_count;
    raise exception '__undo__';
  exception when others then
    if sqlerrm <> '__undo__' then err := sqlerrm; n := 0; end if;
  end;
  insert into pg_temp.results values (p_name, (n > 0) = p_expect_allowed,
    case when n > 0 then 'allowed' else 'blocked' end || coalesce(' (' || err || ')', ''));
end $$;

\set OWN '''00000000-0000-4000-a000-000000000001'''
\set OPR '''00000000-0000-4000-a000-000000000002'''
\set STR '''00000000-0000-4000-a000-000000000003'''

-- ids from the seed
select id as nasi from public.menu_items where name_id = 'Paket Nasi' \gset
select id as cat from public.menu_categories where name_en = 'Nashty Combos' \gset
select id as merch from public.merch_items limit 1 \gset

select pg_temp.t('guest reads visible dishes', 'anon', null, 'select id, name_id, price from public.menu_items', true);
select pg_temp.t('guest cannot read price_wings', 'anon', null, 'select price_wings from public.menu_items', false);
select pg_temp.t('guest cannot read include_in_new_menu', 'anon', null, 'select include_in_new_menu from public.menu_items', false);
select pg_temp.t('guest cannot insert a dish', 'anon', null, format('insert into public.menu_items(category_id, name_id, name_en, price) values (%L, ''X'', ''X'', 1000)', :'cat'), false);
select pg_temp.t('guest cannot change a price', 'anon', null, format('update public.menu_items set price = 1000 where id = %L', :'nasi'), false);
select pg_temp.t('guest cannot mark sold out', 'anon', null, format('update public.menu_items set available = false where id = %L', :'nasi'), false);
select pg_temp.t('guest reads order options', 'anon', null, 'select modifiers from public.menu_items', true);
select pg_temp.t('guest cannot change order options', 'anon', null, format('update public.menu_items set modifiers = ''[]'' where id = %L', :'nasi'), false);
select pg_temp.t('guest cannot delete a dish', 'anon', null, format('delete from public.menu_items where id = %L', :'nasi'), false);
select pg_temp.t('guest cannot add a category', 'anon', null, 'insert into public.menu_categories(name_id, name_en) values (''X'', ''X'')', false);
select pg_temp.t('guest cannot rename a category', 'anon', null, format('update public.menu_categories set name_id = ''X'' where id = %L', :'cat'), false);
select pg_temp.t('guest cannot read change log', 'anon', null, 'select * from public.change_log', false);
select pg_temp.t('guest cannot read staff', 'anon', null, 'select * from public.staff', false);
select pg_temp.t('guest cannot edit settings', 'anon', null, 'update public.app_settings set highlight_title_id = ''X''', false);
select pg_temp.t('guest cannot add merch', 'anon', null, 'insert into public.merch_items(name_id, name_en) values (''X'', ''X'')', false);
select pg_temp.t('guest cannot see hidden merch', 'anon', null, 'select id from public.merch_items', false);
select pg_temp.t('guest cannot add staff', 'anon', null, 'select public.add_staff(''stranger@test.local'', ''X'', ''owner'')', false);
select pg_temp.t('guest cannot bump menu version', 'anon', null, 'update public.menu_version set changed_at = now()', false);

select pg_temp.t('logged-in non-staff cannot mark sold out', 'authenticated', :STR, format('update public.menu_items set available = false where id = %L', :'nasi'), false);
select pg_temp.t('logged-in non-staff cannot add a dish', 'authenticated', :STR, format('insert into public.menu_items(category_id, name_id, name_en, price) values (%L, ''X'', ''X'', 1000)', :'cat'), false);

select pg_temp.t('operator marks sold out', 'authenticated', :OPR, format('update public.menu_items set available = false where id = %L', :'nasi'), true);
select pg_temp.t('operator replaces a photo', 'authenticated', :OPR, format('update public.menu_items set image_url = ''https://x/y.webp'', image_prev = image_url where id = %L', :'nasi'), true);
select pg_temp.t('operator highlights a dish', 'authenticated', :OPR, format('update public.menu_items set is_highlight = true, highlight_order = 1, highlight_badge = ''Baru'' where id = %L', :'nasi'), true);
select pg_temp.t('operator sets a promo within limit', 'authenticated', :OPR, format('update public.menu_items set promo_price = 25000, promo_active = true where id = %L', :'nasi'), true);
select pg_temp.t('operator promo below owner limit', 'authenticated', :OPR, format('update public.menu_items set promo_price = 10000 where id = %L', :'nasi'), false);
select pg_temp.t('operator promo higher than normal', 'authenticated', :OPR, format('update public.menu_items set promo_price = 40000 where id = %L', :'nasi'), false);
select pg_temp.t('operator cannot change normal price', 'authenticated', :OPR, format('update public.menu_items set price = 30000 where id = %L', :'nasi'), false);
select pg_temp.t('operator cannot rename a dish', 'authenticated', :OPR, format('update public.menu_items set name_id = ''X'' where id = %L', :'nasi'), false);
select pg_temp.t('operator cannot hide a dish', 'authenticated', :OPR, format('update public.menu_items set is_visible = false where id = %L', :'nasi'), false);
select pg_temp.t('operator cannot move to trash', 'authenticated', :OPR, format('update public.menu_items set deleted_at = now() where id = %L', :'nasi'), false);
select pg_temp.t('operator cannot change order options', 'authenticated', :OPR, format('update public.menu_items set modifiers = ''[]'' where id = %L', :'nasi'), false);
select pg_temp.t('operator cannot hard delete', 'authenticated', :OPR, format('delete from public.menu_items where id = %L', :'nasi'), false);
select pg_temp.t('operator cannot rename the merch section', 'authenticated', :OPR, 'update public.merch_settings set title_id = ''X'' where id = 1', false);
select pg_temp.t('operator edits the Highlight title', 'authenticated', :OPR, 'update public.app_settings set highlight_title_id = ''Promo minggu ini'' where id = 1', true);
select pg_temp.t('operator cannot add a dish', 'authenticated', :OPR, format('insert into public.menu_items(category_id, name_id, name_en, price) values (%L, ''X'', ''X'', 1000)', :'cat'), false);
select pg_temp.t('operator cannot rename a category', 'authenticated', :OPR, format('update public.menu_categories set name_id = ''X'' where id = %L', :'cat'), false);
select pg_temp.t('operator cannot add a category', 'authenticated', :OPR, 'insert into public.menu_categories(name_id, name_en) values (''X'', ''X'')', false);
select pg_temp.t('operator cannot read change log', 'authenticated', :OPR, 'select * from public.change_log', false);
select pg_temp.t('operator cannot see other accounts', 'authenticated', :OPR, format('select * from public.staff where user_id <> %L', :OPR), false);
select pg_temp.t('operator cannot add staff', 'authenticated', :OPR, 'select public.add_staff(''stranger@test.local'', ''X'', ''owner'')', false);
select pg_temp.t('operator cannot make himself owner', 'authenticated', :OPR, format('update public.staff set role = ''owner'' where user_id = %L', :OPR), false);
select pg_temp.t('operator edits highlight title', 'authenticated', :OPR, 'update public.app_settings set highlight_title_id = ''Promo minggu ini''', true);
select pg_temp.t('operator cannot change promo limit', 'authenticated', :OPR, 'update public.app_settings set operator_promo_min_pct = 1', false);
select pg_temp.t('operator shows merch', 'authenticated', :OPR, format('update public.merch_items set is_visible = true where id = %L', :'merch'), true);
select pg_temp.t('operator cannot rename merch', 'authenticated', :OPR, format('update public.merch_items set name_id = ''X'' where id = %L', :'merch'), false);
select pg_temp.t('operator cannot add merch', 'authenticated', :OPR, 'insert into public.merch_items(name_id, name_en) values (''X'', ''X'')', false);
select pg_temp.t('operator cannot restore from log', 'authenticated', :OPR, 'select public.restore_change(1)', false);

select pg_temp.t('owner changes a price', 'authenticated', :OWN, format('update public.menu_items set price = 39000 where id = %L', :'nasi'), true);
select pg_temp.t('owner sets order options', 'authenticated', :OWN, format('update public.menu_items set modifiers = ''[]'' where id = %L', :'nasi'), true);
select pg_temp.t('owner cannot set options to a non-list', 'authenticated', :OWN, format('update public.menu_items set modifiers = ''{}'' where id = %L', :'nasi'), false);
select pg_temp.t('owner cannot set price 0', 'authenticated', :OWN, format('update public.menu_items set price = 0 where id = %L', :'nasi'), false);
select pg_temp.t('owner cannot set negative price', 'authenticated', :OWN, format('update public.menu_items set price = -5 where id = %L', :'nasi'), false);
select pg_temp.t('owner cannot save empty name', 'authenticated', :OWN, format('update public.menu_items set name_id = ''  '' where id = %L', :'nasi'), false);
select pg_temp.t('owner cannot set promo above normal', 'authenticated', :OWN, format('update public.menu_items set promo_price = 38000 where id = %L', :'nasi'), false);
select pg_temp.t('owner cannot set 3 tags', 'authenticated', :OWN, format('update public.menu_items set tags = array[''Baru'',''Pedas'',''Favorit''] where id = %L', :'nasi'), false);
select pg_temp.t('owner cannot set heat 4', 'authenticated', :OWN, format('update public.menu_items set heat_max = 4 where id = %L', :'nasi'), false);
select pg_temp.t('owner adds a dish', 'authenticated', :OWN, format('insert into public.menu_items(category_id, name_id, name_en, price) values (%L, ''Tes'', ''Test'', 10000)', :'cat'), true);
select pg_temp.t('owner adds a category', 'authenticated', :OWN, 'insert into public.menu_categories(name_id, name_en) values (''Promo 2 Hari'', ''2-Day Promo'')', true);
select pg_temp.t('owner moves dish to trash', 'authenticated', :OWN, format('update public.menu_items set deleted_at = now() where id = %L', :'nasi'), true);
select pg_temp.t('owner reads change log', 'authenticated', :OWN, 'select * from public.change_log', true);
select pg_temp.t('owner adds staff by email', 'authenticated', :OWN, 'select public.add_staff(''stranger@test.local'', ''Kasir 2'', ''operator'')', true);
select pg_temp.t('last owner cannot demote himself', 'authenticated', :OWN, format('update public.staff set role = ''operator'' where user_id = %L', :OWN), false);

-- Delete then restore, end to end (committed inside this block, then checked).
do $$
declare v_id uuid; v_log bigint; v_deleted timestamptz; v_vis boolean;
begin
  select id into v_id from public.menu_items where name_en = 'Lava Fries';
  perform set_config('request.jwt.claim.sub', '00000000-0000-4000-a000-000000000001', true);
  set local role authenticated;
  update public.menu_items set deleted_at = now() where id = v_id;
  select is_visible into v_vis from public.menu_items where id = v_id;
  reset role;
  select max(id) into v_log from public.change_log where row_id = v_id::text;
  perform set_config('request.jwt.claim.sub', '00000000-0000-4000-a000-000000000001', true);
  set local role authenticated;
  perform public.restore_change(v_log);
  select deleted_at into v_deleted from public.menu_items where id = v_id;
  reset role;
  insert into pg_temp.results values ('delete then restore a dish', v_deleted is null,
    case when v_deleted is null then 'restored' else 'still deleted' end);
end $$;

do $$
declare n int; who text;
begin
  select count(*), string_agg(distinct actor_name, ',') into n, who from public.change_log where action = 'update' and row_id = (select id::text from public.menu_items where name_en = 'Lava Fries');
  insert into pg_temp.results values ('change log records who', n >= 2 and who = 'Owner Test', n || ' entries by ' || who);
end $$;

-- ---------------------------------------------------------------------------
-- Online orders
-- ---------------------------------------------------------------------------
\set NASI_ORDER '''[{"item_id":"9f7bd5c3-f79f-4bfd-a163-aeb893fac23c","size":null,"mods":["level.hot","sauce.dabomb","cut.thigh","rice.cajun","size.xl"],"qty":2,"unit":1}]'''
select pg_temp.t('guest cannot read orders', 'anon', null, 'select * from public.orders', false);
select pg_temp.t('guest cannot insert an order directly', 'anon', null, 'insert into public.orders(name, mode, pay_method, status, lines, total) values (''x'', ''dine'', ''qris'', ''new'', ''[]'', 1000)', false);
select pg_temp.t('guest places an order', 'anon', null, format('select public.place_order(''Tes'', ''pickup'', 30, ''qris'', %L::jsonb, null)', :NASI_ORDER), true);
select pg_temp.t('guest cannot pay at the cashier for take away', 'anon', null, format('select public.place_order(''Tes'', ''pickup'', 30, ''cashier'', %L::jsonb, null)', :NASI_ORDER), false);
select pg_temp.t('guest cannot order 11 of a dish', 'anon', null, format('select public.place_order(''Tes'', ''dine'', null, ''qris'', %L::jsonb, null)', replace(:NASI_ORDER, '"qty":2', '"qty":11')), false);
select pg_temp.t('guest cannot skip a required option', 'anon', null, format('select public.place_order(''Tes'', ''dine'', null, ''qris'', %L::jsonb, null)', replace(:NASI_ORDER, '"level.hot",', '')), false);
select pg_temp.t('guest cannot pick XL with wings', 'anon', null, format('select public.place_order(''Tes'', ''dine'', null, ''qris'', %L::jsonb, null)', replace(:NASI_ORDER, 'cut.thigh', 'cut.wings')), false);
do $$
declare blocked boolean := false;
begin
  update public.menu_items set available = false where id = '9f7bd5c3-f79f-4bfd-a163-aeb893fac23c';
  perform set_config('request.jwt.claim.sub', '', true);
  set local role anon;
  begin
    perform public.place_order('Tes', 'dine', null, 'qris', '[{"item_id":"9f7bd5c3-f79f-4bfd-a163-aeb893fac23c","size":null,"mods":["level.hot","sauce.dabomb","cut.thigh","rice.cajun","size.l"],"qty":1}]', null);
  exception when others then blocked := true;
  end;
  reset role;
  update public.menu_items set available = true where id = '9f7bd5c3-f79f-4bfd-a163-aeb893fac23c';
  insert into pg_temp.results values ('guest cannot order a sold-out dish', blocked, case when blocked then 'blocked' else 'allowed' end);
end $$;
select pg_temp.t('guest cannot call order_action', 'anon', null, 'select public.order_action(gen_random_uuid(), ''accept'')', false);

-- End to end: prices come from the menu, numbers count up per day, only Operator moves orders on.
do $$
declare r jsonb; r2 jsonb; expect int; code1 text; code2 text; oid uuid; st text; ok_owner boolean := false;
  ok_direct boolean := false; rc jsonb; n int;
begin
  select (price + 5000 + 20000) * 2 into expect from public.menu_items where id = '9f7bd5c3-f79f-4bfd-a163-aeb893fac23c';
  perform set_config('request.jwt.claim.sub', '', true);
  set local role anon;
  r := public.place_order('Rina', 'pickup', 30, 'qris',
    '[{"item_id":"9f7bd5c3-f79f-4bfd-a163-aeb893fac23c","size":null,"mods":["level.hot","sauce.dabomb","cut.thigh","rice.cajun","size.xl"],"qty":2,"unit":1,"total":1}]', 'saus dipisah');
  r2 := public.place_order('Bagus', 'dine', null, 'cashier',
    '[{"item_id":"9f7bd5c3-f79f-4bfd-a163-aeb893fac23c","size":null,"mods":["level.mild","sauce.bbq","cut.tender","rice.aromatic","size.l"],"qty":1}]', null);
  code1 := public.claim_paid((r->>'token')::uuid);
  code2 := r2->>'code';
  rc := public.get_receipt((r->>'token')::uuid);
  reset role;
  insert into pg_temp.results values ('order total comes from the menu, not the phone', (r->>'total')::int = expect, (r->>'total') || ' vs ' || expect);
  insert into pg_temp.results values ('QRIS order has no number until claimed paid', r->>'code' is null and code1 is not null, coalesce(r->>'code', 'null') || ' -> ' || coalesce(code1, 'null'));
  insert into pg_temp.results values ('ticket numbers are date-based and count up', code2 ~ '^\d{6}-001$' and code1 ~ '^\d{6}-002$', code2 || ', ' || code1);
  insert into pg_temp.results values ('guest sees own receipt waiting for the cashier', rc->>'state' = 'waiting' and rc->>'code' = code1, coalesce(rc->>'state', 'none'));
  insert into pg_temp.results values ('wrong token shows no receipt', public.get_receipt(gen_random_uuid()) is null, 'ok');

  select id into oid from public.orders where code = code1;
  perform set_config('request.jwt.claim.sub', '00000000-0000-4000-a000-000000000001', true);
  set local role authenticated;
  begin perform public.order_action(oid, 'accept'); exception when others then ok_owner := true; end;
  begin update public.orders set status = 'accepted' where id = oid; get diagnostics n = row_count; ok_direct := n = 0;
  exception when others then ok_direct := true; end;
  select count(*) into n from public.orders where status = 'pending';
  reset role;
  insert into pg_temp.results values ('owner cannot accept orders (operator only)', ok_owner, case when ok_owner then 'blocked' else 'allowed' end);
  insert into pg_temp.results values ('staff cannot change an order directly', ok_direct, case when ok_direct then 'blocked' else 'allowed' end);
  insert into pg_temp.results values ('staff do not see unclaimed QRIS orders', n = 0, n || ' visible');

  perform set_config('request.jwt.claim.sub', '00000000-0000-4000-a000-000000000002', true);
  set local role authenticated;
  perform public.order_action(oid, 'accept');
  perform public.order_action(oid, 'ready');
  perform public.order_action(oid, 'done');
  select status into st from public.orders where id = oid;
  reset role;
  insert into pg_temp.results values ('operator accepts, marks ready and done', st = 'done', st);
  insert into pg_temp.results values ('receipt shows paid once accepted', public.get_receipt((r->>'token')::uuid)->>'state' = 'paid', 'ok');

  perform set_config('request.jwt.claim.sub', '00000000-0000-4000-a000-000000000002', true);
  set local role authenticated;
  select id into oid from public.orders where code = code2;
  begin perform public.order_action(oid, 'reject', ''); st := 'no error'; exception when others then st := 'needs reason'; end;
  perform public.order_action(oid, 'reject', 'Tamu pergi');
  reset role;
  insert into pg_temp.results values ('reject needs a reason', st = 'needs reason', st);
  insert into pg_temp.results values ('operator rejects with a reason', (select status = 'rejected' and reject_reason = 'Tamu pergi' from public.orders where id = oid), 'ok');
end $$;

\pset tuples_only off
select case when ok then 'PASS' else 'FAIL' end as result, name, detail from pg_temp.results;
select count(*) filter (where ok) as passed, count(*) filter (where not ok) as failed from pg_temp.results;
