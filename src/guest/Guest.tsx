import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  IconBrandInstagram, IconBrandWhatsapp, IconBuildingStore, IconClock, IconGift, IconLanguage, IconMapPin,
  IconSearch, IconWifiOff, IconX,
} from '@tabler/icons-react'
import { ADDRESS, HOURS, LINKS, OUTLET } from '../config'
import { fmtDate, fmtShort } from '../lib/format'
import { T } from '../lib/i18n'
import { buildGroups, categoryLive, highlights, itemShown, merchShown, pick } from '../lib/menu'
import { canOrder } from '../lib/order'
import { readJSON, writeJSON } from '../lib/storage'
import type { Category, Item, Lang, MenuData } from '../lib/types'
import { DishCard, Flames, HeroCard, HighlightTile, MerchCard } from './cards'
import { OptionsSheet } from './Options'
import { AddControl, CartBar, OrderSheet } from './Order'
import { useCart } from './useCart'
import { useMenu } from './useMenu'

const LANG_KEY = 'nashty-lang'

function matches(i: Item, q: string): boolean {
  if (!q) return true
  return [i.name_id, i.name_en, i.desc_id, i.desc_en, i.options_id].some((s) => s && s.toLowerCase().includes(q))
}

function HeatGuide({ lang }: { lang: Lang }) {
  const L = T[lang]
  return (
    <section className="sec" style={{ paddingTop: 24 }} aria-labelledby="heat-title">
      <div className="heat-sh">
        <h2 className="st" id="heat-title">{L.heat}</h2>
        <p className="ss">{L.heatSub}</p>
      </div>
      <div className="heat-guide">
        {L.levels.map((label, i) => (
          <div className={`hg-row${i === 0 ? ' safe' : ''}`} key={label}>
            <span className="hg-lv">{i + 1}</span>
            <Flames level={i + 1} size={14} />
            <span className="hg-t">{label}</span>
          </div>
        ))}
      </div>
    </section>
  )
}

const EMPTY: MenuData = {
  categories: [],
  items: [],
  merch: [],
  settings: { highlight_title_id: '', highlight_title_en: '' },
  merchSettings: { title_id: '', title_en: '', subtitle_id: '', subtitle_en: '' },
  version: null,
}

