import { useCallback, useEffect, useRef, useState } from 'react'
import { POLL_MS } from '../config'
import { hasBackend } from '../lib/env'
import { fetchMenu, fetchVersion, watchVersion } from '../lib/guestApi'
import { seedMenu } from '../lib/seed'
import { readJSON, writeJSON } from '../lib/storage'
import type { MenuData } from '../lib/types'

const CACHE_KEY = 'nashty-menu-cache-v1'

interface Cached {
  data: MenuData
  savedAt: string
}

// Shows the last saved menu (or the printed menu) instantly, then refreshes from Supabase.
// Updates arrive by realtime, with a 30 second version check as fallback.
export function useMenu() {
  const cached = useRef(readJSON<Cached>(CACHE_KEY))
  const [data, setData] = useState<MenuData | null>(() => cached.current?.data ?? null)
  const [offlineSince, setOfflineSince] = useState<string | null>(null)
  const [now, setNow] = useState(() => Date.now())
  const version = useRef<string | null>(data?.version ?? null)
  const hasData = useRef(data !== null)

  // The printed menu is the last resort: no backend configured, or the first visit is offline.
  const loadSeed = useCallback(async () => {
    if (hasData.current) return
    const seed = await seedMenu()
    if (hasData.current) return
    hasData.current = true
    setData(seed)
  }, [])
  const loading = useRef(false)

  const load = useCallback(async () => {
    if (!hasBackend) return loadSeed()
    if (loading.current) return
    loading.current = true
    try {
      const fresh = await fetchMenu()
      version.current = fresh.version
      hasData.current = true
      setData(fresh)
      setOfflineSince(null)
      const savedAt = new Date().toISOString()
      writeJSON(CACHE_KEY, { data: fresh, savedAt } satisfies Cached)
      cached.current = { data: fresh, savedAt }
    } catch {
      setOfflineSince(cached.current?.savedAt ?? '')
      await loadSeed()
    } finally {
      loading.current = false
    }
  }, [loadSeed])

  const check = useCallback(async () => {
    if (!hasBackend) return
    try {
      const v = await fetchVersion()
      if (v !== version.current) await load()
      else setOfflineSince(null)
    } catch {
      setOfflineSince(cached.current?.savedAt ?? '')
    }
  }, [load])

  useEffect(() => {
    load()
    const poll = window.setInterval(check, POLL_MS)
    const tick = window.setInterval(() => setNow(Date.now()), 60_000)
    const onVisible = () => {
      if (document.visibilityState === 'visible') check()
    }
    window.addEventListener('online', load)
    document.addEventListener('visibilitychange', onVisible)
    let stop: (() => void) | null = null
    let cancelled = false
    const startRealtime = () => {
      watchVersion(() => load())
        .then((s) => {
          if (cancelled) s()
          else stop = s
        })
        .catch(() => undefined)
    }
    const idle = hasBackend ? window.setTimeout(startRealtime, 1500) : 0
    return () => {
      cancelled = true
      window.clearInterval(poll)
      window.clearInterval(tick)
      window.clearTimeout(idle)
      window.removeEventListener('online', load)
      document.removeEventListener('visibilitychange', onVisible)
      stop?.()
    }
  }, [load, check])

  return { data, offlineSince, now }
}
