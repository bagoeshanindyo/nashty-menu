import { LAST_ORDER_MIN, ORDER_HOURS, ORDER_HOURS_ON, ORDER_WHATSAPP } from '../config'
import { pick, promoLive } from './menu'
import type { Item, Lang, ModGroup } from './types'

// One row in the cart: a dish with its size and chosen options ("group.option"). The same dish with
// different options (Pedas vs Sedang) is a separate row.
export interface CartLine {
  key: string
  itemId: string
  size: string | null
  mods: string[]
  qty: number
}

export interface PricedLine extends CartLine {
  name: string
  nameId: string
  // "Level pedas: Pedas" rows, in the guest's language and in Indonesian for the kitchen.
  extras: string[]
  extrasId: string[]
  unit: number
  total: number
}

export type Mode = 'dine' | 'pickup'
export const PICKUP_MINUTES = [30, 60] as const
// The most of one dish a guest can order online, all options together. Bigger orders go through chat.
export const MAX_QTY = 10

const mins = (hhmm: string) => {
  const [h, m] = hhmm.split('.').map(Number)
  return h * 60 + m
}
const hhmm = (m: number) => `${String(Math.floor(m / 60)).padStart(2, '0')}.${String(m % 60).padStart(2, '0')}`

// Whether online orders are open now, Jakarta time (UTC+7, no daylight saving), and today's ordering window.
export function orderWindow(now = Date.now()): { open: boolean; from: string; to: string; close: number; at: number } {
  const d = new Date(now + 7 * 3600_000)
  const [o, c] = ORDER_HOURS[d.getUTCDay()]
  const at = d.getUTCHours() * 60 + d.getUTCMinutes()
  const from = mins(o)
  const last = mins(c) - LAST_ORDER_MIN
  return { open: !ORDER_HOURS_ON || (at >= from && at <= last), from: hhmm(from), to: hhmm(last), close: mins(c), at }
}

// Pick-up times that are ready before the outlet closes.
export function pickupSlots(now = Date.now()): number[] {
  const w = orderWindow(now)
  return PICKUP_MINUTES.filter((m) => !ORDER_HOURS_ON || w.at + m <= w.close)
}

export const lineKey = (itemId: string, size: string | null, mods: string[] = []) =>
  [size ? `${itemId}|${size}` : itemId, ...(mods.length ? [mods.join(',')] : [])].join('#')

// A dish opens the options screen first when it has sizes or option groups.
export const needsChoice = (item: Item) => !!item.sizes?.length || !!item.modifiers?.length

// Picks that clash with an earlier pick ("not_with") are not allowed.
export function blocked(groups: ModGroup[], picked: string[], key: string): boolean {
  const [gid, oid] = key.split('.')
  const opt = groups.find((g) => g.id === gid)?.options.find((o) => o.id === oid)
  if (opt?.not_with?.some((k) => picked.includes(k))) return true
  return picked.some((k) => {
    const [g, o] = k.split('.')
    return !!groups.find((x) => x.id === g)?.options.find((x) => x.id === o)?.not_with?.includes(key)
  })
}

// Every pick exists, each group has between min and max picks, and no two picks clash.
export function modsValid(groups: ModGroup[], mods: string[]): boolean {
  for (const k of mods) {
    const [g, o] = k.split('.')
    if (!groups.find((x) => x.id === g)?.options.some((x) => x.id === o)) return false
    if (blocked(groups, mods.filter((m) => m !== k), k)) return false
  }
  return groups.every((g) => {
    const n = mods.filter((k) => k.split('.')[0] === g.id).length
    return n >= g.min && n <= g.max
  })
}

export function modsPrice(groups: ModGroup[], mods: string[]): number {
  return mods.reduce((sum, k) => {
    const [g, o] = k.split('.')
    return sum + (groups.find((x) => x.id === g)?.options.find((x) => x.id === o)?.price ?? 0)
  }, 0)
}

