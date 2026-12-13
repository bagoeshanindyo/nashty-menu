// Checks that a guest (anon key only, not logged in) cannot change anything in your Supabase project.
// Usage: npm run check:rls   (reads VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY from .env or the environment)
// Safe to run: every request below is expected to be refused, so nothing changes.
import { existsSync, readFileSync } from 'node:fs'

const env = { ...process.env }
if (existsSync('.env')) {
  for (const line of readFileSync('.env', 'utf8').split('\n')) {
    const m = line.match(/^\s*([A-Z_]+)\s*=\s*(.*)\s*$/)
    if (m && !env[m[1]]) env[m[1]] = m[2].replace(/^['"]|['"]$/g, '')
  }
}
const URL = (env.VITE_SUPABASE_URL ?? '').replace(/\/$/, '')
const KEY = env.VITE_SUPABASE_ANON_KEY ?? ''
if (!URL || !KEY) {
  console.error('Isi VITE_SUPABASE_URL dan VITE_SUPABASE_ANON_KEY di .env dulu.')
  process.exit(1)
}

const auth = KEY.startsWith('sb_') ? { apikey: KEY } : { apikey: KEY, Authorization: `Bearer ${KEY}` }
const headers = { ...auth, 'content-type': 'application/json', Prefer: 'return=representation' }
const rest = (path, init = {}) => fetch(`${URL}/rest/v1/${path}`, { ...init, headers: { ...headers, ...init.headers } })

const anyItem = await rest('menu_items?select=id,category_id&limit=1').then((r) => r.json())
if (!Array.isArray(anyItem) || anyItem.length === 0) {
  console.error('Tidak bisa membaca menu. Sudah menjalankan 001_schema.sql dan 002_seed.sql?')
  process.exit(1)
}
const { id, category_id } = anyItem[0]

// A write is "blocked" when the server refuses it, or accepts the request but changes zero rows.
const blocked = async (res) => {
  if (!res.ok) return true
  const body = await res.text()
  return body === '' || body === '[]'
}

const checks = [
  ['ubah harga menu', () => rest(`menu_items?id=eq.${id}`, { method: 'PATCH', body: JSON.stringify({ price: 1 }) })],
  ['tandai Habis', () => rest(`menu_items?id=eq.${id}`, { method: 'PATCH', body: JSON.stringify({ available: false }) })],
  ['tambah menu', () => rest('menu_items', { method: 'POST', body: JSON.stringify({ name_id: 'x', name_en: 'x', price: 1000, category_id }) })],
  ['hapus menu', () => rest(`menu_items?id=eq.${id}`, { method: 'DELETE' })],
  ['ubah kategori', () => rest(`menu_categories?id=eq.${category_id}`, { method: 'PATCH', body: JSON.stringify({ name_id: 'x' }) })],
  ['ubah judul Highlight', () => rest('app_settings?id=eq.1', { method: 'PATCH', body: JSON.stringify({ highlight_title_id: 'x' }) })],
  ['ubah judul merch', () => rest('merch_settings?id=eq.1', { method: 'PATCH', body: JSON.stringify({ title_id: 'x' }) })],
  ['tambah merch', () => rest('merch_items', { method: 'POST', body: JSON.stringify({ name_id: 'x', name_en: 'x' }) })],
  ['ubah menu_version', () => rest('menu_version?id=eq.1', { method: 'PATCH', body: JSON.stringify({ changed_at: new Date().toISOString() }) })],
  ['daftar jadi staf', () => rest('staff', { method: 'POST', body: JSON.stringify({ user_id: '00000000-0000-0000-0000-000000000000', email: 'x@x', display_name: 'x', role: 'owner' }) })],
  ['panggil restore_change', () => rest('rpc/restore_change', { method: 'POST', body: JSON.stringify({ p_log_id: 1 }) })],
  ['panggil add_staff', () => rest('rpc/add_staff', { method: 'POST', body: JSON.stringify({ p_email: 'x@x', p_name: 'x', p_role: 'owner' }) })],
  ['panggil purge_trash', () => rest('rpc/purge_trash', { method: 'POST', body: '{}' })],
  ['upload foto', () => fetch(`${URL}/storage/v1/object/menu-photos/check-rls.webp`, { method: 'POST', headers: { ...auth, 'content-type': 'image/webp' }, body: new Uint8Array([1, 2, 3]) })],
]
const reads = [
  ['baca harga sayap (rahasia)', () => rest('menu_items?select=price_wings&limit=1')],
  ['baca riwayat perubahan', () => rest('change_log?select=id&limit=1')],
  ['baca daftar staf', () => rest('staff?select=email&limit=1')],
  ['baca menu tersembunyi', () => rest('menu_items?select=id&is_visible=eq.false&limit=1')],
]

let fail = 0
for (const [name, run] of checks) {
  const ok = await blocked(await run())
  if (!ok) fail++
  console.log(`${ok ? 'AMAN ' : 'BOCOR'}  tamu ${name}`)
}
for (const [name, run] of reads) {
  const res = await run()
  const ok = !res.ok || (await res.text()) === '[]'
  if (!ok) fail++
  console.log(`${ok ? 'AMAN ' : 'BOCOR'}  tamu ${name}`)
}
console.log(fail === 0 ? '\nSemua aman: tamu tidak bisa mengubah atau membaca data rahasia.' : `\n${fail} masalah. Jalankan ulang 001_schema.sql dan 003_storage.sql.`)
process.exit(fail === 0 ? 0 : 1)
