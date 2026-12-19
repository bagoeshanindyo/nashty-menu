import { useEffect, useMemo, useRef, useState } from 'react'
import { IconArrowLeft } from '@tabler/icons-react'
import { rp } from '../lib/format'
import { T } from '../lib/i18n'
import { pick } from '../lib/menu'
import { LINKS } from '../config'
import { blocked, MAX_QTY, modsPrice, modsValid, unitPrice } from '../lib/order'
import type { Item, Lang, ModGroup } from '../lib/types'
import { Stepper } from './Order'
import type { Cart } from './useCart'

const txt = (o: { name_id: string; name_en: string }, lang: Lang) => (lang === 'en' ? o.name_en : o.name_id) || o.name_id
const sub = (o: { desc_id?: string; desc_en?: string }, lang: Lang) => (lang === 'en' ? o.desc_en : o.desc_id) || o.desc_id || ''

// The options screen, like GoFood: size, then each option group (heat level, sauce, add fries). "Add" stays
// disabled until every required group is chosen, and the price follows the picks.
export function OptionsSheet({ item, lang, now, cart, onClose }: { item: Item; lang: Lang; now: number; cart: Cart; onClose: () => void }) {
  const L = T[lang]
  const groups: ModGroup[] = useMemo(() => item.modifiers ?? [], [item.modifiers])
  const sizes = item.sizes ?? []
  const [size, setSize] = useState<string | null>(null)
  const [mods, setMods] = useState<string[]>([])
  const [qty, setQty] = useState(1)
  const headRef = useRef<HTMLHeadingElement>(null)
  const name = pick(item, 'name', lang) || item.name_id
  const desc = pick(item, 'desc', lang)

  useEffect(() => {
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    headRef.current?.focus()
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => {
      document.body.style.overflow = prev
      window.removeEventListener('keydown', onKey)
    }
  }, [onClose])

  const base = sizes.length ? (size ? unitPrice(item, size, now) : null) : unitPrice(item, null, now)
  const lowest = sizes.length ? Math.min(...sizes.map((s) => s.price)) : base ?? 0
  const unit = (base ?? lowest) + modsPrice(groups, mods)
  const missing = [
    ...(sizes.length && !size ? [L.size] : []),
    ...groups.filter((g) => mods.filter((k) => k.startsWith(`${g.id}.`)).length < g.min).map((g) => txt(g, lang)),
  ]
  const left = MAX_QTY - cart.qtyOf(item.id)
  const ready = left > 0 && qty <= left && missing.length === 0 && base != null && modsValid(groups, mods)

  // One choice per group: the new pick replaces the old. Several: stop at the maximum. A pick that clashes
  // with an earlier one (Wings with XL) removes the earlier one.
  const toggle = (g: ModGroup, key: string) => {
    setMods((cur) => {
      if (cur.includes(key)) return cur.filter((k) => k !== key)
      const mine = cur.filter((k) => k.startsWith(`${g.id}.`))
      if (g.max !== 1 && mine.length >= g.max) return cur
      const rest = g.max === 1 ? cur.filter((k) => !k.startsWith(`${g.id}.`)) : cur
      return [...rest.filter((k) => !blocked(groups, [key], k)), key]
    })
  }

  const add = () => {
    if (!ready) return
    // Picks are stored in group order so the same choices always make the same cart row.
    const ordered = groups.flatMap((g) => g.options.map((o) => `${g.id}.${o.id}`).filter((k) => mods.includes(k)))
    cart.add(item.id, sizes.length ? size : null, ordered, qty)
    onClose()
  }

  return (
    <div className="co" role="dialog" aria-modal="true" aria-labelledby="op-title">
      <div className="co-top">
        <button type="button" className="co-back" aria-label={L.back} onClick={onClose}>
          <IconArrowLeft size={20} stroke={2} aria-hidden="true" />
        </button>
        <h2 className="co-title" id="op-title" tabIndex={-1} ref={headRef}>{name}</h2>
      </div>
      <div className="co-body">
        {desc && <p className="op-desc">{desc}</p>}

        {sizes.length > 0 && (
          <fieldset className="co-fs">
            <legend className="op-lg">
              <b>{L.size}</b>
              <span className="op-tag req">{L.required} · {L.pickOne}</span>
            </legend>
            <div className="co-list">
              {sizes.map((s) => (
                <button key={s.label} type="button" className={`co-opt co-pay op-o${size === s.label ? ' on' : ''}`} aria-pressed={size === s.label} onClick={() => setSize(s.label)}>
                  <span className="co-dot" aria-hidden="true" />
                  <span className="co-pt">
                    <b>{s.label}</b>
                    {sub(s, lang) && <span>{sub(s, lang)}</span>}
                  </span>
                  <em className="op-p">{rp(s.price)}</em>
                </button>
              ))}
            </div>
          </fieldset>
        )}

        {groups.map((g) => {
          const n = mods.filter((k) => k.startsWith(`${g.id}.`)).length
          return (
            <fieldset className="co-fs" key={g.id}>
              <legend className="op-lg">
                <b>{txt(g, lang)}</b>
                <span className={`op-tag${g.min > 0 && n < g.min ? ' req' : ''}`}>
                  {g.min > 0 ? L.required : L.optionalTag} · {g.max === 1 ? L.pickOne : `${L.upTo} ${g.max}`}
                </span>
              </legend>
              <div className="co-list">
                {g.options.map((o) => {
                  const key = `${g.id}.${o.id}`
                  const on = mods.includes(key)
                  const off = !on && !!o.not_with?.some((k) => mods.includes(k))
                  return (
                    <button
                      key={o.id} type="button" className={`co-opt co-pay op-o${on ? ' on' : ''}${g.max > 1 ? ' op-multi' : ''}`}
                      aria-pressed={on} disabled={off} onClick={() => toggle(g, key)}
                    >
                      <span className="co-dot" aria-hidden="true" />
                      <span className="co-pt">
                        <b>{txt(o, lang)}</b>
                        {(off || sub(o, lang)) && <span>{off ? L.notWith : sub(o, lang)}</span>}
                      </span>
                      {o.price > 0 && <em className="op-p">+{rp(o.price)}</em>}
                    </button>
                  )
                })}
              </div>
            </fieldset>
          )
        })}
      </div>
      <div className="co-foot">
        {left <= 0 ? (
          <p className="co-hint co-center">
            {L.maxQty} <a className="co-link" href={LINKS.whatsapp} target="_blank" rel="noopener noreferrer">{L.chatUs}</a>
          </p>
        ) : (
          !ready && missing.length > 0 && <p className="co-hint co-center">{L.chooseFirst}: {missing.join(', ')}</p>
        )}
        <div className="op-foot">
          <Stepper qty={qty} label={`${L.qty} ${name}`} L={L} full={qty >= left} onLess={() => setQty((q) => Math.max(1, q - 1))} onMore={() => setQty((q) => Math.min(left, q + 1))} />
          <button type="button" className="btn-fire co-cta op-add" disabled={!ready} onClick={add}>
            <span>{L.toCart}</span>
            <span className="mono">{rp(unit * qty)}</span>
          </button>
        </div>
      </div>
    </div>
  )
}
