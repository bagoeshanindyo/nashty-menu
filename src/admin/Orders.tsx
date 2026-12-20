import { useEffect, useMemo, useState } from 'react'
import { IconDownload, IconInfoCircle } from '@tabler/icons-react'
import { rupiah } from '../lib/order'
import { db } from './api'
import {
  ACTIVE, dayStart, jktDate, jktLong, jktTime, minutesBetween, useOrders, WAITING, type Order, type OrderAction, type OrderStatus,
} from './orders'
import { Nav, OfflineBar, TopBar, useAdmin } from './ui'

const STATUS: Record<OrderStatus, string> = {
  new: 'Baru', unpaid: 'Belum bayar', accepted: 'Diterima', ready: 'Siap', done: 'Selesai', rejected: 'Ditolak',
}
// The one button that moves each status on.
const NEXT: Partial<Record<OrderStatus, [OrderAction, string]>> = {
  new: ['accept', 'Terima'], unpaid: ['accept', 'Sudah bayar'], accepted: ['ready', 'Siap'], ready: ['done', 'Selesai'],
}

const items = (o: Order) => o.lines.reduce((n, l) => n + l.qty, 0)
const readyBy = (o: Order) =>
  o.pickup_minutes ? jktTime(new Date(new Date(o.placed_at).getTime() + o.pickup_minutes * 60_000).toISOString()) : null
const modeText = (o: Order) =>
  o.mode === 'dine' ? `Makan di sini${o.pay_method === 'cashier' ? ' · bayar di kasir' : ''}` : `Bawa pulang ± ${readyBy(o)}`
const ago = (iso: string, now: number) => {
  const m = Math.max(0, Math.round((now - new Date(iso).getTime()) / 60_000))
  return m < 1 ? 'baru saja' : m < 60 ? `${m} mnt lalu` : `${Math.floor(m / 60)} jam ${m % 60} mnt lalu`
}

function Seg({ on, running }: { on: 'run' | 'done' | 'report'; running: number }) {
  const { go } = useAdmin()
  return (
    <div className="o-seg" role="tablist">
      <button role="tab" aria-selected={on === 'run'} className={on === 'run' ? 'on' : ''} onClick={() => go('pesanan')}>
        Berjalan{running > 0 && <i>{running}</i>}
      </button>
      <button role="tab" aria-selected={on === 'done'} className={on === 'done' ? 'on' : ''} onClick={() => go('pesanan/selesai')}>
        Selesai
      </button>
      <button role="tab" aria-selected={on === 'report'} className={on === 'report' ? 'on' : ''} onClick={() => go('pesanan/laporan')}>
        Laporan
      </button>
    </div>
  )
}

function WakeSwitch() {
  const { wake, setWake } = useOrders()
  if (!('wakeLock' in navigator)) return null
  return (
    <button type="button" className={`o-wake${wake ? ' on' : ''}`} aria-pressed={wake} onClick={() => setWake(!wake)}>
      <i aria-hidden="true" />
      Layar tetap aktif
    </button>
  )
}

function OperatorOnly() {
  return (
    <p className="o-note">
      <IconInfoCircle size={18} stroke={1.6} aria-hidden="true" />
      Hanya akun Operator yang dapat memproses pesanan. Akun Owner dapat melihat pesanan dan laporan.
    </p>
  )
}

function useAct() {
  const { act } = useOrders()
  const { toast } = useAdmin()
  const [busy, setBusy] = useState<string | null>(null)
  const run = async (o: Order, action: OrderAction, reason?: string) => {
    setBusy(o.id)
    try {
      await act(o.id, action, reason)
      const done = { accept: 'diterima', ready: 'ditandai siap', done: 'selesai', reject: 'ditolak' }[action]
      toast({ text: `Pesanan ${o.code} ${done}.` })
      return true
    } catch (e) {
      toast({ text: e instanceof Error ? e.message : 'Gagal menyimpan. Coba lagi.', error: true })
      return false
    } finally {
      setBusy(null)
    }
  }
  return { busy, run }
}