export default function Guest() {
  const menu = useMenu()
  const { offlineSince, now } = menu
  const loading = menu.data === null
  const data = menu.data ?? EMPTY
  const [lang, setLang] = useState<Lang>(() => (readJSON<Lang>(LANG_KEY) === 'en' ? 'en' : 'id'))
  const [query, setQuery] = useState('')
  const [open, setOpen] = useState<Set<string>>(() => new Set())
  const [active, setActive] = useState<string | null>(null)
  const topRef = useRef<HTMLDivElement>(null)
  const chipsRef = useRef<HTMLElement>(null)
  const L = T[lang]
  const q = query.trim().toLowerCase()
  const cart = useCart()
  const [sheet, setSheet] = useState(false)
  const [choosing, setChoosing] = useState<string | null>(null)

  useEffect(() => {
    document.documentElement.lang = lang
    writeJSON(LANG_KEY, lang)
  }, [lang])

  const view = useMemo(() => {
    const cats = data.categories.filter((c) => categoryLive(c, now)).sort((a, b) => a.sort_order - b.sort_order)
    const liveIds = new Set(cats.map((c) => c.id))
    const items = data.items.filter(itemShown).sort((a, b) => a.sort_order - b.sort_order)
    const byCat = new Map<string, Item[]>()
    for (const i of items) {
      if (!liveIds.has(i.category_id)) continue
      const list = byCat.get(i.category_id) ?? []
      list.push(i)
      byCat.set(i.category_id, list)
    }
    const withItems = cats.filter((c) => (byCat.get(c.id) ?? []).length > 0)
    const ordered = [...withItems.filter((c) => c.is_highlight), ...withItems.filter((c) => !c.is_highlight)]
    return {
      groups: buildGroups(ordered, lang),
      byCat,
      hl: highlights(items, liveIds),
      merch: data.merch.filter(merchShown).sort((a, b) => a.sort_order - b.sort_order),
    }
  }, [data, now, lang])

  // Only dishes the guest can see right now can be ordered or counted in the cart.
  const orderable = useMemo(() => new Map([...view.byCat.values()].flat().map((i) => [i.id, i])), [view])

  // The order and options screens are history entries, so the phone's back button closes them instead of
  // leaving the menu.
  useEffect(() => {
    if (window.history.state?.sheet || window.history.state?.choose) window.history.replaceState(null, '')
    const onPop = () => {
      setSheet(!!window.history.state?.sheet)
      setChoosing(typeof window.history.state?.choose === 'string' ? window.history.state.choose : null)
    }
    window.addEventListener('popstate', onPop)
    return () => window.removeEventListener('popstate', onPop)
  }, [])
  const openSheet = () => {
    window.history.pushState({ sheet: 1 }, '')
    setSheet(true)
  }
  const closeSheet = useCallback(() => {
    if (window.history.state?.sheet) window.history.back()
    else setSheet(false)
  }, [])
  const openChoose = useCallback((i: Item) => {
    window.history.pushState({ choose: i.id }, '')
    setChoosing(i.id)
  }, [])
  const closeChoose = useCallback(() => {
    if (window.history.state?.choose) window.history.back()
    else setChoosing(null)
  }, [])
  const choosingItem = choosing ? orderable.get(choosing) : undefined

  // Status bar colour follows the phone's light or dark setting, like the page itself.
  useEffect(() => {
    const mq = window.matchMedia('(prefers-color-scheme: light)')
    const meta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]')
    const apply = () => meta?.setAttribute('content', mq.matches ? '#F6F2EA' : '#1A1A1A')
    apply()
    mq.addEventListener('change', apply)
    return () => mq.removeEventListener('change', apply)
  }, [])

  const visibleGroups = useMemo(
    () =>
      view.groups
        .map((g) => ({ ...g, cats: g.cats.filter((c) => (view.byCat.get(c.id) ?? []).some((i) => matches(i, q))) }))
        .filter((g) => g.cats.length > 0),
    [view, q],
  )
  const heroKey = visibleGroups.find((g) => g.cats.some((c) => c.layout === 'hero'))?.key ?? null

  useEffect(() => {
    let frame = 0
    const onScroll = () => {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(() => {
        const offset = (topRef.current?.offsetHeight ?? 0) + 40
        let current: string | null = visibleGroups[0]?.key ?? null
        for (const g of visibleGroups) {
          const el = document.getElementById(`g-${g.key}`)
          if (el && el.getBoundingClientRect().top - offset <= 0) current = g.key
        }
        setActive(current)
      })
    }
    onScroll()
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => {
      cancelAnimationFrame(frame)
      window.removeEventListener('scroll', onScroll)
    }
  }, [visibleGroups])

  useEffect(() => {
    const chip = chipsRef.current?.querySelector<HTMLElement>('.chip.on')
    if (chip && chipsRef.current) chipsRef.current.scrollTo({ left: chip.offsetLeft - 16 })
  }, [active])

  const jump = (key: string) => {
    const el = document.getElementById(`g-${key}`)
    if (!el) return
    const top = el.getBoundingClientRect().top + window.scrollY - (topRef.current?.offsetHeight ?? 0) - 4
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    window.scrollTo({ top, behavior: reduce ? 'auto' : 'smooth' })
  }

  const toggle = (id: string) =>
    setOpen((s) => {
      const n = new Set(s)
      if (n.has(id)) n.delete(id)
      else n.add(id)
      return n
    })

  const list = (c: Category) => {
    const items = (view.byCat.get(c.id) ?? []).filter((i) => matches(i, q))
    if (c.layout === 'hero')
      return items.map((i) => <HeroCard key={i.id} item={i} lang={lang} now={now} action={<AddControl item={i} lang={lang} cart={cart} onChoose={openChoose} />} />)
    return (
      <div className="list">
        {items.map((i) => (
          <div className="card-wrap" key={i.id}>
            <DishCard item={i} lang={lang} now={now} open={open.has(i.id)} onToggle={() => toggle(i.id)} addable={canOrder(i)} />
            <AddControl item={i} lang={lang} cart={cart} onChoose={openChoose} />
          </div>
        ))}
      </div>
    )
  }

  const sectionHead = (c: Category) => (
    <div className="sh">
      {c.is_highlight && <div className="s-label">Promo</div>}
      <h2 className="st">{pick(c, 'name', lang)}</h2>
      {pick(c, 'subtitle', lang) && <p className="ss">{pick(c, 'subtitle', lang)}</p>}
    </div>
  )

  return (
    <div className="page">
      <div className="g-top" ref={topRef}>
        <header className="g-hd">
          <div className="logo">
            <img src="/icons/logo-96.webp" alt="Nashty" width={40} height={40} />
            <div className="brand">
              NASHTY<small>{OUTLET}</small>
            </div>
          </div>
          <div className="lang" role="group" aria-label={L.lang}>
            <IconLanguage size={18} stroke={1.6} className="ic" aria-hidden="true" />
            {(['id', 'en'] as const).map((l) => (
              <button key={l} className={lang === l ? 'on' : ''} aria-pressed={lang === l} onClick={() => setLang(l)}>
                {l.toUpperCase()}
              </button>
            ))}
          </div>
        </header>
        <nav className="chips" ref={chipsRef} aria-label="Kategori">
          {visibleGroups.map((g) => (
            <button key={g.key} className={`chip${active === g.key ? ' on' : ''}`} onClick={() => jump(g.key)}>
              {g.label}
            </button>
          ))}
        </nav>
      </div>

      <main className="g-body">
        <label className="search">
          <IconSearch size={20} stroke={1.6} aria-hidden="true" />
          <input type="search" placeholder={L.search} aria-label={L.search} value={query} onChange={(e) => setQuery(e.target.value)} />
          {query && (
            <button className="ib-clear" onClick={() => setQuery('')} aria-label={L.clear}>
              <IconX size={18} stroke={1.6} />
            </button>
          )}
        </label>

        {offlineSince !== null && (
          <div className="offline" role="status">
            <IconWifiOff size={18} stroke={1.6} className="ic" aria-hidden="true" />
            {L.saved}
            {offlineSince ? `, ${fmtShort(offlineSince, lang)}.` : '.'}
          </div>
        )}

        {!q && view.hl.length > 0 && (
          <section className="sec" style={{ paddingTop: 22 }} aria-labelledby="hl-title">
            <div className="sh">
              <div className="s-label">Highlight</div>
              <h2 className="st" id="hl-title">{pick(data.settings, 'highlight_title', lang)}</h2>
            </div>
            <div className="hl-grid">
              {view.hl.map((i) => (
                <HighlightTile key={i.id} item={i} lang={lang} now={now} />
              ))}
            </div>
          </section>
        )}

        {!q && !loading && heroKey === null && <HeatGuide lang={lang} />}

        {visibleGroups.map((g) => (
          <Fragment key={g.key}>
            {g.headed ? (
              <section className="sec" id={`g-${g.key}`}>
                <div className="sh">
                  <h2 className="st">{g.label}</h2>
                  {g.subtitle && <p className="ss">{g.subtitle}</p>}
                </div>
                {g.cats.map((c) => (
                  <section key={c.id} aria-label={pick(c, 'name', lang) ?? undefined}>
                    <div className="sub-sh">
                      <h3>{pick(c, 'name', lang)}</h3>
                      {pick(c, 'subtitle', lang) && <span>{pick(c, 'subtitle', lang)}</span>}
                    </div>
                    {list(c)}
                  </section>
                ))}
              </section>
            ) : (
              g.cats.map((c, idx) => (
                <section className={`sec${c.is_highlight ? ' sec-hl' : ''}`} id={idx === 0 ? `g-${g.key}` : undefined} key={c.id}>
                  {sectionHead(c)}
                  {list(c)}
                </section>
              ))
            )}
            {!q && g.key === heroKey && <HeatGuide lang={lang} />}
          </Fragment>
        ))}

        {loading && (
          <div className="empty" role="status">
            {L.loading}
          </div>
        )}

        {q && !loading && visibleGroups.length === 0 && <div className="empty">{L.none}</div>}

        {!q && view.merch.length > 0 && (
          <section className="sec" aria-labelledby="merch-title">
            <div className="sh">
              <h2 className="st" id="merch-title">{pick(data.merchSettings, 'title', lang)}</h2>
              <p className="ss">{pick(data.merchSettings, 'subtitle', lang)}</p>
            </div>
            <div className="merch-grid">
              {view.merch.map((m) => (
                <MerchCard key={m.id} m={m} lang={lang} now={now} />
              ))}
            </div>
            <div className="merch-note">
              <IconBuildingStore size={20} stroke={1.6} aria-hidden="true" />
              {L.merchNote}
            </div>
          </section>
        )}

        <div className="info" style={{ marginTop: 34 }}>
          <IconClock size={22} stroke={1.6} className="ic" aria-hidden="true" />
          <div>
            <b>{L.hours}</b>
            {HOURS[lang].map((h) => (
              <span key={h}>{h}</span>
            ))}
          </div>
        </div>
        <div className="info">
          <IconMapPin size={22} stroke={1.6} className="ic" aria-hidden="true" />
          <div>
            <b>Nashty Galaxy</b>
            <span>{ADDRESS}</span>
          </div>
        </div>
        <div className="btns">
          <div className="btns2">
            <a className="btn-ghost" href={LINKS.instagram} target="_blank" rel="noopener noreferrer">
              <IconBrandInstagram size={20} stroke={1.6} aria-hidden="true" />
              {L.ig}
            </a>
            <a className="btn-ghost" href={LINKS.whatsapp} target="_blank" rel="noopener noreferrer">
              <IconBrandWhatsapp size={20} stroke={1.6} aria-hidden="true" />
              {L.wa}
            </a>
          </div>
          <a className="btn-fire" href={LINKS.points} target="_blank" rel="noopener noreferrer">
            <IconGift size={20} stroke={1.6} aria-hidden="true" />
            {L.points}
          </a>
        </div>
        <footer className="gfoot">
          Nashty Hot Chicken, {OUTLET}
          {data.version && (
            <>
              <br />
              {L.updated} {fmtDate(data.version, lang)}
            </>
          )}
        </footer>
      </main>
      <CartBar cart={cart} items={orderable} lang={lang} now={now} onOpen={openSheet} />
      {sheet && <OrderSheet cart={cart} items={orderable} lang={lang} now={now} onClose={closeSheet} />}
      {choosingItem && <OptionsSheet key={choosingItem.id} item={choosingItem} lang={lang} now={now} cart={cart} onClose={closeChoose} />}
    </div>
  )
}
