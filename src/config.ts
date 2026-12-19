// Sold-out dishes: 'grey' shows them dimmed with "Habis", 'hide' removes them from the guest menu.
export const SOLD_OUT_MODE: 'grey' | 'hide' = 'grey'

export const OUTLET = 'Galaxy, Bekasi Selatan'
export const ADDRESS = 'Jl. Lotus Tim., Jaka Setia, Bekasi Selatan'
// The address printed in the QR code. Change it here if the site moves to its own domain.
export const SITE_URL = 'https://nashty-menu.pages.dev/'

export const LINKS = {
  instagram: 'https://www.instagram.com/nashty.hotchicken/',
  whatsapp: 'https://wa.me/62895326088413',
  points: 'https://nashtypeople.pages.dev/cek-poin',
}
export const HOURS = {
  id: ['Senin - Kamis 11.30 - 22.00', 'Jumat - Sabtu 11.30 - 23.00', 'Minggu 11.30 - 22.00'],
  en: ['Mon - Thu 11.30 - 22.00', 'Fri - Sat 11.30 - 23.00', 'Sun 11.30 - 22.00'],
}
// Guest orders: the cart's "Kirim ke WhatsApp" opens a chat with this number, the order already typed out.
export const ORDER_WHATSAPP = LINKS.whatsapp
// Every online order is paid with QRIS first; the kitchen starts once the cashier sees the money arrive.
// Opening hours per weekday (0 = Sunday), Jakarta time, as [open, close] in "HH.MM". Keep in step with HOURS above.
export const ORDER_HOURS: Record<number, [string, string]> = {
  0: ['11.30', '22.00'], 1: ['11.30', '22.00'], 2: ['11.30', '22.00'], 3: ['11.30', '22.00'],
  4: ['11.30', '22.00'], 5: ['11.30', '23.00'], 6: ['11.30', '23.00'],
}
// Online orders stop this many minutes before closing.
export const LAST_ORDER_MIN = 30
// true: online orders only during opening hours (above). false: on hold, guests can order at any time.
export const ORDER_HOURS_ON = false
// The text inside the outlet's printed QRIS (BCA, NMID ID1022153386050). Replace it if the outlet gets a new QRIS.
export const QRIS_PAYLOAD =
  '00020101021126650013ID.CO.BCA.WWW011893600014000151861402150008850015186140303UKE51440014ID.CO.QRIS.WWW0215ID10221533860500303UKE5204581453033605802ID5909NASHTY-HO6006BEKASI61051714762070703A016304DC4B'
export const POLL_MS = 30_000
export const MAX_HIGHLIGHTS = 6
export const PHOTO_BUCKET = 'menu-photos'
