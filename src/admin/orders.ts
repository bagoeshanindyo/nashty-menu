import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react'
import type { ServerLine } from '../lib/guestApi'
import { readJSON, writeJSON } from '../lib/storage'
import { db } from './api'

export type OrderStatus = 'new' | 'unpaid' | 'accepted' | 'ready' | 'done' | 'rejected'
export type OrderAction = 'accept' | 'ready' | 'done' | 'reject'

export interface Order {
  id: string
  code: string
  name: string
  mode: 'dine' | 'pickup'
  pickup_minutes: number | null
  pay_method: 'qris' | 'cashier'
  status: OrderStatus
  lines: ServerLine[]
  total: number
  notes: string | null
  placed_at: string
  accepted_at: string | null
  accepted_by_name: string | null
  ready_at: string | null
  ready_by_name: string | null
  done_at: string | null
  done_by_name: string | null
  rejected_at: string | null
  rejected_by_name: string | null
  reject_reason: string | null
}

export const ACTIVE: OrderStatus[] = ['new', 'unpaid', 'accepted', 'ready']
export const WAITING: OrderStatus[] = ['new', 'unpaid']
const WAKE_KEY = 'nashty-admin-wake'
const POLL = 15_000

// Dates and times in Jakarta, whatever the phone's own time zone.
export const jktDate = (d: Date | number) =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta', year: 'numeric', month: '2-digit', day: '2-digit' }).format(d)
export const jktTime = (iso: string | null) =>
  iso ? new Intl.DateTimeFormat('id-ID', { timeZone: 'Asia/Jakarta', hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date(iso)).replace(':', '.') : '-'
export const jktLong = (d: Date | number) =>
  new Intl.DateTimeFormat('id-ID', { timeZone: 'Asia/Jakarta', weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }).format(d)
export const dayStart = (ymd: string) => new Date(`${ymd}T00:00:00+07:00`).toISOString()
export const minutesBetween = (a: string | null, b: string | null) =>
  a && b ? Math.max(0, Math.round((new Date(b).getTime() - new Date(a).getTime()) / 60_000)) : null

// A short three-note chime made in the browser, so no sound file is needed. Phones only allow sound after
// the first tap on the page, so the audio is switched on at the first tap.
let audio: AudioContext | null = null
export function unlockSound() {
  try {
    if (!audio) audio = new AudioContext()
    if (audio.state === 'suspended') void audio.resume()
  } catch {
    audio = null
  }
}
function chime() {
  if (audio && audio.state === 'running') {
    const t = audio.currentTime
    ;[880, 1175, 1568].forEach((f, i) => {
      const o = audio!.createOscillator()
      const g = audio!.createGain()
      o.frequency.value = f
      g.gain.setValueAtTime(0.0001, t + i * 0.18)
      g.gain.exponentialRampToValueAtTime(0.35, t + i * 0.18 + 0.02)
      g.gain.exponentialRampToValueAtTime(0.0001, t + i * 0.18 + 0.16)
      o.connect(g).connect(audio!.destination)
      o.start(t + i * 0.18)
      o.stop(t + i * 0.18 + 0.18)
    })
  }
  if ('vibrate' in navigator) navigator.vibrate([200, 100, 200])
}

export interface OrderFeed {
  orders: Order[]
  waiting: number
  loaded: boolean
  error: string
  refresh: () => Promise<void>
  act: (id: string, action: OrderAction, reason?: string) => Promise<void>
  wake: boolean
  setWake: (v: boolean) => void
}

export const OrdersContext = createContext<OrderFeed | null>(null)
export function useOrders(): OrderFeed {
  const c = useContext(OrdersContext)
  if (!c) throw new Error('OrdersContext missing')
  return c
}

// Running orders plus everything placed today, kept fresh by the realtime feed and a 15-second check.
// A new order (or a newly unpaid dine-in order) plays the chime once.
export function useOrderFeed(enabled: boolean): OrderFeed {
  const [orders, setOrders] = useState<Order[]>([])
  const [loaded, setLoaded] = useState(false)
  const [error, setError] = useState('')
  const [wake, setWakeState] = useState(() => readJSON<boolean>(WAKE_KEY) === true)
  const seen = useRef<Set<string> | null>(null)

  const refresh = useCallback(async () => {
    const c = await db()
    const since = dayStart(jktDate(Date.now()))
    const { data, error: e } = await c
      .from('orders')
      .select('*')
      .or(`status.in.(${ACTIVE.join(',')}),placed_at.gte.${since}`)
      .order('placed_at', { ascending: false })
      .limit(400)
    if (e) {
      setError('Daftar pesanan belum dapat dimuat. Periksa koneksi internet.')
      return
    }
    const rows = data as Order[]
    const fresh = rows.filter((o) => WAITING.includes(o.status)).map((o) => o.id)
    if (seen.current && fresh.some((id) => !seen.current!.has(id))) chime()
    seen.current = new Set([...(seen.current ?? []), ...fresh])
    setOrders(rows)
    setError('')
    setLoaded(true)
  }, [])

  useEffect(() => {
    if (!enabled) return
    let live = true
    let channel: { unsubscribe: () => unknown } | null = null
    void refresh()
    const timer = window.setInterval(() => void refresh(), POLL)
    void db().then((c) => {
      if (!live) return
      channel = c
        .channel('orders-feed')
        .on('postgres_changes', { event: '*', schema: 'public', table: 'orders' }, () => void refresh())
        .subscribe()
    })
    const onVis = () => {
      if (document.visibilityState === 'visible') void refresh()
    }
    document.addEventListener('visibilitychange', onVis)
    return () => {
      live = false
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', onVis)
      void channel?.unsubscribe()
    }
  }, [enabled, refresh])

  // Keeps the phone screen on while the dashboard is open, so the chime is never missed.
  useEffect(() => {
    if (!enabled || !wake || !('wakeLock' in navigator)) return
    let lock: WakeLockSentinel | null = null
    let live = true
    const get = async () => {
      try {
        if (document.visibilityState === 'visible') lock = await navigator.wakeLock.request('screen')
        if (!live) void lock?.release()
      } catch {
        lock = null
      }
    }
    void get()
    const onVis = () => {
      if (document.visibilityState === 'visible') void get()
    }
    document.addEventListener('visibilitychange', onVis)
    return () => {
      live = false
      document.removeEventListener('visibilitychange', onVis)
      void lock?.release()
    }
  }, [enabled, wake])

  const setWake = useCallback((v: boolean) => {
    writeJSON(WAKE_KEY, v)
    setWakeState(v)
  }, [])

  const act = useCallback(
    async (id: string, action: OrderAction, reason?: string) => {
      const c = await db()
      const { error: e } = await c.rpc('order_action', { p_id: id, p_action: action, p_reason: reason ?? null })
      if (e) throw new Error(e.message)
      await refresh()
    },
    [refresh],
  )

  const waiting = orders.filter((o) => WAITING.includes(o.status)).length
  return { orders, waiting, loaded, error, refresh, act, wake, setWake }
}
