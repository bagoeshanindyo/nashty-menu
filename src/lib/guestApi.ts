// Guest reads use plain fetch against the Supabase REST API (anon key, read only), so the guest page
// stays small. supabase-js is only loaded later for the realtime subscription.
import { hasBackend, SUPABASE_KEY, SUPABASE_URL } from './env'
import type { Category, Item, MenuData, Merch, MerchSettings, Settings } from './types'

export const GUEST_ITEM_COLS = 'id,category_id,sort_order,name_id,name_en,desc_id,desc_en,price,sizes,price_note,options_id,options_en,addon_note_id,addon_note_en,time_note_id,time_note_en,featured,promo_price,promo_label,promo_active,promo_starts_at,promo_ends_at,is_highlight,highlight_order,highlight_badge,heat_min,heat_max,tags,modifiers,image_url,available,is_visible,deleted_at,updated_at'
export const GUEST_MERCH_COLS = 'id,name_id,name_en,desc_id,desc_en,price,price_note,sizes,image_url,available,is_visible,sort_order,promo_price,promo_label,promo_active,promo_starts_at,promo_ends_at,deleted_at,updated_at'

// New-format keys (sb_publishable_...) go only in the apikey header; older anon keys (JWT) also as Bearer.
const KEY_HEADERS: Record<string, string> = SUPABASE_KEY.startsWith('sb_')
  ? { apikey: SUPABASE_KEY }
  : { apikey: SUPABASE_KEY, Authorization: `Bearer ${SUPABASE_KEY}` }

async function rest<T>(path: string, signal?: AbortSignal): Promise<T> {
  const res = await fetch(`${SUPABASE_URL}/rest/v1/${path}`, {
    headers: KEY_HEADERS,
    signal,
    cache: 'no-store',
  })
  if (!res.ok) throw new Error(`HTTP ${res.status}`)
  return (await res.json()) as T
}

export async function fetchVersion(signal?: AbortSignal): Promise<string | null> {
  if (!hasBackend) return null
  const rows = await rest<{ changed_at: string }[]>('menu_version?select=changed_at', signal)
  return rows[0]?.changed_at ?? null
}

export async function fetchMenu(signal?: AbortSignal): Promise<MenuData> {
  const [categories, items, merch, settings, merchSettings, version] = await Promise.all([
    rest<Category[]>('menu_categories?select=*&order=sort_order', signal),
    rest<Item[]>(`menu_items?select=${GUEST_ITEM_COLS}&order=sort_order`, signal),
    rest<Merch[]>(`merch_items?select=${GUEST_MERCH_COLS}&order=sort_order`, signal),
    rest<Settings[]>('app_settings?select=highlight_title_id,highlight_title_en', signal),
    rest<MerchSettings[]>('merch_settings?select=title_id,title_en,subtitle_id,subtitle_en', signal),
    fetchVersion(signal),
  ])
  return {
    categories, items, merch,
    settings: settings[0] ?? { highlight_title_id: 'Pilihan hari ini', highlight_title_en: "Today's picks" },
    merchSettings: merchSettings[0] ?? { title_id: 'Nashty Merch', title_en: 'Nashty Merch', subtitle_id: 'Bawa pulang gayanya', subtitle_en: 'Take the style home' },
    version,
  }
}

// Realtime: watch the single menu_version row. Returns an unsubscribe function.
export async function watchVersion(onChange: () => void): Promise<() => void> {
  if (!hasBackend) return () => {}
  const { getClient } = await import('./supabase')
  const client = await getClient()
  const channel = client
    .channel('menu-version')
    .on('postgres_changes', { event: '*', schema: 'public', table: 'menu_version' }, onChange)
    .subscribe()
  return () => {
    client.removeChannel(channel)
  }
}

// ---------------------------------------------------------------------------
// Online orders. The guest can only call these three database functions; prices are worked out there.
// ---------------------------------------------------------------------------
export interface ServerLine {
  item_id: string
  size: string | null
  mods: string[]
  qty: number
  unit: number
  total: number
  name_id: string
  name_en: string
  extras_id: string[]
  extras_en: string[]
}

export interface Placed {
  token: string
  code: string | null
  status: 'pending' | 'unpaid'
  lines: ServerLine[]
  total: number
}

export interface Receipt {
  code: string
  name: string
  mode: 'dine' | 'pickup'
  pickup_minutes: number | null
  pay_method: 'qris' | 'cashier'
  lines: ServerLine[]
  total: number
  notes: string | null
  placed_at: string
  accepted_at: string | null
  state: 'waiting' | 'unpaid' | 'paid' | 'rejected'
}

// Thrown with the database's own (Indonesian) message, or null when the phone could not reach it.
export class OrderError extends Error {
  constructor(public serverMsg: string | null) {
    super(serverMsg ?? 'network')
  }
}

async function rpc<T>(fn: string, body: Record<string, unknown>): Promise<T> {
  let res: Response
  try {
    res = await fetch(`${SUPABASE_URL}/rest/v1/rpc/${fn}`, {
      method: 'POST',
      headers: { ...KEY_HEADERS, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      cache: 'no-store',
    })
  } catch {
    throw new OrderError(null)
  }
  if (!res.ok) {
    const err = (await res.json().catch(() => null)) as { message?: string } | null
    throw new OrderError(err?.message ?? null)
  }
  return (await res.json()) as T
}

export const placeOrder = (o: {
  name: string; mode: 'dine' | 'pickup'; minutes: number | null; pay: 'qris' | 'cashier'
  lines: { item_id: string; size: string | null; mods: string[]; qty: number }[]; notes: string
}) => rpc<Placed>('place_order', {
  p_name: o.name, p_mode: o.mode, p_minutes: o.minutes, p_pay: o.pay, p_lines: o.lines, p_notes: o.notes || null,
})

export const claimPaid = (token: string) => rpc<string>('claim_paid', { p_token: token })

export const getReceipt = (token: string) => rpc<Receipt | null>('get_receipt', { p_token: token })
