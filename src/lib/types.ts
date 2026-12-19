export type Lang = 'id' | 'en'

export interface Category {
  id: string
  name_id: string
  name_en: string
  subtitle_id: string | null
  subtitle_en: string | null
  sort_order: number
  chip_group: string
  chip_label_id: string | null
  chip_label_en: string | null
  chip_subtitle_id: string | null
  chip_subtitle_en: string | null
  layout: 'list' | 'hero'
  is_visible: boolean
  starts_at: string | null
  ends_at: string | null
  is_highlight: boolean
  deleted_at?: string | null
  deleted_by_name?: string | null
  updated_at?: string
  updated_by_name?: string | null
}

export interface Size {
  label: string
  price: number
  desc_id?: string
  desc_en?: string
}

// One choice inside an order option group. price is added to the dish price. not_with lists "group.option"
// pairs that cannot be picked together with this one (a Paket with Wings cannot be XL).
export interface ModOption {
  id: string
  name_id: string
  name_en: string
  price: number
  desc_id?: string
  desc_en?: string
  not_with?: string[]
}

// An order option group (heat level, sauce, add fries): the guest picks between min and max options.
export interface ModGroup {
  id: string
  name_id: string
  name_en: string
  min: number
  max: number
  options: ModOption[]
}

export interface Item {
  id: string
  category_id: string
  sort_order: number
  name_id: string
  name_en: string
  desc_id: string | null
  desc_en: string | null
  price: number
  sizes: Size[] | null
  price_note: string | null
  price_wings?: number | null
  price_verify?: boolean
  options_id: string | null
  options_en: string | null
  addon_note_id: string | null
  addon_note_en: string | null
  time_note_id: string | null
  time_note_en: string | null
  featured: boolean
  promo_price: number | null
  promo_label: string | null
  promo_active: boolean
  promo_starts_at: string | null
  promo_ends_at: string | null
  is_highlight: boolean
  highlight_order: number
  highlight_badge: string | null
  heat_min: number | null
  heat_max: number | null
  tags: string[]
  modifiers?: ModGroup[] | null
  image_url: string | null
  image_prev?: string | null
  include_in_new_menu?: boolean | null
  available: boolean
  is_visible: boolean
  deleted_at?: string | null
  deleted_by_name?: string | null
  updated_at?: string
  updated_by_name?: string | null
}

export interface Merch {
  id: string
  name_id: string
  name_en: string
  desc_id: string | null
  desc_en: string | null
  price: number | null
  price_note: string | null
  sizes: string[] | null
  image_url: string | null
  image_prev?: string | null
  available: boolean
  is_visible: boolean
  sort_order: number
  promo_price: number | null
  promo_label: string | null
  promo_active: boolean
  promo_starts_at: string | null
  promo_ends_at: string | null
  deleted_at?: string | null
  deleted_by_name?: string | null
  updated_at?: string
  updated_by_name?: string | null
}

export interface Settings {
  highlight_title_id: string
  highlight_title_en: string
  operator_promo_min_pct?: number
  updated_at?: string
}

export interface MerchSettings {
  title_id: string
  title_en: string
  subtitle_id: string
  subtitle_en: string
  updated_at?: string
}

export interface MenuData {
  categories: Category[]
  items: Item[]
  merch: Merch[]
  settings: Settings
  merchSettings: MerchSettings
  version: string | null
}
