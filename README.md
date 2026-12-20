# Nashty Menu

Menu digital Nashty Hot Chicken (Galaxy, Bekasi Selatan): menu untuk tamu lewat QR code, plus dashboard untuk staf.
Digital menu for Nashty Hot Chicken (Galaxy, Bekasi Selatan): a guest menu opened from a QR code, plus a staff dashboard.

- `/` menu tamu / guest menu
- `/admin` dashboard staf / staff dashboard
- `/qr` halaman QR untuk dicetak / printable QR page

[Bahasa Indonesia](#bahasa-indonesia) | [English](#english)

---

## Bahasa Indonesia

### Isi proyek

| Bagian | Isi |
| --- | --- |
| `src/guest` | Menu tamu. Ringan (sekitar 77 KB JavaScript terkompresi), tetap tampil saat offline. |
| `src/admin` | Dashboard staf: saklar Habis, edit menu, foto, Highlight, promo, kategori, merch, tempat sampah, riwayat, akun. |
| `src/qr` | Halaman QR "Scan untuk lihat menu". |
| `src/config.ts` | Pengaturan yang mungkin kamu ubah: mode menu habis, jam buka, alamat, link, alamat QR. |
| `supabase/migrations` | SQL database: `001_schema.sql` (tabel dan keamanan), `002_seed.sql` (61 menu), `003_storage.sql` (tempat foto), `004_lock_functions.sql` (mengunci fungsi internal), `005_menu_revision.sql` (revisi menu Desember 2026), `006_price_list_sync.sql` (sinkron dengan sheet Price List), `007_vanilla_milkshake_price.sql`, `008_modifiers.sql` (pilihan pesanan: level, saus, bagian ayam, tambahan) dan `009_orders.sql` (pesanan, nomor pesanan, struk). |
| `tests/local` | Tes keamanan database dan tes "staf ceroboh" di browser. |
| `design` | Wireframe dan mockup yang sudah disetujui. |

Teknologi: React, TypeScript, Vite, Supabase (database, login, foto), Cloudflare Pages, Tabler Icons.

### 1. Buat project Supabase

1. Buka [supabase.com](https://supabase.com), buat project baru. Pilih region **Southeast Asia (Singapore)**. Simpan password database di tempat aman (tidak dipakai di website).
2. Buka **SQL Editor**, tempel dan jalankan file ini **berurutan**, satu per satu:
   1. `supabase/migrations/001_schema.sql`
   2. `supabase/migrations/002_seed.sql`
   3. `supabase/migrations/003_storage.sql`
   4. `supabase/migrations/004_lock_functions.sql`
   5. `supabase/migrations/005_menu_revision.sql`
   6. `supabase/migrations/006_price_list_sync.sql`
   7. `supabase/migrations/007_vanilla_milkshake_price.sql`
   8. `supabase/migrations/008_modifiers.sql`
   9. `supabase/migrations/009_orders.sql`
3. Buka **Authentication, Sign In / Providers**. Matikan **Allow new users to sign up** (hanya Owner yang menambah staf).
4. Buka **Authentication, URL Configuration**. Isi **Site URL** dengan `https://nashty-menu.pages.dev` dan tambahkan `https://nashty-menu.pages.dev/admin` ke **Redirect URLs** (untuk link "Lupa password").
5. Hapus isi tempat sampah otomatis setelah 30 hari: buka **Database, Extensions**, aktifkan `pg_cron`, lalu jalankan di SQL Editor:

   ```sql
   select cron.schedule('nashty-purge-trash', '17 3 * * *', 'select public.purge_trash()');
   ```

### 2. Buat akun Owner pertama

1. **Authentication, Users, Add user, Create new user**. Isi email dan password, centang **Auto Confirm User**.
2. Di SQL Editor, jalankan (ganti emailnya):

   ```sql
   insert into public.staff (user_id, email, display_name, role)
   select id, email, 'Owner 1', 'owner' from auth.users where email = 'email-owner@contoh.com';
   ```

3. Staf berikutnya: buat user-nya di **Authentication, Users** seperti langkah 1, lalu Owner mendaftarkannya dari dashboard: **Lainnya, Akun staf, Tambah staf** (pilih Operator atau Owner).

Satu akun per orang. Jangan pakai akun bersama, supaya riwayat perubahan menunjukkan siapa yang mengubah.

### 3. Kunci untuk website (environment variables)

Ambil dari **Project Settings, API Keys**:

| Nama | Isi |
| --- | --- |
| `VITE_SUPABASE_URL` | Project URL, misal `https://abcd1234.supabase.co` |
| `VITE_SUPABASE_ANON_KEY` | Kunci **anon public** (atau **publishable**, `sb_publishable_...`) |

Hanya kunci anon / publishable. **Jangan pernah** memakai kunci `service_role` atau `sb_secret_...` di website atau di repo. Keamanan dijaga oleh aturan database (Row Level Security), bukan oleh kunci.

### 4. Jalankan di komputer (opsional)

Butuh Node.js 22.

```bash
npm install
```

```bash
cp .env.example .env
```

Isi dua nilai di `.env`, lalu:

```bash
npm run dev
```

Buka `http://localhost:5173`. Tanpa `.env`, menu tamu tetap tampil memakai data menu cetak, dan dashboard memberi tahu bahwa Supabase belum tersambung.

Cek keamanan project Supabase kamu (tamu tidak boleh mengubah apa pun):

```bash
npm run check:rls
```

### 5. Deploy ke Cloudflare Pages

1. Di Cloudflare: **Workers & Pages, Create, Pages, Connect to Git**, pilih repo `nashty-menu`, branch `main`.
2. Nama project: `nashty-menu` (alamatnya jadi `nashty-menu.pages.dev`, sama dengan alamat di QR).
3. Build command: `npm run build`. Build output directory: `dist`.
4. **Environment variables** (Production dan Preview): `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, dan `NODE_VERSION` = `22`.
5. Simpan dan deploy. Setiap push ke `main` akan deploy otomatis.
6. Buka `https://nashty-menu.pages.dev/qr`, tekan **Cetak**.

Kalau nanti pakai domain sendiri, ubah `SITE_URL` di `src/config.ts` lalu cetak ulang QR.

### Pengaturan di `src/config.ts`

- `SOLD_OUT_MODE`: `'grey'` (menu habis tetap tampil abu-abu dengan tulisan Habis) atau `'hide'` (menu habis disembunyikan).
- `HOURS`, `ADDRESS`, `LINKS`: jam buka, alamat, Instagram, WhatsApp, cek poin.
- `SITE_URL`: alamat di QR code.
- `ORDER_WHATSAPP`: nomor WhatsApp yang menerima pesanan dari keranjang tamu.
- Semua pesanan online dibayar dulu pakai QRIS outlet (nominal sudah terisi). Dapur baru masak setelah kasir melihat uangnya masuk di aplikasi BCA, bukan dari screenshot.
- `ORDER_HOURS` dan `LAST_ORDER_MIN`: jam buka per hari dan berapa menit sebelum tutup pesanan online berhenti (sekarang 30). Samakan dengan `HOURS`. `ORDER_HOURS_ON`: `true` untuk menyalakan batas jam ini, `false` untuk menundanya (tamu bisa pesan kapan saja).
- `MAX_QTY` (di `src/lib/order.ts`): paling banyak per menu dalam satu pesanan online (sekarang 10).
- `QRIS_PAYLOAD`: isi teks QRIS outlet. Ganti kalau outlet dapat QRIS baru.

### Ganti logo dan gambar

- Logo: `public/icons/logo-96.webp`, `logo-256.webp`, `icon-192.png`, `icon-512.png`, `maskable-512.png`, `apple-touch-icon.png`.
- Gambar saat link dibagikan: `public/og-image.png` (1200 x 630).
- Foto menu: tambahkan dari dashboard (**Edit menu, Foto**). Foto dipotong dan dikecilkan otomatis.

### Peran staf

| Bisa | Owner | Operator |
| --- | --- | --- |
| Saklar Tersedia / Habis, ganti foto | Ya | Ya |
| Pilih Highlight, nyalakan / matikan promo | Ya | Ya |
| Harga promo | Ya | Ya, minimal 50% dari harga normal |
| Ubah harga normal, nama, deskripsi | Ya | Tidak |
| Tambah, sembunyikan, hapus menu | Ya | Tidak |
| Kategori, akun staf, riwayat perubahan | Ya | Tidak |
| Lihat pesanan dan laporan | Ya | Ya |
| Proses pesanan (terima, sudah bayar, siap, selesai, tolak) | Tidak | Ya |

Aturan ini dijaga di database, bukan hanya dengan menyembunyikan tombol. Batas promo operator bisa diubah Owner di tabel `app_settings` (`operator_promo_min_pct`).

### Fitur keamanan untuk staf

- Menu baru dan salinan selalu mulai **tersembunyi** sampai ditekan **Tayangkan**. Promo bisa disimpan sebagai **draft**.
- Setiap perubahan bisa dibatalkan 10 detik lewat **Batalkan**. Owner bisa **Kembalikan** dari 50 perubahan terakhir.
- Hapus = pindah ke **tempat sampah**, bisa dipulihkan 30 hari.
- Isian yang belum disimpan tersimpan di HP (aman kalau tab tertutup atau internet putus).
- Kalau dua orang mengedit menu yang sama, yang menyimpan kedua diberi tahu dan tidak menimpa.

### Pesanan

1. Tamu memilih menu, lalu **Kirim pesanan**. Harga dihitung ulang di database dari menu, bukan dari HP tamu.
2. **QRIS** (wajib untuk bawa pulang): pesanan baru muncul di dashboard setelah tamu menekan **Saya sudah bayar**. Cek dulu pembayaran di aplikasi BCA sebelum menekan **Terima**.
3. **Bayar di kasir** (khusus makan di sini): pesanan langsung muncul sebagai **Belum bayar**. Terima pembayaran, lalu tekan **Sudah bayar**.
4. Nomor pesanan memakai tanggal, misalnya `201226-001`, dan mulai lagi dari 001 setiap hari (waktu Jakarta).
5. Tamu tetap mengirim pesanan lewat WhatsApp (tanpa link). Tamu juga mendapat halaman struk `/struk/?t=...`.
6. Di dashboard, tab **Pesanan**: Berjalan, Selesai, Laporan. Ada bunyi saat pesanan baru masuk (tap layar sekali dulu) dan saklar **Layar tetap aktif**.
7. Status **Siap** hanya untuk staf (tidak terlihat oleh tamu) dan dipakai untuk menghitung lama penyajian di laporan.
8. Laporan bisa dipilih periodenya dan diunduh sebagai CSV.

### Tes lokal

Tes keamanan database (Postgres 16 lokal, 85 tes):

```bash
bash tests/local/run.sh
```

Tes "staf ceroboh" di browser memakai pengganti Supabase lokal (Postgres + [PostgREST](https://postgrest.org) 12). Lihat komentar di `tests/local/stack/start.sh` dan `tests/local/careless.cjs`.

---

## English

### What is in the project

| Part | Contents |
| --- | --- |
| `src/guest` | Guest menu. Light (about 77 KB of compressed JavaScript), still shows when offline. |
| `src/admin` | Staff dashboard: sold-out switch, dish editing, photos, Highlight, promos, categories, merch, trash, change history, accounts. |
| `src/qr` | "Scan to see the menu" QR page. |
| `src/config.ts` | Settings you may change: sold-out mode, opening hours, address, links, QR address. |
| `supabase/migrations` | Database SQL: `001_schema.sql` (tables and security), `002_seed.sql` (61 dishes), `003_storage.sql` (photo storage), `004_lock_functions.sql` (locks internal functions), `005_menu_revision.sql` (December 2026 menu revision), `006_price_list_sync.sql` (synced with the Price List sheet), `007_vanilla_milkshake_price.sql`, `008_modifiers.sql` (order options: heat level, sauce, chicken cut, add-ons) and `009_orders.sql` (orders, order numbers, receipts). |
| `tests/local` | Database security tests and in-browser "careless staff" tests. |
| `design` | The approved wireframe and mockup. |

Stack: React, TypeScript, Vite, Supabase (database, login, photos), Cloudflare Pages, Tabler Icons.

### 1. Create the Supabase project

1. Go to [supabase.com](https://supabase.com) and create a project. Choose the **Southeast Asia (Singapore)** region. Keep the database password somewhere safe (the website does not use it).
2. Open the **SQL Editor** and run these files **in order**, one at a time:
   1. `supabase/migrations/001_schema.sql`
   2. `supabase/migrations/002_seed.sql`
   3. `supabase/migrations/003_storage.sql`
   4. `supabase/migrations/004_lock_functions.sql`
   5. `supabase/migrations/005_menu_revision.sql`
   6. `supabase/migrations/006_price_list_sync.sql`
   7. `supabase/migrations/007_vanilla_milkshake_price.sql`
   8. `supabase/migrations/008_modifiers.sql`
   9. `supabase/migrations/009_orders.sql`
3. Open **Authentication, Sign In / Providers** and turn off **Allow new users to sign up** (only the Owner adds staff).
4. Open **Authentication, URL Configuration**. Set **Site URL** to `https://nashty-menu.pages.dev` and add `https://nashty-menu.pages.dev/admin` to **Redirect URLs** (for "forgot password" links).
5. Empty the trash automatically after 30 days: in **Database, Extensions** enable `pg_cron`, then run in the SQL Editor:

   ```sql
   select cron.schedule('nashty-purge-trash', '17 3 * * *', 'select public.purge_trash()');
   ```

### 2. Create the first Owner account

1. **Authentication, Users, Add user, Create new user**. Enter email and password, tick **Auto Confirm User**.
2. In the SQL Editor, run (with the real email):

   ```sql
   insert into public.staff (user_id, email, display_name, role)
   select id, email, 'Owner 1', 'owner' from auth.users where email = 'owner-email@example.com';
   ```

3. More staff: create the user in **Authentication, Users** as in step 1, then the Owner registers them in the dashboard: **Lainnya, Akun staf, Tambah staf** (Operator or Owner).

One account per person, never shared, so the change history shows who changed what.

### 3. Website keys (environment variables)

From **Project Settings, API Keys**:

| Name | Value |
| --- | --- |
| `VITE_SUPABASE_URL` | Project URL, for example `https://abcd1234.supabase.co` |
| `VITE_SUPABASE_ANON_KEY` | The **anon public** key (or the **publishable** key, `sb_publishable_...`) |

Anon / publishable key only. **Never** put the `service_role` or `sb_secret_...` key in the website or the repo. Security comes from the database rules (Row Level Security), not from the key.

### 4. Run it locally (optional)

Needs Node.js 22.

```bash
npm install
```

```bash
cp .env.example .env
```

Fill in the two values in `.env`, then:

```bash
npm run dev
```

Open `http://localhost:5173`. Without `.env` the guest menu still shows the printed-menu data, and the dashboard says Supabase is not connected.

Check your Supabase project's security (guests must not be able to change anything):

```bash
npm run check:rls
```

### 5. Deploy to Cloudflare Pages

1. In Cloudflare: **Workers & Pages, Create, Pages, Connect to Git**, pick the `nashty-menu` repo, branch `main`.
2. Project name: `nashty-menu` (the address becomes `nashty-menu.pages.dev`, which is the address in the QR code).
3. Build command: `npm run build`. Build output directory: `dist`.
4. **Environment variables** (Production and Preview): `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, and `NODE_VERSION` = `22`.
5. Save and deploy. Every push to `main` deploys automatically.
6. Open `https://nashty-menu.pages.dev/qr` and press **Cetak** (print).

If you move to your own domain later, change `SITE_URL` in `src/config.ts` and print the QR again.

### Settings in `src/config.ts`

- `SOLD_OUT_MODE`: `'grey'` (sold-out dishes stay visible, greyed, marked Habis) or `'hide'` (sold-out dishes are hidden).
- `HOURS`, `ADDRESS`, `LINKS`: opening hours, address, Instagram, WhatsApp, points check.
- `SITE_URL`: the address in the QR code.
- `ORDER_WHATSAPP`: the WhatsApp number that receives guest cart orders.
- Every online order is paid first with the outlet's QRIS (amount filled in). The kitchen starts only once the cashier sees the money arrive in the BCA app, not from a screenshot.
- `ORDER_HOURS` and `LAST_ORDER_MIN`: opening hours per day, and how many minutes before closing online orders stop (now 30). Keep in step with `HOURS`. `ORDER_HOURS_ON`: `true` turns this limit on, `false` puts it on hold (guests can order at any time).
- `MAX_QTY` (in `src/lib/order.ts`): the most of one dish in one online order (now 10).
- `QRIS_PAYLOAD`: the text inside the outlet's QRIS. Replace it if the outlet gets a new QRIS.

### Replacing the logo and images

- Logo: `public/icons/logo-96.webp`, `logo-256.webp`, `icon-192.png`, `icon-512.png`, `maskable-512.png`, `apple-touch-icon.png`.
- Link preview image: `public/og-image.png` (1200 x 630).
- Dish photos: add them in the dashboard (**Edit menu, Foto**). Photos are cropped and compressed automatically.

### Staff roles

| Can | Owner | Operator |
| --- | --- | --- |
| Available / sold-out switch, change photo | Yes | Yes |
| Choose Highlight, turn promos on / off | Yes | Yes |
| Promo price | Yes | Yes, at least 50% of the normal price |
| Change normal price, name, description | Yes | No |
| Add, hide, delete dishes | Yes | No |
| Categories, staff accounts, change history | Yes | No |
| View orders and reports | Yes | Yes |
| Process orders (accept, paid, ready, done, reject) | No | Yes |

These rules are enforced in the database, not only by hiding buttons. The Owner can change the operator promo limit in the `app_settings` table (`operator_promo_min_pct`).

### Safety features for staff

- New dishes and copies always start **hidden** until **Tayangkan** is pressed. Promos can be saved as **drafts**.
- Every change can be undone for 10 seconds with **Batalkan**. The Owner can **Kembalikan** any of the last 50 changes.
- Delete = move to the **trash**, restorable for 30 days.
- Unsaved edits are kept on the phone (safe if the tab closes or the internet drops).
- If two people edit the same dish, the second save is stopped with a message instead of overwriting.

### Orders

1. The guest picks dishes and taps **Kirim pesanan**. Prices are recalculated in the database from the menu, not taken from the phone.
2. **QRIS** (required for take away): the order appears on the dashboard only after the guest taps **I've paid**. Check the payment in the BCA app before tapping **Terima**.
3. **Pay at the cashier** (dine-in only): the order appears at once as **Belum bayar**. Take the payment, then tap **Sudah bayar**.
4. Order numbers use the date, for example `201226-001`, and restart at 001 every day (Jakarta time).
5. The guest still sends the order by WhatsApp (no link in the message) and gets a receipt page at `/struk/?t=...`.
6. In the dashboard, the **Pesanan** tab has Berjalan, Selesai and Laporan. A chime plays for new orders (tap the screen once first), and there is a **Layar tetap aktif** switch.
7. The **Siap** status is for staff only (guests do not see it) and is used to time orders in the report.
8. The report has selectable periods and downloads as CSV.

### Local tests

Database security tests (local Postgres 16, 85 tests):

```bash
bash tests/local/run.sh
```

The in-browser "careless staff" tests use a local Supabase stand-in (Postgres + [PostgREST](https://postgrest.org) 12). See the comments in `tests/local/stack/start.sh` and `tests/local/careless.cjs`.

Icons: Tabler Icons (MIT).
