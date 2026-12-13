import type { Category, Item, MenuData, Merch } from './types'

const promoDefaults = { promo_price: null, promo_label: null, promo_active: false, promo_starts_at: null, promo_ends_at: null }

// The printed menu, used when Supabase cannot be reached and nothing is cached yet.
export async function seedMenu(): Promise<MenuData> {
  const seed = (await import('../data/seed.json')).default
  return {
    categories: seed.categories as Category[],
    items: seed.items.map((i) => ({ ...promoDefaults, is_highlight: false, highlight_order: 0, highlight_badge: null, ...i })) as Item[],
    merch: seed.merch.map((m) => ({ ...promoDefaults, ...m })) as Merch[],
    settings: { highlight_title_id: 'Pilihan hari ini', highlight_title_en: "Today's picks" },
    merchSettings: { title_id: 'Nashty Merch', title_en: 'Nashty Merch', subtitle_id: 'Bawa pulang gayanya', subtitle_en: 'Take the style home' },
    version: null,
  }
}