function Card({ o, canAct, busy, onAct }: { o: Order; canAct: boolean; busy: boolean; onAct: (o: Order, a: OrderAction) => void }) {
  const { now, go } = useAdmin()
  const next = NEXT[o.status]
  const fresh = WAITING.includes(o.status)
  const when =
    o.status === 'accepted' ? `diterima ${jktTime(o.accepted_at)} (${minutesBetween(o.accepted_at, new Date(now).toISOString())} mnt)`
      : o.status === 'ready' ? `siap ${jktTime(o.ready_at)}`
        : o.status === 'done' ? `selesai ${jktTime(o.done_at)}`
          : o.status === 'rejected' ? `ditolak ${jktTime(o.rejected_at)}`
            : `masuk ${jktTime(o.placed_at)} (${ago(o.placed_at, now)})`
  return (
    <article className={`o-card${fresh ? ' fresh' : ''}`}>
      <button type="button" className="o-open" onClick={() => go(`order/${o.id}`)} aria-label={`Detail pesanan ${o.code}`}>
        <span className="o-c1">
          <b className="mono">{o.code}</b>
          <span className={`o-chip ${o.status}`}>{STATUS[o.status]}</span>
        </span>
        <span className="o-c2">{o.name} · {modeText(o)}</span>
        <span className="o-c3">
          <span>{items(o)} item · {when}</span>
          <b className="mono">{rupiah(o.total)}</b>
        </span>
      </button>
      {canAct && next && (
        <div className="o-btns">
          {fresh && <button type="button" className="btn-ghost" onClick={() => go(`order/${o.id}`)}>Detail</button>}
          <button type="button" className={o.status === 'accepted' ? 'btn-ok' : o.status === 'ready' ? 'btn-ghost' : 'btn-fire'} disabled={busy} onClick={() => onAct(o, next[0])}>
            {next[1]}
          </button>
        </div>
      )}
    </article>
  )
}

export function OrdersList({ tab }: { tab: 'run' | 'done' }) {
  const { me, now } = useAdmin()
  const { orders, waiting, loaded, error } = useOrders()
  const { busy, run } = useAct()
  const canAct = me.role === 'operator'
  const today = jktDate(now)
  const running = orders.filter((o) => ACTIVE.includes(o.status))
  // Waiting orders first (oldest first, so nobody is skipped), then the rest, newest first.
  const shown = tab === 'run'
    ? [
        ...running.filter((o) => WAITING.includes(o.status)).sort((a, b) => a.placed_at.localeCompare(b.placed_at)),
        ...running.filter((o) => !WAITING.includes(o.status)),
      ]
    : orders.filter((o) => (o.status === 'done' || o.status === 'rejected') && jktDate(new Date(o.placed_at)) === today)
  const newQris = running.filter((o) => o.status === 'new').length
  const unpaid = running.filter((o) => o.status === 'unpaid').length

  return (
    <>
      <TopBar title="Pesanan" sub={jktLong(now)} />
      <OfflineBar />
      <div className="a-body">
        <div className="o-head">
          <Seg on={tab} running={running.length} />
          <WakeSwitch />
        </div>
        {!canAct && <OperatorOnly />}
        {tab === 'run' && waiting > 0 && (
          <div className="o-alert" role="status">
            <span className="o-dot" aria-hidden="true" />
            <p>
              {waiting} pesanan menunggu
              <span>
                {newQris > 0 && 'QRIS: periksa pembayaran di aplikasi BCA sebelum menerima pesanan. '}
                {unpaid > 0 && 'Bayar di kasir: terima pembayaran, lalu tekan Sudah bayar.'}
              </span>
            </p>
          </div>
        )}
        {error && <p className="err">{error}</p>}
        {!loaded && !error && <p className="hint">Memuat pesanan...</p>}
        {loaded && shown.length === 0 && (
          <p className="o-empty">{tab === 'run' ? 'Belum ada pesanan berjalan.' : 'Belum ada pesanan selesai hari ini.'}</p>
        )}
        {shown.map((o) => (
          <Card key={o.id} o={o} canAct={canAct} busy={busy === o.id} onAct={(x, a) => void run(x, a)} />
        ))}
      </div>
      <Nav on="pesanan" />
    </>
  )
}

