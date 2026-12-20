import { useEffect, useState } from 'react'
import { ADDRESS, LINKS, OUTLET } from '../config'
import { getReceipt, type Receipt as R } from '../lib/guestApi'
import { T } from '../lib/i18n'
import { rupiah } from '../lib/order'
import { readJSON } from '../lib/storage'
import type { Lang } from '../lib/types'

const jkt = (iso: string, opts: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat('id-ID', { timeZone: 'Asia/Jakarta', ...opts }).format(new Date(iso)).replace(':', '.')

// The guest's own receipt, opened from the link after ordering. It checks back every 15 seconds until the
// cashier has confirmed the payment.
export default function Receipt() {
  const lang: Lang = readJSON<Lang>('nashty-lang') === 'en' ? 'en' : 'id'
  const L = T[lang]
  const token = new URLSearchParams(window.location.search).get('t') ?? ''
  const [rc, setRc] = useState<R | null | undefined>(undefined)

  useEffect(() => {
    let live = true
    let timer = 0
    const load = async () => {
      try {
        const r = /^[0-9a-f-]{36}$/i.test(token) ? await getReceipt(token) : null
        if (!live) return
        setRc(r)
        if (r && (r.state === 'waiting' || r.state === 'unpaid')) timer = window.setTimeout(load, 15_000)
      } catch {
        if (live) timer = window.setTimeout(load, 15_000)
      }
    }
    load()
    return () => {
      live = false
      window.clearTimeout(timer)
    }
  }, [token])

  return (
    <main className="rc-page">
      {rc === undefined && <p className="rc-msg">{L.rcLoading}</p>}
      {rc === null && <p className="rc-msg">{L.rcNotFound}</p>}
      {rc && (
        <article className="rc">
          <h1>Nashty Hot Chicken</h1>
          <p className="rc-s">{OUTLET}<br />{ADDRESS}</p>
          <p className="rc-no mono">{rc.code}</p>
          <p className="rc-s">
            {jkt(rc.placed_at, { day: 'numeric', month: 'short', year: 'numeric' })} · {jkt(rc.placed_at, { hour: '2-digit', minute: '2-digit', hour12: false })}
            <br />
            {rc.name} · {rc.mode === 'dine' ? L.dine : L.pickup}
          </p>
          {rc.state === 'paid' && <p className="rc-paid">{L.rcPaid}</p>}
          {rc.state === 'waiting' && <p className="rc-wait">{L.rcWaiting}</p>}
          {rc.state === 'unpaid' && <p className="rc-wait">{L.rcUnpaid}</p>}
          {rc.state === 'rejected' && (
            <p className="rc-wait">
              {L.rcRejected} <a href={LINKS.whatsapp} target="_blank" rel="noopener noreferrer">WhatsApp</a>
            </p>
          )}
          <hr />
          {rc.lines.map((l, i) => (
            <div className="rc-line" key={i}>
              <div>
                <b>{l.qty}x {lang === 'en' ? l.name_en : l.name_id}</b>
                {(lang === 'en' ? l.extras_en : l.extras_id).length > 0 && (
                  <span>{(lang === 'en' ? l.extras_en : l.extras_id).map((e) => e.split(': ').slice(1).join(': ')).join(' · ')}</span>
                )}
              </div>
              <em className="mono">{l.total.toLocaleString('id-ID')}</em>
            </div>
          ))}
          {rc.notes && <p className="rc-s rc-left">{L.notes}: {rc.notes}</p>}
          <hr />
          <div className="rc-tot"><span>{L.total}</span><b className="mono">{rupiah(rc.total)}</b></div>
          <p className="rc-s rc-left">
            {L.rcPay}: {rc.pay_method === 'qris' ? 'QRIS' : L.rcCashier}
            {rc.accepted_at && ` · ${L.rcConfirmed} ${jkt(rc.accepted_at, { hour: '2-digit', minute: '2-digit', hour12: false })}`}
          </p>
          <hr />
          <p className="rc-s">{L.rcThanks}</p>
        </article>
      )}
    </main>
  )
}
