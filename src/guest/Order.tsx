import { useEffect, useMemo, useRef, useState } from 'react'
import {
  IconArrowLeft, IconBrandWhatsapp, IconCheck, IconInfoCircle, IconMinus, IconPlus, IconQrcode, IconShoppingBag,
} from '@tabler/icons-react'
import { ONLINE_PAYMENT } from '../config'
import { rp } from '../lib/format'
import { T, type Strings } from '../lib/i18n'
import { pick } from '../lib/menu'
import {
  canOrder, lineKey, orderCode, PICKUP_MINUTES, priceLines, readyAt, rupiah, waLink, waMessage,
  type Mode, type Pay, type PlacedOrder,
} from '../lib/order'
import { readJSON, writeJSON } from '../lib/storage'
import type { Item, Lang } from '../lib/types'
import type { Cart } from './useCart'

const NAME_KEY = 'nashty-order-name'
const METHODS = ['QRIS', 'GoPay', 'OVO', 'DANA', 'Virtual Account'] as const

function Stepper({ qty, label, L, onLess, onMore }: { qty: number; label: string; L: Strings; onLess: () => void; onMore: () => void }) {
  return (
    <div className="step" role="group" aria-label={label}>
      <button type="button" className="step-b" aria-label={`${L.less}: ${label}`} onClick={onLess}>
        <IconMinus size={16} stroke={2.2} aria-hidden="true" />
      </button>
      <span className="step-n" aria-live="polite">{qty}</span>
      <button type="button" className="step-b on" aria-label={`${L.more}: ${label}`} onClick={onMore}>
        <IconPlus size={16} stroke={2.2} aria-hidden="true" />
      </button>
    </div>
  )
}