export function OrderDetail({ id }: { id: string }) {
  const { me, now } = useAdmin()
  const { orders, loaded } = useOrders()
  const { busy, run } = useAct()
  const [rejecting, setRejecting] = useState(false)
  const [reason, setReason] = useState('')
  const o = orders.find((x) => x.id === id)
  const canAct = me.role === 'operator'

  if (!o)
    return (
      <>
        <TopBar title="Pesanan" back="pesanan" />
        <div className="a-body"><p className="hint">{loaded ? 'Pesanan tidak ditemukan.' : 'Memuat pesanan...'}</p></div>
      </>
    )

  const next = NEXT[o.status]
  const canReject = ['new', 'unpaid', 'accepted'].includes(o.status)
  const reject = async () => {
    if (!reason.trim()) return
    if (await run(o, 'reject', reason.trim())) {
      setRejecting(false)
      setReason('')
    }
  }

  return (
    <>
      <TopBar title={o.code} sub={`Masuk ${jktTime(o.placed_at)} · ${ago(o.placed_at, now)}`} back="pesanan" />
      <OfflineBar />
      <div className="a-body o-detail">
        <p><span className={`o-chip ${o.status}`}>{STATUS[o.status]}</span></p>
        <div className="o-kv">
          <div><span>Nama</span><b>{o.name}</b></div>
          <div><span>Tipe</span><b>{o.mode === 'dine' ? 'Makan di sini' : `Bawa pulang ± ${readyBy(o)}`}</b></div>
        </div>
        {o.pay_method === 'qris' ? (
          <div className="o-pay">
            Pembayaran QRIS menurut pelanggan. Periksa di aplikasi BCA:
            <b className="mono">{rupiah(o.total)} · sekitar {jktTime(o.placed_at)}</b>
          </div>
        ) : (
          <div className="o-pay">
            Bayar di kasir. Terima pembayaran sebelum pesanan diproses.
            <b className="mono">{rupiah(o.total)}</b>
          </div>
        )}
        <h3 className="o-h">Pesanan</h3>
        {o.lines.map((l, i) => (
          <div className="o-line" key={i}>
            <div>
              <b>{l.qty}x {l.name_id}</b>
              {l.extras_id.length > 0 && (
                <ul>{l.extras_id.map((e) => <li key={e}>{e}</li>)}</ul>
              )}
            </div>
            <em className="mono">{rupiah(l.total)}</em>
          </div>
        ))}
        <div className="o-tot"><span>Total</span><b className="mono">{rupiah(o.total)}</b></div>
        {o.notes && <p className="o-notes">Catatan: {o.notes}</p>}
        <h3 className="o-h">Waktu</h3>
        <div className="o-tl">
          {([['Masuk', o.placed_at, null], ['Diterima', o.accepted_at, o.accepted_by_name], ['Siap', o.ready_at, o.ready_by_name], ['Selesai', o.done_at, o.done_by_name]] as const).map(([t, at, by]) => (
            <div key={t} className={at ? 'd' : ''}>
              {t}
              <b className="mono">{jktTime(at)}</b>
              {by && <small>{by}</small>}
            </div>
          ))}
        </div>
        {o.status === 'rejected' && (
          <p className="o-rej">Ditolak {jktTime(o.rejected_at)} oleh {o.rejected_by_name}: {o.reject_reason}</p>
        )}
        {!canAct && <OperatorOnly />}
      </div>
      {canAct && (next || canReject) && (
        <div className="o-foot">
          {canReject && <button type="button" className="btn-ghost" disabled={busy === o.id} onClick={() => setRejecting(true)}>Tolak</button>}
          {next && (
            <button type="button" className={o.status === 'accepted' ? 'btn-ok' : 'btn-fire'} disabled={busy === o.id} onClick={() => void run(o, next[0])}>
              {o.status === 'new' ? 'Terima pesanan' : next[1]}
            </button>
          )}
        </div>
      )}
      {rejecting && (
        <div className="o-sheet-bg" onClick={() => setRejecting(false)}>
          <div className="o-sheet" role="dialog" aria-modal="true" aria-labelledby="rej-t" onClick={(e) => e.stopPropagation()}>
            <h2 id="rej-t">Tolak pesanan ini?</h2>
            <p className="hint">{o.code} · {o.name} · {rupiah(o.total)}</p>
            <label htmlFor="rej-r" className="o-lbl">Alasan (wajib)</label>
            <textarea id="rej-r" className="inp ta" maxLength={300} autoFocus value={reason} onChange={(e) => setReason(e.target.value)} />
            <div className="o-foot o-foot-in">
              <button type="button" className="btn-ghost" onClick={() => setRejecting(false)}>Batal</button>
              <button type="button" className="btn-bad" disabled={!reason.trim() || busy === o.id} onClick={() => void reject()}>Tolak pesanan</button>
            </div>
          </div>
        </div>
      )}
    </>
  )
}

