import { useEffect, useMemo, useRef, useState } from 'react'
import {
  IconArrowLeft, IconArrowRight, IconBrandWhatsapp, IconDownload, IconInfoCircle, IconMinus, IconPlus, IconShoppingBag, IconTrash,
} from '@tabler/icons-react'
import { LINKS, QRIS_PAYLOAD } from '../config'
import { rp } from '../lib/format'
import { T, type Strings } from '../lib/i18n'
import { pick } from '../lib/menu'
import { qrisWithAmount } from '../lib/qris'
import {
  canOrder, lineKey, MAX_QTY, needsChoice, orderWindow, pickupSlots, priceLines, readyAt, rupiah, waLink, waMessage,
  type Mode, type Pay, type PlacedOrder,
} from '../lib/order'
import { claimPaid, OrderError, placeOrder } from '../lib/guestApi'
import { readJSON, writeJSON } from '../lib/storage'
import type { Item, Lang } from '../lib/types'
import type { Cart } from './useCart'

const NAME_KEY = 'nashty-order-name'

// Draws the QRIS as a PNG (white margin, amount underneath) so the guest can save it and scan it from their gallery.
// The QR library is loaded only when someone pays online, to keep the menu itself light.
function useQrPng(payload: string | null, caption: string): string | null {
  const [url, setUrl] = useState<string | null>(null)
  useEffect(() => {
    let live = true
    setUrl(null)
    if (!payload) return
    import('qrcode-generator')
      .then(({ default: qrcode }) => {
        const qr = qrcode(0, 'M')
        qr.addData(payload)
        qr.make()
        const n = qr.getModuleCount()
        const cell = 8
        const pad = 32
        const size = n * cell + pad * 2
        const canvas = document.createElement('canvas')
        canvas.width = size
        canvas.height = size + 40
        const g = canvas.getContext('2d')
        if (!g) return
        g.fillStyle = '#fff'
        g.fillRect(0, 0, canvas.width, canvas.height)
        g.fillStyle = '#000'
        for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (qr.isDark(r, c)) g.fillRect(pad + c * cell, pad + r * cell, cell, cell)
        g.font = '600 22px "DM Sans", system-ui, sans-serif'
        g.textAlign = 'center'
        g.fillText(caption, size / 2, size + 14)
        if (live) setUrl(canvas.toDataURL('image/png'))
      })
      .catch(() => undefined)
    return () => {
      live = false
    }
  }, [payload, caption])
  return url
}

export function Stepper({ qty, label, L, full = false, onLess, onMore }: {
  qty: number; label: string; L: Strings; full?: boolean; onLess: () => void; onMore: () => void
}) {
  return (
    <div className="step" role="group" aria-label={label}>
      <button type="button" className="step-b" aria-label={`${L.less}: ${label}`} onClick={onLess}>
        <IconMinus size={16} stroke={2.2} aria-hidden="true" />
      </button>
      <span className="step-n" aria-live="polite">{qty}</span>
      <button type="button" className="step-b on" aria-label={`${L.more}: ${label}`} disabled={full} onClick={onMore}>
        <IconPlus size={16} stroke={2.2} aria-hidden="true" />
      </button>
    </div>
  )
}

// "+ Tambah" under a dish, or a stepper once it is in the cart. Dishes with sizes or options open the
// options screen instead, and every choice becomes its own cart row.
export function AddControl({ item, lang, cart, onChoose }: { item: Item; lang: Lang; cart: Cart; onChoose: (item: Item) => void }) {
  const L = T[lang]
  if (!canOrder(item)) return null
  const name = pick(item, 'name', lang) || item.name_id
  if (needsChoice(item)) {
    const n = cart.qtyOf(item.id)
    return (
      <div className="addc">
        {n > 0 && <span className="addc-n">{n} {L.inCart}</span>}
        <button type="button" className="add-btn" aria-label={`${L.add} ${name}`} aria-haspopup="dialog" onClick={() => onChoose(item)}>
          <IconPlus size={16} stroke={2.2} aria-hidden="true" />
          {L.add}
        </button>
      </div>
    )
  }
  const key = lineKey(item.id, null)
  const qty = cart.lines.find((l) => l.key === key)?.qty ?? 0
  return (
    <div className="addc">
      {qty === 0 ? (
        <button type="button" className="add-btn" aria-label={`${L.add} ${name}`} onClick={() => cart.add(item.id, null)}>
          <IconPlus size={16} stroke={2.2} aria-hidden="true" />
          {L.add}
        </button>
      ) : (
        <Stepper qty={qty} label={name} L={L} full={cart.qtyOf(item.id) >= MAX_QTY} onLess={() => cart.change(key, -1)} onMore={() => cart.change(key, 1)} />
      )}
    </div>
  )
}

