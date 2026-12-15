-- Menu revision (December 2026): heat levels 1-3, corrected coffee prices, five new items.
-- Safe to run more than once. Only touches the rows named here; photos and other edits stay.

alter table public.menu_items drop constraint if exists menu_items_heat_min_check;
alter table public.menu_items drop constraint if exists menu_items_heat_max_check;
update public.menu_items set heat_min = least(heat_min, 3), heat_max = least(heat_max, 3) where heat_min > 3 or heat_max > 3;
alter table public.menu_items add constraint menu_items_heat_min_check check (heat_min between 1 and 3);
alter table public.menu_items add constraint menu_items_heat_max_check check (heat_max between 1 and 3);

update public.menu_items set price = 21000, price_verify = false where id = '06a646d1-0972-4b83-a472-342bc51229ef'; -- Aren Coffee
update public.menu_items set price = 23000, price_verify = false where id = 'fff8e78c-538d-43c7-a96d-ffe232115147'; -- Ice Cap
update public.menu_items set price = 20000, price_verify = false where id = '7e9192bc-fd8e-4eb1-a10e-2aa00a8f862b'; -- Coffee Milk

insert into public.menu_items (id, category_id, sort_order, name_id, name_en, desc_id, desc_en, price, sizes, price_wings, price_note, price_verify, options_id, options_en, addon_note_id, addon_note_en, time_note_id, time_note_en, featured, tags, heat_min, heat_max, image_url, include_in_new_menu, available, is_visible) values
  ('b4f622d6-5bf9-42ae-a033-4eed902406d2', '197a6735-84f4-4f23-a2b5-40e93f34eb4d', 25, 'Nashty Kids', 'Nashty Kids', 'Chicken Kiddo, Susu Full Cream, Toys.', 'Chicken Kiddo, full cream milk, toys.', 57000, null, null, null, false, null, null, null, null, null, null, false, array[]::text[], null, null, null, null, true, true),
  ('edbffbb7-236a-41a2-a1d7-bc5ff55bd2a8', 'c08add80-f74e-4800-afca-69bfd7423633', 35, 'Chicken Skin', 'Chicken Skin', null, null, 23000, null, null, null, false, null, null, null, null, null, null, false, array[]::text[], null, null, null, null, true, true),
  ('dd14de6e-ca19-47e3-aeae-046e7c506fbe', '9248ef9b-8a76-4c2d-ac76-6ac14f736d5f', 25, 'Vanilla Milkshake', 'Vanilla Milkshake', null, null, 32000, null, null, null, false, null, null, null, null, null, null, false, array[]::text[], null, null, null, null, true, true),
  ('1ebf9d12-bca7-42f3-af0c-58a8abf8ec7f', '13908f99-86b9-4946-af1d-d2ea04030478', 25, 'Fruit Tea Blackcurrant', 'Fruit Tea Blackcurrant', null, null, 17000, null, null, null, false, null, null, null, null, null, null, false, array[]::text[], null, null, null, null, true, true),
  ('fd097b7e-a94b-4a79-9178-9e3901fc7ab8', '13908f99-86b9-4946-af1d-d2ea04030478', 45, 'Bundaberg', 'Bundaberg', 'Semua varian', 'All variants', 37000, null, null, null, false, null, null, null, null, null, null, false, array[]::text[], null, null, null, null, true, true)
on conflict (id) do nothing;