type Period = 'today' | 'yesterday' | 'week' | 'month' | 'lastmonth' | 'custom'
const PERIODS: [Period, string][] = [
  ['today', 'Hari ini'], ['yesterday', 'Kemarin'], ['week', '7 hari'], ['month', 'Bulan ini'], ['lastmonth', 'Bulan lalu'], ['custom', 'Pilih tanggal'],
]

// [first day, last day] in Jakarta, as YYYY-MM-DD.
function range(p: Period, now: number, from: string, to: string): [string, string] {
  const today = jktDate(now)
  const shift = (ymd: string, days: number) => jktDate(new Date(`${ymd}T12:00:00+07:00`).getTime() + days * 86_400_000)
  const [y, m] = today.split('-').map(Number)
  const first = (yy: number, mm: number) => `${yy}-${String(mm).padStart(2, '0')}-01`
  if (p === 'yesterday') return [shift(today, -1), shift(today, -1)]
  if (p === 'week') return [shift(today, -6), today]
  if (p === 'month') return [first(y, m), today]
  if (p === 'lastmonth') {
    const ly = m === 1 ? y - 1 : y
    const lm = m === 1 ? 12 : m - 1
    return [first(ly, lm), shift(first(y, m), -1)]
  }
  if (p === 'custom') return from <= to ? [from, to] : [to, from]
  return [today, today]
}

const csvCell = (v: string | number | null) => `"${String(v ?? '').replace(/"/g, '""')}"`

