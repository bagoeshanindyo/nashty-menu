import { MAX_HIGHLIGHTS, SOLD_OUT_MODE } from '../config'
import type { Category, Item, Lang, Merch } from './types'

type Promo = Pick<Item, 'promo_active' | 'promo_price' | 'promo_starts_at' | 'promo_ends_at'> & { price: number | null }

export function promoLive(p: Promo, now = Date.now()): boolean {
  if (!p.promo_active || p.promo_price == null || p.price == null || p.promo_price >= p.price) return false
  if (p.promo_starts_at && now < new Date(p.promo_starts_at).getTime()) return false
  if (p.promo_ends_at && now >= new Date(p.promo_ends_at).getTime()) return false
  return true
}

export function categoryLive(c: Category, now = Date.now()): boolean {
  if (!c.is_visible || c.deleted_at) return false
  if (c.starts_at && now < new Date(c.starts_at).getTime()) return false
  if (c.ends_at && now >= new Date(c.ends_at).getTime()) return false
  return true
}

export function itemShown(i: Item): boolean {
  if (!i.is_visible || i.deleted_at) return false
  if (SOLD_OUT_MODE === 'hide' && !i.available) return false
  return true
}

export function merchShown(m: Merch): boolean {
  if (!m.is_visible || m.deleted_at) return false
  if (SOLD_OUT_MODE === 'hide' && !m.available) return false
  return true
}

export const pick = <T extends object>(o: T, base: string, lang: Lang): string | null =>
  ((o as Record<string, unknown>)[`${base}_${lang}`] as string | null) ?? ((o as Record<string, unknown>)[`${base}_id`] as string | null) ?? null

export interface Group {
  key: string
  label: string
  subtitle: string | null
  cats: Category[]
  headed: boolean
}

// Categories that share a chip_group become one chip. A group with chip_label gets its own heading,
// and its categories become sub-sections (used for the five drink sections).
export function buildGroups(cats: Category[], lang: Lang): Group[] {
  const groups: Group[] = []
  for (const c of cats) {
    let g = groups.find((x) => x.key === c.chip_group)
    if (!g) {
      const label = pick(c, 'chip_label', lang)
      g = { key: c.chip_group, label: label || pick(c, 'name', lang) || '', subtitle: pick(c, 'chip_subtitle', lang), cats: [], headed: !!label }
      groups.push(g)
    }
    g.cats.push(c)
  }
  return groups
}

export function highlights(items: Item[], liveCatIds: Set<string>): Item[] {
  return items
    .filter((i) => i.is_highlight && itemShown(i) && liveCatIds.has(i.category_id))
    .sort((a, b) => a.highlight_order - b.highlight_order)
    .slice(0, MAX_HIGHLIGHTS)
}

export const TAG_EN: Record<string, string> = {
  Favorit: 'Favorite', Baru: 'New', Pedas: 'Spicy', Terlaris: 'Best seller', Terbatas: 'Limited', Habis: 'Sold out',
}
export const tagLabel = (t: string, lang: Lang) => (lang === 'en' ? TAG_EN[t] ?? t : t)
export const TAG_CHOICES = ['Favorit', 'Baru', 'Pedas']
export const BADGE_CHOICES = ['Promo', 'Baru', 'Chef Special', 'Terlaris', 'Terbatas']
