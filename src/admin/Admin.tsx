import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import type { Session } from '@supabase/supabase-js'
import { POLL_MS } from '../config'
import { hasBackend } from '../lib/env'
import { readJSON, remove, writeJSON } from '../lib/storage'
import { db, fetchVersion, loadAll, type AdminData, type Staff } from './api'
import Login from './Login'
import { OrdersContext, unlockSound, useOrderFeed } from './orders'
import { AdminContext, Toast, type Ctx, type ToastMsg } from './ui'
import './admin.css'

const Home = lazy(() => import('./Home'))
const EditItem = lazy(() => import('./EditItem'))
const Highlight = lazy(() => import('./Highlight'))
const Categories = lazy(() => import('./Categories'))
const MerchTab = lazy(() => import('./MerchTab'))
const EditMerch = lazy(() => import('./EditMerch'))
const More = lazy(() => import('./More'))
const Help = lazy(() => import('./Help'))
const OrdersList = lazy(() => import('./Orders').then((m) => ({ default: m.OrdersList })))
const OrderDetail = lazy(() => import('./Orders').then((m) => ({ default: m.OrderDetail })))
const OrdersReport = lazy(() => import('./Orders').then((m) => ({ default: m.OrdersReport })))

const LOGIN_AT = 'nashty-admin-login-at'
const MAX_SESSION_MS = 30 * 24 * 3_600_000

