import { createContext, useContext, useState, type ReactNode } from 'react'
import {
  IconAlertTriangle, IconArrowLeft, IconCheck, IconHelp, IconHistory, IconList, IconLock, IconPencil, IconReceipt, IconShirt, IconStar, IconWifiOff,
} from '@tabler/icons-react'
import type { AdminData, Role, Staff } from './api'
import { useOrders } from './orders'

export interface ToastMsg {
  text: string
  undo?: () => Promise<void> | void
  error?: boolean
}

export interface Ctx {
  data: AdminData
  setData: (fn: (d: AdminData) => AdminData) => void
  me: Staff
  isOwner: boolean
  online: boolean
  now: number
  reload: () => Promise<void>
  toast: (t: ToastMsg) => void
  go: (route: string) => void
  logout: () => void
}

export const AdminContext = createContext<Ctx | null>(null)
export function useAdmin(): Ctx {
  const c = useContext(AdminContext)
  if (!c) throw new Error('AdminContext missing')
  return c
}

export const roleLabel = (r: Role) => (r === 'owner' ? 'Owner' : 'Operator')

export function TopBar({ title, sub, help, back }: { title: string; sub?: string; help?: string; back?: string }) {
  const { me, go } = useAdmin()
  return (
    <div className="a-top">
      {back ? (
        <button className="ib" aria-label="Kembali" onClick={() => go(back)}>
          <IconArrowLeft size={22} stroke={1.6} />
        </button>
      ) : (
        <img src="/icons/logo-96.webp" alt="Nashty" width={36} height={36} className="a-logo" />
      )}
      <h2>
        {title}
        {sub && <small>{sub}</small>}
      </h2>
      <span className={`role${me.role === 'owner' ? ' own' : ''}`}>{roleLabel(me.role)}</span>
      {help && (
        <button className="ib" aria-label="Bantuan" onClick={() => go(`bantuan/${help}`)}>
          <IconHelp size={22} stroke={1.6} />
        </button>
      )}
    </div>
  )
}

export function OfflineBar() {
  const { online } = useAdmin()
  if (online) return null
  return (
    <div className="offline a-off" role="status">
      <IconWifiOff size={18} stroke={1.6} className="ic" aria-hidden="true" />
      Offline. Perubahan belum bisa disimpan. Isian kamu tetap disimpan di HP ini.
    </div>
  )
}

export function Switch({ on, onChange, onLabel = 'Tersedia', offLabel = 'Habis', disabled, label }: {
  on: boolean
  onChange: (v: boolean) => void
  onLabel?: string
  offLabel?: string
  disabled?: boolean
  label?: string
}) {
  return (
    <button
      type="button"
      className={`sw${on ? '' : ' off'}`}
      aria-pressed={on}
      aria-label={label ? `${label}: ${on ? onLabel : offLabel}` : undefined}
      disabled={disabled}
      onClick={() => onChange(!on)}
    >
      <span className="sw-t" />
      <span className="sw-l">{on ? onLabel : offLabel}</span>
    </button>
  )
}

const TABS = [
  { key: 'pesanan', label: 'Pesanan', Icon: IconReceipt },
  { key: 'menu', label: 'Menu', Icon: IconList },
  { key: 'highlight', label: 'Highlight', Icon: IconStar },
  { key: 'kategori', label: 'Kategori', Icon: IconPencil },
  { key: 'merch', label: 'Merch', Icon: IconShirt },
  { key: 'lainnya', label: 'Lainnya', Icon: IconHistory },
]

export function Nav({ on }: { on: string }) {
  const { isOwner } = useAdmin()
  const { waiting } = useOrders()
  return (
    <nav className="nav" aria-label="Menu dashboard">
      {TABS.map(({ key, label, Icon }) => {
        const lock = !isOwner && key === 'kategori'
        const I = lock ? IconLock : Icon
        return (
          <a key={key} href={`#/${key}`} className={`${key === on ? 'on' : ''}${lock ? ' lock' : ''}`} aria-current={key === on ? 'page' : undefined}>
            <I size={22} stroke={1.6} aria-hidden="true" />
            {label}
            {key === 'pesanan' && waiting > 0 && <span className="nav-bd" aria-label={`${waiting} pesanan menunggu`}>{waiting}</span>}
          </a>
        )
      })}
    </nav>
  )
}

export function Toast({ msg, onClose }: { msg: ToastMsg; onClose: () => void }) {
  const [busy, setBusy] = useState(false)
  return (
    <div className={`toast${msg.error ? ' bad' : ''}`} role="status" aria-live="polite">
      {msg.error ? <IconAlertTriangle size={18} stroke={1.6} aria-hidden="true" /> : <IconCheck size={18} stroke={1.6} aria-hidden="true" />}
      <span>{msg.text}</span>
      {msg.undo && (
        <button
          disabled={busy}
          onClick={async () => {
            setBusy(true)
            try {
              await msg.undo?.()
            } finally {
              onClose()
            }
          }}
        >
          Batalkan
        </button>
      )}
    </div>
  )
}

export function Err({ children }: { children: ReactNode }) {
  if (!children) return null
  return (
    <div className="err" role="alert">
      <IconAlertTriangle size={16} stroke={1.6} aria-hidden="true" />
      <span>{children}</span>
    </div>
  )
}

export function Lock({ children }: { children: ReactNode }) {
  return (
    <div className="lockline">
      <IconLock size={16} stroke={1.6} aria-hidden="true" />
      <span>{children}</span>
    </div>
  )
}

// Two-step action instead of a popup: the first tap shows the question inline, the second confirms.
export function Confirm({ title, text, yes, onYes, onNo, danger }: {
  title: string
  text: ReactNode
  yes: string
  onYes: () => void
  onNo: () => void
  danger?: boolean
}) {
  return (
    <div className={`box confirm${danger ? ' danger' : ''}`} role="alertdialog" aria-label={title}>
      <h4>{title}</h4>
      <p>{text}</p>
      <div className="two" style={{ marginTop: 10 }}>
        <button className="btn-ghost" onClick={onNo}>
          Batal
        </button>
        <button className="btn-fire" onClick={onYes}>
          {yes}
        </button>
      </div>
    </div>
  )
}

export function Status({ state, text }: { state: 'idle' | 'saving' | 'ok' | 'bad' | 'dirty'; text?: string }) {
  const label =
    text ?? { idle: 'Belum ada perubahan', saving: 'Menyimpan...', ok: 'Tersimpan', bad: 'Gagal menyimpan, coba lagi', dirty: 'Belum disimpan' }[state]
  return (
    <span className={`status ${state}`} role="status">
      <span className="dot" />
      {label}
    </span>
  )
}

// Parses "38.000", "Rp38000", "38000" into 38000. Returns null when empty, NaN when not a number.
export function parsePrice(v: string): number | null {
  const s = v.trim()
  if (!s) return null
  const digits = s.replace(/^rp/i, '').replace(/[.\s]/g, '')
  if (!/^\d+$/.test(digits)) return NaN
  return parseInt(digits, 10)
}
