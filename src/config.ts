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
// Online payment at checkout. 'demo' shows the payment screen with a pretend "paid" button (no money moves);
// 'off' hides the option so guests can only pay at the cashier. A real gateway (Midtrans, Xendit) still has to be connected.
export const ONLINE_PAYMENT: 'demo' | 'off' = 'demo'
export const POLL_MS = 30_000
export const MAX_HIGHLIGHTS = 6
export const PHOTO_BUCKET = 'menu-photos'