function useRoute(): string {
  const read = () => window.location.hash.replace(/^#\/?/, '') || 'pesanan'
  const [r, setR] = useState(read)
  useEffect(() => {
    const on = () => {
      setR(read())
      window.scrollTo(0, 0)
    }
    window.addEventListener('hashchange', on)
    return () => window.removeEventListener('hashchange', on)
  }, [])
  return r
}

function Center({ children }: { children: ReactNode }) {
  return <div className="a-center">{children}</div>
}

function NewPassword({ onDone }: { onDone: () => void }) {
  const [pw, setPw] = useState('')
  const [msg, setMsg] = useState('')
  const [busy, setBusy] = useState(false)
  const save = async () => {
    if (pw.length < 8) return setMsg('Password minimal 8 karakter.')
    setBusy(true)
    const c = await db()
    const { error } = await c.auth.updateUser({ password: pw })
    setBusy(false)
    if (error) setMsg('Gagal menyimpan password. Minta link baru dari halaman masuk.')
    else onDone()
  }
  return (
    <Center>
      <h1>Buat password baru</h1>
      <div className="fld" style={{ width: '100%' }}>
        <label htmlFor="np1">Password baru</label>
        <input id="np1" className="inp" type="password" autoComplete="new-password" value={pw} onChange={(e) => setPw(e.target.value)} />
        <div className="hint">{msg || 'Minimal 8 karakter.'}</div>
      </div>
      <button className="btn-fire btn-block" disabled={busy} onClick={save}>
        Simpan password
      </button>
    </Center>
  )
}

export default function Admin() {
  const [session, setSession] = useState<Session | null | undefined>(undefined)
  const [me, setMe] = useState<Staff | null | undefined>(undefined)
  const [data, setDataState] = useState<AdminData | null>(null)
  const [loadErr, setLoadErr] = useState('')
  const [online, setOnline] = useState(() => navigator.onLine)
  const [now, setNow] = useState(() => Date.now())
  const [toastMsg, setToastMsg] = useState<ToastMsg | null>(null)
  const [recovery, setRecovery] = useState(false)
  const toastTimer = useRef(0)
  const version = useRef<string | null>(null)
  const route = useRoute()

  useEffect(() => {
    document.title = 'Dashboard Nashty Menu'
    if (!hasBackend) return
    let unsub: (() => void) | null = null
    db().then(async (c) => {
      const { data: s } = await c.auth.getSession()
      const at = readJSON<number>(LOGIN_AT)
      if (s.session && at && Date.now() - at > MAX_SESSION_MS) {
        await c.auth.signOut()
        setSession(null)
      } else setSession(s.session)
      const { data: sub } = c.auth.onAuthStateChange((event, next) => {
        if (event === 'PASSWORD_RECOVERY') setRecovery(true)
        setSession(next)
      })
      unsub = () => sub.subscription.unsubscribe()
    })
    return () => unsub?.()
  }, [])

  const uid = session?.user.id
  useEffect(() => {
    if (!uid) {
      setMe(undefined)
      return
    }
    db().then(async (c) => {
      const { data: row, error } = await c.from('staff').select('user_id,email,display_name,role').eq('user_id', uid).maybeSingle()
      setMe(error ? null : ((row as Staff | null) ?? null))
    })
  }, [uid])

  const reload = useCallback(async () => {
    try {
      const [d, v] = await Promise.all([loadAll(), fetchVersion()])
      version.current = v
      setDataState(d)
      setLoadErr('')
    } catch {
      setLoadErr('Menu belum bisa dimuat. Periksa internet lalu coba lagi.')
    }
  }, [])

  useEffect(() => {
    if (!me) return
    reload()
    const check = async () => {
      try {
        const v = await fetchVersion()
        if (v !== version.current) await reload()
      } catch {
        // Offline: the offline bar already tells the user.
      }
    }
    const poll = window.setInterval(check, POLL_MS)
    const tick = window.setInterval(() => setNow(Date.now()), 30_000)
    const onVis = () => {
      if (document.visibilityState === 'visible') check()
    }
    document.addEventListener('visibilitychange', onVis)
    let channel: { unsubscribe: () => unknown } | null = null
    let cancelled = false
    db().then((c) => {
      if (cancelled) return
      channel = c
        .channel('admin-menu-version')
        .on('postgres_changes', { event: '*', schema: 'public', table: 'menu_version' }, () => check())
        .subscribe()
    })
    return () => {
      cancelled = true
      window.clearInterval(poll)
      window.clearInterval(tick)
      document.removeEventListener('visibilitychange', onVis)
      channel?.unsubscribe()
    }
  }, [me, reload])

  useEffect(() => {
    const up = () => {
      setOnline(true)
      reload()
    }
    const down = () => setOnline(false)
    window.addEventListener('online', up)
    window.addEventListener('offline', down)
    return () => {
      window.removeEventListener('online', up)
      window.removeEventListener('offline', down)
    }
  }, [reload])

  const toast = useCallback((t: ToastMsg) => {
    window.clearTimeout(toastTimer.current)
    setToastMsg(t)
    toastTimer.current = window.setTimeout(() => setToastMsg(null), 10_000)
  }, [])

  const logout = useCallback(async () => {
    remove(LOGIN_AT)
    const c = await db()
    await c.auth.signOut()
    window.location.hash = ''
  }, [])

  const ctx = useMemo<Ctx | null>(() => {
    if (!me || !data) return null
    return {
      data,
      setData: (fn) => setDataState((d) => (d ? fn(d) : d)),
      me,
      isOwner: me.role === 'owner',
      online,
      now,
      reload,
      toast,
      go: (r) => {
        window.location.hash = `/${r}`
      },
      logout,
    }
  }, [me, data, online, now, reload, toast, logout])

  // Orders are watched on every tab, so the chime and the count work wherever the cashier is.
  const feed = useOrderFeed(hasBackend && !!me)
  const waiting = feed.waiting
  useEffect(() => {
    document.title = waiting > 0 ? `(${waiting}) Pesanan baru · Nashty` : 'Dashboard Nashty Menu'
  }, [waiting])
  // Phones allow sound only after a tap on the page.
  useEffect(() => {
    window.addEventListener('pointerdown', unlockSound)
    return () => window.removeEventListener('pointerdown', unlockSound)
  }, [])

  if (!hasBackend)
    return (
      <Center>
        <h1>Dashboard belum tersambung</h1>
        <p>Isi VITE_SUPABASE_URL dan VITE_SUPABASE_ANON_KEY (lihat README), lalu build ulang.</p>
      </Center>
    )
  if (session === undefined)
    return (
      <Center>
        <p>Memuat...</p>
      </Center>
    )
  if (session && recovery) return <NewPassword onDone={() => setRecovery(false)} />
  if (!session) return <Login onLoggedIn={() => writeJSON(LOGIN_AT, Date.now())} />
  if (me === undefined)
    return (
      <Center>
        <p>Memeriksa akun...</p>
      </Center>
    )
  if (me === null)
    return (
      <Center>
        <h1>Akun belum terdaftar</h1>
        <p>Akun {session.user.email} belum didaftarkan sebagai staf. Minta Owner menambahkan kamu di Lainnya, Akun staf.</p>
        <button className="btn-ghost" onClick={logout}>
          Logout
        </button>
      </Center>
    )
  if (!ctx)
    return (
      <Center>
        <p>{loadErr || 'Memuat menu...'}</p>
        {loadErr && (
          <button className="btn-fire" onClick={reload}>
            Coba lagi
          </button>
        )}
      </Center>
    )

  const [path] = route.split('?')
  const [name, arg] = path.split('/')
  let screen: ReactNode
  if (name === 'pesanan') screen = arg === 'laporan' ? <OrdersReport /> : <OrdersList tab={arg === 'selesai' ? 'done' : 'run'} />
  else if (name === 'order' && arg) screen = <OrderDetail id={arg} />
  else if (name === 'edit') screen = <EditItem key={arg ?? 'new'} id={arg ?? 'new'} />
  else if (name === 'highlight') screen = <Highlight />
  else if (name === 'kategori') screen = <Categories />
  else if (name === 'merch' && arg) screen = <EditMerch key={arg} id={arg} />
  else if (name === 'merch') screen = <MerchTab />
  else if (name === 'lainnya') screen = <More />
  else if (name === 'bantuan') screen = <Help topic={arg ?? 'menu'} />
  else screen = <Home />

  return (
    <AdminContext.Provider value={ctx}>
      <OrdersContext.Provider value={feed}>
      <div className="page admin">
        <Suspense
          fallback={
            <Center>
              <p>Memuat...</p>
            </Center>
          }
        >
          {screen}
        </Suspense>
        {toastMsg && <Toast msg={toastMsg} onClose={() => setToastMsg(null)} />}
      </div>
      </OrdersContext.Provider>
    </AdminContext.Provider>
  )
}
