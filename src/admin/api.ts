import type { SupabaseClient } from '@supabase/supabase-js'
import { PHOTO_BUCKET } from '../config'
import { getClient } from '../lib/supabase'
import type { Category, Item, Merch, MerchSettings, Settings } from '../lib/types'

export type Role = 'owner' | 'operator'
export type Table = 'menu_items' | 'menu_categories' | 'merch_items' | 'app_settings' | 'merch_settings'

export interface Staff {
  user_id: string
  email: string
  display_name: string
  role: Role
}

export interface AdminData {
  categories: Category[]
  items: Item[]
  merch: Merch[]
  settings: Settings & { id: number }
  merchSettings: MerchSettings & { id: number }
}

export interface LogRow {
  id: number
  at: string
  actor_name: string | null
  table_name: Table
  row_id: string
  action: 'insert' | 'update' | 'delete'
  label: string | null
  old_data: Record<string, unknown> | null
  new_data: Record<string, unknown> | null
}

// Raised when someone else saved the same row after this screen loaded it.
export class ConflictError extends Error {
  constructor() {
    super('Menu ini baru saja diubah orang lain. Muat ulang dulu supaya perubahan mereka tidak tertimpa.')
  }
}

export const db = (): Promise<SupabaseClient> => getClient()

export async function loadAll(): Promise<AdminData> {
  const c = await db()
  const [cats, items, merch, settings, ms] = await Promise.all([
    c.from('menu_categories').select('*').order('sort_order'),
    c.from('menu_items').select('*').order('sort_order'),
    c.from('merch_items').select('*').order('sort_order'),
    c.from('app_settings').select('*').eq('id', 1).single(),
    c.from('merch_settings').select('*').eq('id', 1).single(),
  ])
  for (const r of [cats, items, merch, settings, ms]) if (r.error) throw r.error
  return {
    categories: cats.data as Category[],
    items: items.data as Item[],
    merch: merch.data as Merch[],
    settings: settings.data as AdminData['settings'],
    merchSettings: ms.data as AdminData['merchSettings'],
  }
}

export async function fetchVersion(): Promise<string | null> {
  const c = await db()
  const { data } = await c.from('menu_version').select('changed_at').eq('id', 1).maybeSingle()
  return (data?.changed_at as string | undefined) ?? null
}

// Saves only the given fields. When `since` is given, the save only goes through if nobody
// changed the row after that moment (otherwise ConflictError).
export async function patch<T extends object>(table: Table, id: string | number, fields: Partial<T>, since?: string): Promise<T> {
  const c = await db()
  let q = c.from(table).update(fields as Record<string, unknown>).eq('id', id)
  if (since) q = q.eq('updated_at', since)
  const { data, error } = await q.select()
  if (error) throw error
  if (!data || data.length === 0) {
    if (since) throw new ConflictError()
    throw new Error('Tidak tersimpan. Mungkin kamu tidak punya izin untuk ini.')
  }
  return data[0] as T
}

export async function insert<T extends object>(table: Table, row: Partial<T>): Promise<T> {
  const c = await db()
  const { data, error } = await c.from(table).insert(row as Record<string, unknown>).select().single()
  if (error) throw error
  return data as T
}

export async function loadLog(): Promise<LogRow[]> {
  const c = await db()
  const { data, error } = await c.from('change_log').select('*').order('id', { ascending: false }).limit(50)
  if (error) throw error
  return data as LogRow[]
}

export async function restoreChange(id: number): Promise<void> {
  const c = await db()
  const { error } = await c.rpc('restore_change', { p_log_id: id })
  if (error) throw error
}

export async function loadStaff(): Promise<Staff[]> {
  const c = await db()
  const { data, error } = await c.from('staff').select('user_id,email,display_name,role').order('role').order('display_name')
  if (error) throw error
  return data as Staff[]
}

export async function addStaff(email: string, name: string, role: Role): Promise<void> {
  const c = await db()
  const { error } = await c.rpc('add_staff', { p_email: email, p_name: name, p_role: role })
  if (error) throw error
}

export async function removeStaff(userId: string): Promise<void> {
  const c = await db()
  const { error } = await c.from('staff').delete().eq('user_id', userId)
  if (error) throw error
}

export async function uploadPhoto(folder: string, blob: Blob): Promise<string> {
  const c = await db()
  const ext = blob.type === 'image/webp' ? 'webp' : 'jpg'
  const path = `${folder}/${Date.now()}.${ext}`
  const { error } = await c.storage.from(PHOTO_BUCKET).upload(path, await blob.arrayBuffer(), { contentType: blob.type, cacheControl: '31536000' })
  if (error) throw error
  return c.storage.from(PHOTO_BUCKET).getPublicUrl(path).data.publicUrl
}

// Turns database and network errors into one short Indonesian sentence.
export function errText(e: unknown): string {
  if (e instanceof ConflictError) return e.message
  const err = e as { code?: string; message?: string; statusCode?: string } | null
  const msg = err?.message ?? ''
  if (typeof navigator !== 'undefined' && !navigator.onLine) return 'Offline. Perubahan belum tersimpan, coba lagi saat internet kembali.'
  if (/^(Hanya|Harga promo|Harus ada|Email belum|Perubahan ini)/.test(msg)) return msg
  if (err?.code === '42501') return 'Hanya owner yang boleh melakukan ini.'
  if (err?.code === '23514') return 'Isian tidak valid. Periksa harga (harus lebih dari 0, promo lebih murah dari normal) dan tanggal.'
  if (err?.code === '23502') return 'Ada isian wajib yang masih kosong.'
  if (err?.code === '23503') return 'Masih dipakai data lain, jadi belum bisa dihapus.'
  if (err?.code === 'PGRST301' || /JWT/i.test(msg)) return 'Sesi habis. Silakan masuk lagi.'
  if (/Failed to fetch|NetworkError|Load failed/i.test(msg)) return 'Tidak bisa terhubung. Periksa internet lalu coba lagi.'
  if (/exceeded the maximum allowed size/i.test(msg)) return 'Foto masih terlalu besar setelah dikecilkan. Coba foto lain.'
  if (/mime type/i.test(msg)) return 'Jenis file tidak didukung. Pakai foto JPG, PNG atau WebP.'
  return 'Gagal menyimpan, coba lagi.'
}
