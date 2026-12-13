-- Photo storage. Public read (guests see photos), only staff can upload.
-- Files are never overwritten: every upload gets a new name, so the old photo stays restorable.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('menu-photos', 'menu-photos', true, 400000, array['image/webp', 'image/jpeg'])
on conflict (id) do update set public = true, file_size_limit = 400000, allowed_mime_types = array['image/webp', 'image/jpeg'];

drop policy if exists "menu photos staff upload" on storage.objects;
create policy "menu photos staff upload" on storage.objects for insert to authenticated
  with check (bucket_id = 'menu-photos' and public.is_staff());

drop policy if exists "menu photos owner delete" on storage.objects;
create policy "menu photos owner delete" on storage.objects for delete to authenticated
  using (bucket_id = 'menu-photos' and public.is_owner());
