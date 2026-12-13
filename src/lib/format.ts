import type { Lang } from './types'

// 38000 -> "Rp38K", 25500 -> "Rp25,5K"
export function rp(n: number): string {
  const k = n / 1000
  return 'Rp' + (Number.isInteger(k) ? String(k) : k.toFixed(1).replace('.', ',')) + 'K'
}

export function savePct(normal: number, promo: number): number {
  return Math.round((1 - promo / normal) * 100)
}

const tz = 'Asia/Jakarta'

export function fmtDateTime(iso: string, lang: Lang = 'id'): string {
  return new Intl.DateTimeFormat(lang === 'id' ? 'id-ID' : 'en-GB', {
    timeZone: tz, weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit',
  }).format(new Date(iso)).replace(/\./g, ':').replace(/(\d{2}):(\d{2})$/, '$1.$2')
}

export function fmtShort(iso: string, lang: Lang = 'id'): string {
  return new Intl.DateTimeFormat(lang === 'id' ? 'id-ID' : 'en-GB', {
    timeZone: tz, day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit',
  }).format(new Date(iso))
}

export function fmtDate(iso: string, lang: Lang = 'id'): string {
  return new Intl.DateTimeFormat(lang === 'id' ? 'id-ID' : 'en-GB', { timeZone: tz, day: 'numeric', month: 'short', year: 'numeric' })
    .format(new Date(iso))
}

// "berakhir 2 hari lagi", "berakhir 5 jam lagi"
export function endsIn(iso: string, now = Date.now()): string {
  const ms = new Date(iso).getTime() - now
  if (ms <= 0) return 'sudah berakhir'
  const h = Math.round(ms / 3_600_000)
  if (h < 1) return 'berakhir kurang dari 1 jam lagi'
  if (h < 48) return `berakhir ${h} jam lagi`
  return `berakhir ${Math.round(h / 24)} hari lagi`
}

export function ago(iso: string, now = Date.now()): string {
  const m = Math.round((now - new Date(iso).getTime()) / 60_000)
  if (m < 1) return 'baru saja'
  if (m < 60) return `${m} menit lalu`
  const h = Math.round(m / 60)
  if (h < 24) return `${h} jam lalu`
  return `${Math.round(h / 24)} hari lalu`
}

// Convert between <input type="datetime-local"> (Jakarta time) and ISO.
export function toLocalInput(iso: string | null): string {
  if (!iso) return ''
  const d = new Date(new Date(iso).getTime() + 7 * 3_600_000)
  return d.toISOString().slice(0, 16)
}

export function fromLocalInput(v: string): string | null {
  if (!v) return null
  return new Date(v + ':00+07:00').toISOString()
}