export function CartBar({ cart, items, lang, now, onOpen }: { cart: Cart; items: Map<string, Item>; lang: Lang; now: number; onOpen: () => void }) {
  const L = T[lang]
  const lines = useMemo(() => priceLines(cart.lines, items, lang, now), [cart.lines, items, lang, now])
  const count = lines.reduce((n, l) => n + l.qty, 0)
  if (count === 0) return null
  const total = lines.reduce((n, l) => n + l.total, 0)
  return (
    <>
      <div className="cart-space" aria-hidden="true" />
      <div className="cart-bar">
        <button type="button" className="cart-btn" onClick={onOpen}>
          <span className="cart-l">
            <IconShoppingBag size={20} stroke={2} aria-hidden="true" />
            {L.viewCart} · {count} item
          </span>
          <span className="cart-t">{rp(total)}</span>
        </button>
      </div>
    </>
  )
}

type Step = 'cart' | 'details' | 'pay' | 'done'

export function OrderSheet({ cart, items, lang, now, onClose }: { cart: Cart; items: Map<string, Item>; lang: Lang; now: number; onClose: () => void }) {
  const L = T[lang]
  const [step, setStep] = useState<Step>('cart')
  const [notes, setNotes] = useState('')
  const [name, setName] = useState(() => readJSON<string>(NAME_KEY) ?? '')
  const [nameErr, setNameErr] = useState(false)
  const [mode, setMode] = useState<Mode>('pickup')
  const [minutes, setMinutes] = useState(30)
  const [payPick, setPayPick] = useState<Pay>('qris')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const [plainQr, setPlainQr] = useState(false)
  const [order, setOrder] = useState<PlacedOrder | null>(null)
  const [sent, setSent] = useState(false)
  // Emptying the cart takes two taps, so a stray tap doesn't lose the order.
  const [sure, setSure] = useState(false)
  const headRef = useRef<HTMLHeadingElement>(null)
  const nameRef = useRef<HTMLInputElement>(null)

  const lines = useMemo(() => priceLines(cart.lines, items, lang, now), [cart.lines, items, lang, now])
  const count = lines.reduce((n, l) => n + l.qty, 0)
  const total = lines.reduce((n, l) => n + l.total, 0)
  const dropped = cart.lines.length > lines.length
  const win = orderWindow(now)
  const slots = pickupSlots(now)
  const pickMin = slots.includes(minutes) ? minutes : slots[0] ?? minutes
  const atMax = lines.some((l) => cart.qtyOf(l.itemId) >= MAX_QTY)
  // Paying at the cashier is for dine-in only; take away always pays by QRIS first.
  const pay: Pay = mode === 'dine' ? payPick : 'qris'
  const failed = (e: unknown) => setErr(e instanceof OrderError && e.serverMsg ? e.serverMsg : L.orderNet)

  useEffect(() => {
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.body.style.overflow = prev
    }
  }, [])

  useEffect(() => {
    headRef.current?.focus()
  }, [step])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  const back = () => {
    setErr(null)
    if (step === 'details') setStep('cart')
    else if (step === 'pay') setStep('details')
    else onClose()
  }

  const submit = async () => {
    if (busy) return
    const n = name.trim().slice(0, 40)
    if (!n) {
      setNameErr(true)
      nameRef.current?.focus()
      return
    }
    writeJSON(NAME_KEY, n)
    // The page may have stayed open past the last order time.
    if (!orderWindow().open) {
      setStep('cart')
      return
    }
    const note = notes.trim().slice(0, 300)
    setBusy(true)
    setErr(null)
    try {
      const placed = await placeOrder({
        name: n, mode, minutes: mode === 'pickup' ? pickMin : null, pay, notes: note,
        lines: lines.map((l) => ({ item_id: l.itemId, size: l.size, mods: l.mods, qty: l.qty })),
      })
      setOrder({
        token: placed.token, code: placed.code, name: n, mode, minutes: pickMin, ready: readyAt(pickMin), pay,
        lines: placed.lines, total: placed.total, notes: note,
      })
      setSent(false)
      setStep(pay === 'qris' ? 'pay' : 'done')
    } catch (e) {
      failed(e)
    } finally {
      setBusy(false)
    }
  }

  // QRIS: the guest says it is paid. The order now reaches the cashier and gets its number.
  const claim = async () => {
    if (!order || busy) return
    setBusy(true)
    setErr(null)
    try {
      const code = await claimPaid(order.token)
      setOrder({ ...order, code })
      setStep('done')
    } catch (e) {
      failed(e)
    } finally {
      setBusy(false)
    }
  }

  const startOver = () => {
    cart.clear()
    setNotes('')
    setOrder(null)
    onClose()
  }

  const title = { cart: L.cart, details: L.checkout, pay: L.payOnlineTitle, done: L.oneMore }[step]
  const text = order ? waMessage(order) : ''
  const qrPayload = step === 'pay' && order ? (plainQr ? QRIS_PAYLOAD : qrisWithAmount(QRIS_PAYLOAD, order.total)) : null
  const qrUrl = useQrPng(qrPayload, order ? `NASHTY${plainQr ? '' : ` · ${rupiah(order.total)}`}` : '')

  return (
    <div className="co" role="dialog" aria-modal="true" aria-labelledby="co-title">
      <div className="co-top">
        <button type="button" className="co-back" aria-label={L.back} onClick={back}>
          <IconArrowLeft size={20} stroke={2} aria-hidden="true" />
        </button>
        <h2 className="co-title" id="co-title" tabIndex={-1} ref={headRef}>{title}</h2>
        {step === 'cart' && lines.length > 0 && (
          <button
            type="button" className={`co-clear${sure ? ' sure' : ''}`}
            onClick={() => (sure ? (cart.clear(), setSure(false)) : setSure(true))} onBlur={() => setSure(false)}
          >
            <IconTrash size={16} stroke={1.8} aria-hidden="true" />
            {sure ? L.clearSure : L.clearCart}
          </button>
        )}
      </div>

      {step === 'cart' && (
        <>
          <div className="co-body">
            {lines.length === 0 && <p className="co-empty">{L.empty}</p>}
            {lines.map((l) => (
              <div className="co-line" key={l.key}>
                <div className="co-ln">
                  <b>{l.name}</b>
                  {l.extras.length > 0 && (
                    <ul className="co-ex">
                      {l.extras.map((e) => (
                        <li key={e}>{e}</li>
                      ))}
                    </ul>
                  )}
                  <span>{rp(l.unit)} · <em>{rp(l.total)}</em></span>
                </div>
                <Stepper qty={l.qty} label={l.name} L={L} full={cart.qtyOf(l.itemId) >= MAX_QTY} onLess={() => cart.change(l.key, -1)} onMore={() => cart.change(l.key, 1)} />
              </div>
            ))}
            {dropped && (
              <p className="co-note">
                <IconInfoCircle size={18} stroke={1.8} aria-hidden="true" />
                {L.dropped}
              </p>
            )}
            {atMax && (
              <p className="co-note">
                <IconInfoCircle size={18} stroke={1.8} aria-hidden="true" />
                <span>{L.maxQty} <a className="co-link" href={LINKS.whatsapp} target="_blank" rel="noopener noreferrer">{L.chatUs}</a></span>
              </p>
            )}
            <button type="button" className="co-more" onClick={onClose}>{L.addMore}</button>
            {lines.length > 0 && (
              <>
                <label className="co-lbl" htmlFor="co-notes">
                  {L.notes} <span>{L.optional}</span>
                </label>
                <textarea id="co-notes" className="co-in co-ta" maxLength={300} placeholder={L.notesPh} value={notes} onChange={(e) => setNotes(e.target.value)} />
              </>
            )}
          </div>
          <div className="co-foot">
            {!win.open && <p className="co-hint co-center err">{L.closedNow} {L.orderHours} {win.from} - {win.to}.</p>}
            <div className="co-sum"><span>{L.total} · {count} item</span><b>{rupiah(total)}</b></div>
            <button type="button" className="btn-fire btn-block co-cta" disabled={count === 0 || !win.open} onClick={() => setStep('details')}>{L.next}</button>
          </div>
        </>
      )}

      {step === 'details' && (
        <>
          <div className="co-body">
            <label className="co-lbl" htmlFor="co-name">{L.name}</label>
            <input
              id="co-name" ref={nameRef} className={`co-in${nameErr ? ' err' : ''}`} type="text" autoComplete="given-name" maxLength={40}
              value={name} aria-invalid={nameErr} aria-describedby="co-name-hint"
              onChange={(e) => { setName(e.target.value); setNameErr(false) }}
            />
            <p className={`co-hint${nameErr ? ' err' : ''}`} id="co-name-hint">{nameErr ? L.nameErr : L.nameHint}</p>

            <fieldset className="co-fs">
              <legend className="co-lbl">{L.where}</legend>
              <div className="co-grid">
                {([['dine', L.dine, L.dineSub], ['pickup', L.pickup, L.pickupSub]] as const).map(([v, t, sub]) => (
                  <button key={v} type="button" className={`co-opt${mode === v ? ' on' : ''}`} aria-pressed={mode === v} onClick={() => setMode(v)}>
                    <b>{t}</b>
                    <span>{sub}</span>
                  </button>
                ))}
              </div>
            </fieldset>

            {mode === 'pickup' && (
              <fieldset className="co-fs">
                <legend className="co-lbl">{L.readyIn}</legend>
                <div className="co-grid">
                  {slots.map((m) => (
                    <button key={m} type="button" className={`co-opt${pickMin === m ? ' on' : ''}`} aria-pressed={pickMin === m} onClick={() => setMinutes(m)}>
                      <b>{m} {L.minutes}</b>
                      <span className="mono">± {readyAt(m)}</span>
                    </button>
                  ))}
                </div>
              </fieldset>
            )}

            <fieldset className="co-fs">
              <legend className="co-lbl">{L.payTitle}</legend>
              <div className="co-list">
                <button type="button" className={`co-opt co-pay${pay === 'qris' ? ' on' : ''}`} aria-pressed={pay === 'qris'} onClick={() => setPayPick('qris')}>
                  <span className="co-dot" aria-hidden="true" />
                  <span className="co-pt">
                    <b>{L.payOnline}</b>
                    <span>{L.payOnlineSub}</span>
                  </span>
                </button>
                {mode === 'dine' && (
                  <button type="button" className={`co-opt co-pay${pay === 'cashier' ? ' on' : ''}`} aria-pressed={pay === 'cashier'} onClick={() => setPayPick('cashier')}>
                    <span className="co-dot" aria-hidden="true" />
                    <span className="co-pt">
                      <b>{L.payCashier}</b>
                      <span>{L.payCashierSub}</span>
                    </span>
                  </button>
                )}
                <button type="button" className="co-opt co-pay co-soon" disabled>
                  <span className="co-dot" aria-hidden="true" />
                  <span className="co-pt">
                    <b>{L.payLink}</b>
                    <span>{L.payLinkSub}</span>
                  </span>
                  <em className="co-badge">{L.soon}</em>
                </button>
              </div>
            </fieldset>
            <p className="co-note">
              <IconInfoCircle size={18} stroke={1.8} aria-hidden="true" />
              {L.payFirst}
            </p>
          </div>
          <div className="co-foot">
            <div className="co-sum">
              <span>{count} item · {mode === 'pickup' ? `± ${readyAt(pickMin)}` : L.dine}</span>
              <b>{rupiah(total)}</b>
            </div>
            {err && <p className="co-hint co-center err" role="alert">{err}</p>}
            <button type="button" className="btn-fire btn-block co-cta" disabled={count === 0 || busy} onClick={submit}>
              {busy ? L.sending : pay === 'qris' ? `${L.pay} ${rupiah(total)}` : L.placeOrder}
            </button>
          </div>
        </>
      )}

      {step === 'pay' && order && (
        <>
          <div className="co-body">
            <div className="co-amt">
              <span>{L.total}</span>
              <b>{rupiah(order.total)}</b>
            </div>
            <div className="co-qr">
              {qrUrl ? (
                <img src={qrUrl} alt={`QRIS Nashty ${plainQr ? '' : rupiah(order.total)}`} width={240} height={265} />
              ) : (
                <span className="co-qrph">{L.qrLoading}</span>
              )}
              <span>{plainQr ? `${L.qrPlain} ${rupiah(order.total)}` : L.qrAmount}</span>
            </div>
            {qrUrl && (
              <a className="btn-ghost btn-block" href={qrUrl} download="QRIS-Nashty.png">
                <IconDownload size={20} stroke={1.8} aria-hidden="true" />
                {L.saveQr}
              </a>
            )}
            <ol className="co-steps">
              {L.qrSteps.map((t) => (
                <li key={t}>{t}</li>
              ))}
            </ol>
            <p className="co-hint">
              {L.qrNoAmount}{' '}
              <button type="button" className="co-link" onClick={() => setPlainQr((v) => !v)}>
                {plainQr ? L.qrUseAmount : L.qrUsePlain}
              </button>
            </p>
          </div>
          <div className="co-foot">
            {err && <p className="co-hint co-center err" role="alert">{err}</p>}
            <button type="button" className="btn-fire btn-block co-cta" disabled={busy} onClick={claim}>
              {busy ? L.sending : L.iPaid}
            </button>
          </div>
        </>
      )}

      {step === 'done' && order && (
        <>
          <div className="co-body">
            <div className="co-ticket">
              <span>{L.ticket}</span>
              <b className="mono">{order.code}</b>
              <span>{L.ticketSub}</span>
            </div>
            <div className="co-ok">
              <p>{L.oneMoreSub}</p>
            </div>
            <div className="co-grid">
              <div className="co-kv"><span>{L.calledAs}</span><b className="co-call">{order.name}</b></div>
              <div className="co-kv"><span>{order.mode === 'pickup' ? L.readyAt : L.dine}</span><b className="mono">{order.mode === 'pickup' ? `± ${order.ready}` : L.asap}</b></div>
            </div>
            {order.pay === 'qris' ? (
              <>
                <p className="co-paid ok">{L.paidVia}</p>
                <p className="co-hint co-center">{L.proof}</p>
              </>
            ) : (
              <p className="co-paid">{L.unpaidNote} · {rupiah(order.total)}</p>
            )}
            <a className="co-rc" href={`/struk/?t=${order.token}`} target="_blank" rel="noopener noreferrer">
              {L.viewReceipt}
              <IconArrowRight size={18} stroke={2} aria-hidden="true" />
            </a>
            <p className="co-lbl">{L.waPreview}</p>
            <div className="co-wa">{text}</div>
          </div>
          <div className="co-foot">
            <a className="co-wabtn" href={waLink(text)} target="_blank" rel="noopener noreferrer" onClick={() => setSent(true)}>
              <IconBrandWhatsapp size={22} stroke={2} aria-hidden="true" />
              {L.sendWa}
            </a>
            {sent && <p className="co-hint co-center">{L.sentQ}</p>}
            <button type="button" className="btn-ghost btn-block" onClick={startOver}>{L.newOrder}</button>
          </div>
        </>
      )}
    </div>
  )
}