function exportCsv(rows: Order[], a: string, b: string) {
  const head = ['No. pesanan', 'Tanggal', 'Nama', 'Tipe', 'Bayar', 'Status', 'Masuk', 'Diterima', 'Siap', 'Selesai',
    'Menit terima-siap', 'Menit masuk-selesai', 'Item', 'Total', 'Diproses oleh', 'Alasan ditolak']
  const body = rows.map((o) => [
    o.code, jktDate(new Date(o.placed_at)), o.name, o.mode === 'dine' ? 'Makan di sini' : 'Bawa pulang',
    o.pay_method === 'qris' ? 'QRIS' : 'Kasir', STATUS[o.status], jktTime(o.placed_at), jktTime(o.accepted_at),
    jktTime(o.ready_at), jktTime(o.done_at), minutesBetween(o.accepted_at, o.ready_at), minutesBetween(o.placed_at, o.done_at),
    o.lines.map((l) => `${l.qty}x ${l.name_id}${l.extras_id.length ? ` (${l.extras_id.join('; ')})` : ''}`).join(' | '),
    o.total, o.accepted_by_name ?? o.rejected_by_name, o.reject_reason,
  ])
  const text = '\uFEFF' + [head, ...body].map((r) => r.map(csvCell).join(',')).join('\r\n')
  const url = URL.createObjectURL(new Blob([text], { type: 'text/csv;charset=utf-8' }))
  const link = document.createElement('a')
  link.href = url
  link.download = a === b ? `pesanan-nashty-${a}.csv` : `pesanan-nashty-${a}_${b}.csv`
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export function OrdersReport() {
  const { now } = useAdmin()
  const { orders: live } = useOrders()
  const today = jktDate(now)
  const [period, setPeriod] = useState<Period>('today')
  const [from, setFrom] = useState(today)
  const [to, setTo] = useState(today)
  const [rows, setRows] = useState<Order[] | null>(null)
  const [rowsFor, setRowsFor] = useState('')
  const [err, setErr] = useState('')
  const [a, b] = range(period, now, from, to)
  // Changes when an order arrives or moves on, so the report follows the live list without flashing.
  const liveKey = live.map((o) => o.id + o.status).join()

  useEffect(() => {
    let live = true
    void (async () => {
      const c = await db()
      const end = new Date(new Date(`${b}T12:00:00+07:00`).getTime() + 86_400_000)
      const { data, error } = await c
        .from('orders')
        .select('*')
        .gte('placed_at', dayStart(a))
        .lt('placed_at', dayStart(jktDate(end)))
        .order('placed_at', { ascending: true })
        .limit(5000)
      if (!live) return
      if (error) setErr('Laporan belum dapat dimuat. Periksa koneksi internet.')
      else {
        setErr('')
        setRows(data as Order[])
        setRowsFor(`${a}|${b}`)
      }
    })()
    return () => {
      live = false
    }
  }, [a, b, liveKey])

  const sum = useMemo(() => {
    const r = rows ?? []
    const paid = r.filter((o) => ['accepted', 'ready', 'done'].includes(o.status))
    const sales = paid.reduce((n, o) => n + o.total, 0)
    const cook = paid.map((o) => minutesBetween(o.accepted_at, o.ready_at)).filter((m): m is number => m != null)
    return {
      sales, count: paid.length, avg: paid.length ? Math.round(sales / paid.length) : 0,
      cook: cook.length ? Math.round(cook.reduce((n, m) => n + m, 0) / cook.length) : null,
      rejected: r.filter((o) => o.status === 'rejected').length,
      dine: paid.filter((o) => o.mode === 'dine').length, pickup: paid.filter((o) => o.mode === 'pickup').length,
    }
  }, [rows])

  return (
    <>
      <TopBar title="Pesanan" sub={jktLong(now)} />
      <OfflineBar />
      <div className="a-body">
        <div className="o-head"><Seg on="report" running={live.filter((o) => ACTIVE.includes(o.status)).length} /></div>
        <div className="o-pills">
          {PERIODS.map(([p, t]) => (
            <button key={p} type="button" className={period === p ? 'on' : ''} aria-pressed={period === p} onClick={() => setPeriod(p)}>{t}</button>
          ))}
        </div>
        {period === 'custom' && (
          <div className="o-dates">
            <label>Dari<input type="date" className="inp" value={from} max={today} onChange={(e) => setFrom(e.target.value || today)} /></label>
            <label>Sampai<input type="date" className="inp" value={to} max={today} onChange={(e) => setTo(e.target.value || today)} /></label>
          </div>
        )}
        <p className="hint o-range">{a === b ? a.split('-').reverse().join('/') : `${a.split('-').reverse().join('/')} - ${b.split('-').reverse().join('/')}`}</p>
        {err && <p className="err">{err}</p>}
        {rowsFor !== `${a}|${b}` && !err && <p className="hint">Memuat laporan...</p>}
        {rows && rowsFor === `${a}|${b}` && (
          <>
            <div className="o-kpis">
              <div className="w"><span>Penjualan (pesanan diterima)</span><b className="mono">{rupiah(sum.sales)}</b></div>
              <div><b className="mono">{sum.count}</b><span>Pesanan diterima</span></div>
              <div><b className="mono">{rupiah(sum.avg)}</b><span>Rata-rata per pesanan</span></div>
              <div><b className="mono">{sum.cook == null ? '-' : `${sum.cook} mnt`}</b><span>Rata-rata diterima sampai siap</span></div>
              <div><b className="mono">{sum.rejected}</b><span>Ditolak</span></div>
              <div><b className="mono">{sum.dine}</b><span>Makan di sini</span></div>
              <div><b className="mono">{sum.pickup}</b><span>Bawa pulang</span></div>
            </div>
            <h3 className="o-h">Per pesanan</h3>
            {rows.length === 0 ? (
              <p className="o-empty">Tidak ada pesanan pada periode ini.</p>
            ) : (
              <div className="o-tw">
                <table className="o-table">
                  <thead><tr><th>No.</th><th>Masuk</th><th>Terima</th><th>Siap</th><th>Total</th></tr></thead>
                  <tbody>
                    {[...rows].reverse().map((o) => (
                      <tr key={o.id}>
                        <td className="mono">{o.code}</td>
                        <td className="mono">{jktTime(o.placed_at)}</td>
                        <td className="mono">{jktTime(o.accepted_at)}</td>
                        <td className="mono">{jktTime(o.ready_at)}</td>
                        <td className={`mono${o.status === 'rejected' ? ' bad' : ''}`}>
                          {o.status === 'rejected' ? 'Ditolak' : WAITING.includes(o.status) ? STATUS[o.status] : o.total.toLocaleString('id-ID')}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            <button type="button" className="btn-fire btn-block o-export" disabled={rows.length === 0} onClick={() => exportCsv(rows, a, b)}>
              <IconDownload size={20} stroke={1.8} aria-hidden="true" />
              Export ke Excel (CSV)
            </button>
          </>
        )}
      </div>
      <Nav on="pesanan" />
    </>
  )
}
