import type { Lang } from './types'

export const T = {
  id: {
    search: 'Cari menu', start: 'Mulai dari sini', heat: 'Pilih panasmu', heatSub: 'Bilang aja levelnya ke kasir, ya.',
    levels: ['Tidak pedas', 'Sedang', 'Pedas', 'Nashty'], level: 'Level',
    sold: 'Habis', soldLine: 'Habis, balik lagi besok', save: 'Hemat', ask: 'Tanya kasir', merchNote: 'Tanya kasir untuk beli merch',
    none: 'Tidak ketemu. Coba kata lain.', loading: 'Memuat menu...', saved: 'Offline. Menu tersimpan', hours: 'Jam buka',
    ig: 'Instagram', wa: 'WhatsApp', points: 'Cek poin member', updated: 'Menu diperbarui', soon: 'Segera hadir',
    open: 'Lihat detail', close: 'Tutup detail', clear: 'Hapus pencarian', lang: 'Bahasa',
  },
  en: {
    search: 'Search the menu', start: 'Start here', heat: 'Pick your heat', heatSub: 'Just tell the cashier your level.',
    levels: ['Not spicy', 'Medium', 'Spicy', 'Nashty'], level: 'Level',
    sold: 'Sold out', soldLine: 'Sold out, back tomorrow', save: 'Save', ask: 'Ask the cashier', merchNote: 'Ask the cashier to buy merch',
    none: 'Nothing found. Try another word.', loading: 'Loading menu...', saved: 'Offline. Saved menu', hours: 'Opening hours',
    ig: 'Instagram', wa: 'WhatsApp', points: 'Check member points', updated: 'Menu updated', soon: 'Coming soon',
    open: 'Show details', close: 'Hide details', clear: 'Clear search', lang: 'Language',
  },
} satisfies Record<Lang, Record<string, string | string[]>>

export type Strings = (typeof T)['id']