// "Level pedas: Pedas", one row per group, in the order the groups are listed.
export function modsText(groups: ModGroup[], mods: string[], lang: Lang): string[] {
  return groups.flatMap((g) => {
    const picks = g.options.filter((o) => mods.includes(`${g.id}.${o.id}`))
    if (!picks.length) return []
    const names = picks.map((o) => (lang === 'en' ? o.name_en : o.name_id) || o.name_id)
    return [`${(lang === 'en' ? g.name_en : g.name_id) || g.name_id}: ${names.join(', ')}`]
  })
}

export function canOrder(item: Item): boolean {
  return item.available && (item.price > 0 || !!item.sizes?.length)
}

// The price for one of this item, or null if it can't be ordered at that size.
export function unitPrice(item: Item, size: string | null, now = Date.now()): number | null {
  if (item.sizes?.length) {
    const s = item.sizes.find((x) => x.label === size)
    return s && s.price > 0 ? s.price : null
  }
  if (size) return null
  if (promoLive(item, now) && item.promo_price != null) return item.promo_price
  return item.price > 0 ? item.price : null
}

// Lines whose dish is gone, sold out or has no price are left out, so the total always matches the menu.
export function priceLines(lines: CartLine[], items: Map<string, Item>, lang: Lang, now = Date.now()): PricedLine[] {
  const out: PricedLine[] = []
  for (const l of lines) {
    const item = items.get(l.itemId)
    if (!item || !canOrder(item)) continue
    const base = unitPrice(item, l.size, now)
    if (base == null) continue
    const groups = item.modifiers ?? []
    if (!modsValid(groups, l.mods)) continue
    const unit = base + modsPrice(groups, l.mods)
    const name = pick(item, 'name', lang) || item.name_id
    out.push({
      ...l,
      name: l.size ? `${name} (${l.size})` : name,
      nameId: l.size ? `${item.name_id} (${l.size})` : item.name_id,
      extras: modsText(groups, l.mods, lang),
      extrasId: modsText(groups, l.mods, 'id'),
      unit,
      total: unit * l.qty,
    })
  }
  return out
}

// 161000 -> "Rp161.000", for totals the cashier reads.
export const rupiah = (n: number) => 'Rp' + n.toLocaleString('id-ID')

// Short code the cashier and guest can both read out: no 0/O or 1/I.
export function orderCode(): string {
  const abc = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ'
  const bytes = new Uint8Array(4)
  crypto.getRandomValues(bytes)
  return 'N-' + Array.from(bytes, (b) => abc[b % abc.length]).join('')
}

// "14.30" in Jakarta time, minutes from now.
export function readyAt(minutes: number, now = Date.now()): string {
  return new Intl.DateTimeFormat('id-ID', { timeZone: 'Asia/Jakarta', hour: '2-digit', minute: '2-digit', hour12: false })
    .format(new Date(now + minutes * 60_000))
    .replace(':', '.')
}

export interface PlacedOrder {
  code: string
  name: string
  mode: Mode
  minutes: number
  ready: string
  lines: PricedLine[]
  total: number
  notes: string
  // How the guest paid, as staff read it in the message: 'QRIS' for now, more methods later.
  payVia: string
}

// The message the guest sends to the outlet's WhatsApp. Always Indonesian: it is read by the staff.
export function waMessage(o: PlacedOrder): string {
  const rows = [
    '*PESANAN BARU · NASHTY GALAXY*',
    `No: ${o.code}`,
    `Nama: ${o.name}`,
    `Tipe: ${o.mode === 'pickup' ? `Bawa pulang, siap ± ${o.ready} (${o.minutes} menit)` : 'Makan di sini'}`,
    `Bayar: PAID - ${o.payVia}`,
    '',
    ...o.lines.flatMap((l) => [`${l.qty}x ${l.nameId} = ${rupiah(l.total)}`, ...l.extrasId.map((e) => `   - ${e}`)]),
  ]
  if (o.notes) rows.push('', `Catatan: ${o.notes}`)
  rows.push('', `*Total: ${rupiah(o.total)}*`)
  return rows.join('\n')
}

export const waLink = (text: string) => `${ORDER_WHATSAPP}?text=${encodeURIComponent(text)}`
