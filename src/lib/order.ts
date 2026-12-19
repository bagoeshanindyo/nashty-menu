import { ORDER_WHATSAPP } from '../config'
import { pick, promoLive } from './menu'
import type { Item, Lang } from './types'

// One row in the cart. Items with sizes (Tender L / XL) get one row per size.
export interface CartLine {
  key: string
  itemId: string
  size: string | null
  qty: number
}

export interface PricedLine extends CartLine {
  name: string
  nameId: string
  unit: number
  total: number
}

export type Mode = 'dine' | 'pickup'
export type Pay = 'cashier' | 'online'
export const PICKUP_MINUTES = [30, 60] as const
export const MAX_QTY = 50

export const lineKey = (itemId: string, size: string | null) => (size ? `${itemId}|${size}` : itemId)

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
    const unit = unitPrice(item, l.size, now)
    if (unit == null) continue
    const base = pick(item, 'name', lang) || item.name_id
    out.push({
      ...l,
      name: l.size ? `${base} (${l.size})` : base,
      nameId: l.size ? `${item.name_id} (${l.size})` : item.name_id,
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
  pay: Pay
  paidVia: string | null
  lines: PricedLine[]
  total: number
  notes: string
}

// The message the guest sends to the outlet's WhatsApp. Always Indonesian: it is read by the staff.
export function waMessage(o: PlacedOrder): string {
  const rows = [
    '*PESANAN BARU · NASHTY GALAXY*',
    `No: ${o.code}`,
    `Nama: ${o.name}`,
    `Tipe: ${o.mode === 'pickup' ? `Bawa pulang, siap ± ${o.ready} (${o.minutes} menit)` : 'Makan di sini'}`,
    `Bayar: ${o.paidVia ? `Sudah bayar via ${o.paidVia} ${rupiah(o.total)}, mohon dicek (bukti bayar menyusul di chat ini)` : 'Di kasir (belum lunas)'}`,
    '',
    ...o.lines.map((l) => `${l.qty}x ${l.nameId} = ${rupiah(l.total)}`),
  ]
  if (o.notes) rows.push('', `Catatan: ${o.notes}`)
  rows.push('', `*Total: ${rupiah(o.total)}*`)
  return rows.join('\n')
}

export const waLink = (text: string) => `${ORDER_WHATSAPP}?text=${encodeURIComponent(text)}`