// "+ Tambah" under a dish, or a stepper once it is in the cart. Dishes with sizes get one button per size.
export function AddControl({ item, lang, cart }: { item: Item; lang: Lang; cart: Cart }) {
  const L = T[lang]
  if (!canOrder(item)) return null
  const name = pick(item, 'name', lang) || item.name_id
  if (item.sizes?.length) {
    const n = cart.qtyOf(item.id)
    return (
      <div className="addc">
        {n > 0 && <span className="addc-n">{n} {L.inCart}</span>}
        {item.sizes.map((s) => (
          <button key={s.label} type="button" className="add-btn" aria-label={`${L.add} ${name} ${s.label}`} onClick={() => cart.add(item.id, s.label)}>
            <IconPlus size={16} stroke={2.2} aria-hidden="true" />
            {s.label}
          </button>
        ))}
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
        <Stepper qty={qty} label={name} L={L} onLess={() => cart.change(key, -1)} onMore={() => cart.change(key, 1)} />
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
  const [minutes, setMinutes] = useState<number>(PICKUP_MINUTES[0])
  const [pay, setPay] = useState<Pay>('cashier')
  const [method, setMethod] = useState<string>(METHODS[0])
  const [order, setOrder] = useState<PlacedOrder | null>(null)
  const [sent, setSent] = useState(false)
  const headRef = useRef<HTMLHeadingElement>(null)
  const nameRef = useRef<HTMLInputElement>(null)

  const lines = useMemo(() => priceLines(cart.lines, items, lang, now), [cart.lines, items, lang, now])
  const count = lines.reduce((n, l) => n + l.qty, 0)
  const total = lines.reduce((n, l) => n + l.total, 0)
  const dropped = cart.lines.length > lines.length
  const onlinePay = ONLINE_PAYMENT !== 'off' ? pay : 'cashier'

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
    if (step === 'details') setStep('cart')
    else if (step === 'pay') setStep('details')
    else onClose()
  }

  const submit = () => {
    const n = name.trim().slice(0, 40)
    if (!n) {
      setNameErr(true)
      nameRef.current?.focus()
      return
    }
    writeJSON(NAME_KEY, n)
    setOrder({
      code: orderCode(), name: n, mode, minutes, ready: readyAt(minutes), pay: onlinePay, paidVia: null,
      lines, total, notes: notes.trim().slice(0, 300),
    })
    setSent(false)
    setStep(onlinePay === 'online' ? 'pay' : 'done')
  }

  const startOver = () => {
    cart.clear()
    setNotes('')
    setOrder(null)
    onClose()
  }

  const title = { cart: L.cart, details: L.checkout, pay: L.payOnlineTitle, done: L.oneMore }[step]
  const text = order ? waMessage(order) : ''

  return (
    <div className="co" role="dialog" aria-modal="true" aria-labelledby="co-title">
      <div className="co-top">
        <button type="button" className="co-back" aria-label={L.back} onClick={back}>
          <IconArrowLeft size={20} stroke={2} aria-hidden="true" />
        </button>
        <h2 className="co-title" id="co-title" tabIndex={-1} ref={headRef}>{title}</h2>
      </div>

      {step === 'cart' && (
        <>
          <div className="co-body">
            {lines.length === 0 && <p className="co-empty">{L.empty}</p>}
            {lines.map((l) => (
              <div className="co-line" key={l.key}>
                <div className="co-ln">
                  <b>{l.name}</b>
                  <span>{rp(l.unit)} · <em>{rp(l.total)}</em></span>
                </div>
                <Stepper qty={l.qty} label={l.name} L={L} onLess={() => cart.change(l.key, -1)} onMore={() => cart.change(l.key, 1)} />
              </div>
            ))}
            {dropped && (
              <p className="co-note">
                <IconInfoCircle size={18} stroke={1.8} aria-hidden="true" />
                {L.dropped}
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
            <div className="co-sum"><span>{L.total} · {count} item</span><b>{rupiah(total)}</b></div>
            <button type="button" className="btn-fire btn-block co-cta" disabled={count === 0} onClick={() => setStep('details')}>{L.next}</button>
          </div>
        </>
      )}

      {step === 'details' && (
        <>
          <div className="co-body">
            <label className="co-lbl" htmlFor="co-name">{L.name}</label>
            <input
              id="co-name" ref={nameRef} className={`co-in${nameErr ? ' err' : ''}`} type="text" autoComplete="given-name" maxLength={40}
              placeholder={L.namePh} value={name} aria-invalid={nameErr} aria-describedby="co-name-hint"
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
                  {PICKUP_MINUTES.map((m) => (
                    <button key={m} type="button" className={`co-opt${minutes === m ? ' on' : ''}`} aria-pressed={minutes === m} onClick={() => setMinutes(m)}>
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
                {([['cashier', L.payCashier, L.payCashierSub], ['online', L.payOnline, L.payOnlineSub]] as const)
                  .filter(([v]) => v === 'cashier' || ONLINE_PAYMENT !== 'off')
                  .map(([v, t, sub]) => (
                    <button key={v} type="button" className={`co-opt co-pay${onlinePay === v ? ' on' : ''}`} aria-pressed={onlinePay === v} onClick={() => setPay(v)}>
                      <span className="co-dot" aria-hidden="true" />
                      <span className="co-pt">
                        <b>{t}</b>
                        <span>{sub}</span>
                      </span>
                    </button>
                  ))}
              </div>
            </fieldset>
          </div>
          <div className="co-foot">
            <div className="co-sum">
              <span>{count} item · {mode === 'pickup' ? `± ${readyAt(minutes)}` : L.dine}</span>
              <b>{rupiah(total)}</b>
            </div>
            <button type="button" className="btn-fire btn-block co-cta" disabled={count === 0} onClick={submit}>
              {onlinePay === 'online' ? `${L.pay} ${rupiah(total)}` : L.toWa}
            </button>
          </div>
        </>
      )}

      {step === 'pay' && order && (
        <>
          <div className="co-body">
            <p className="co-demo">
              <IconInfoCircle size={18} stroke={1.8} aria-hidden="true" />
              {L.demo}
            </p>
            <div className="co-amt">
              <span>{L.total} · {order.code}</span>
              <b>{rupiah(order.total)}</b>
            </div>
            <div className="co-methods" role="group" aria-label={L.payTitle}>
              {METHODS.map((m) => (
                <button key={m} type="button" className={`co-m${method === m ? ' on' : ''}`} aria-pressed={method === m} onClick={() => setMethod(m)}>
                  {m}
                </button>
              ))}
            </div>
            {method === 'QRIS' ? (
              <div className="co-qr">
                <IconQrcode size={140} stroke={1.2} aria-hidden="true" />
                <span>{L.qrisHint}</span>
              </div>
            ) : (
              <p className="co-box">{method === 'Virtual Account' ? L.vaHint : `${L.confirmIn} ${method}.`}</p>
            )}
            <p className="co-hint">{L.gatewayNote}</p>
          </div>
          <div className="co-foot">
            <button type="button" className="btn-fire btn-block co-cta" onClick={() => { setOrder({ ...order, paidVia: method }); setStep('done') }}>
              {L.paidSim}
            </button>
          </div>
        </>
      )}

      {step === 'done' && order && (
        <>
          <div className="co-body">
            <div className="co-ok">
              <span className="co-okic"><IconCheck size={30} stroke={2.4} aria-hidden="true" /></span>
              <p>{L.oneMoreSub}</p>
            </div>
            <div className="co-grid">
              <div className="co-kv"><span>{L.calledAs}</span><b className="co-call">{order.name}</b></div>
              <div className="co-kv"><span>{order.mode === 'pickup' ? L.readyAt : L.dine}</span><b className="mono">{order.mode === 'pickup' ? `± ${order.ready}` : L.asap}</b></div>
            </div>
            <p className={`co-paid${order.paidVia ? ' ok' : ''}`}>
              {order.paidVia ? `${L.paidVia} ${order.paidVia}` : `${L.unpaid} · ${rupiah(order.total)}`}
            </p>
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
