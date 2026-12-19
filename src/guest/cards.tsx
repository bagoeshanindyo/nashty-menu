import { useState, type ReactNode } from 'react'
import { IconChevronDown, IconClock, IconFlame, IconFlameFilled, IconStar, IconX } from '@tabler/icons-react'
import { rp, savePct } from '../lib/format'
import { T } from '../lib/i18n'
import { pick, promoLive, tagLabel } from '../lib/menu'
import type { Item, Lang, Merch } from '../lib/types'

export function Photo({ url, alt, icon = 26, className = 'thumb' }: { url: string | null; alt: string; icon?: number; className?: string }) {
  const [failed, setFailed] = useState<string | null>(null)
  const show = url && failed !== url
  return (
    <div className={className}>
      {show ? (
        <img src={url} alt={alt} loading="lazy" decoding="async" onError={() => setFailed(url)} />
      ) : (
        <IconFlame size={icon} stroke={1.6} aria-hidden="true" />
      )}
    </div>
  )
}

// Level 1 = no flames, level 3 = two flames.
export function Flames({ level, size = 17 }: { level: number; size?: number }) {
  return (
    <span className="heat" aria-hidden="true">
      {[1, 2].map((i) =>
        i < level ? <IconFlameFilled key={i} size={size} /> : <IconFlame key={i} size={size} stroke={1.6} className="off" />,
      )}
    </span>
  )
}

export function PriceRow({ item, lang, now }: { item: Pick<Item, 'price' | 'sizes' | 'price_note' | 'promo_active' | 'promo_price' | 'promo_starts_at' | 'promo_ends_at'>; lang: Lang; now: number }) {
  const L = T[lang]
  if (item.sizes && item.sizes.length) {
    return (
      <div className="pr">
        {item.sizes.map((s) => (
          <span className="sz" key={s.label}>
            <span className="pn">{s.label}</span>
            <span className="price">{rp(s.price)}</span>
          </span>
        ))}
      </div>
    )
  }
  if (promoLive(item, now) && item.promo_price != null) {
    return (
      <div className="pr">
        <span className="old">
          <span className="sr">{lang === 'id' ? 'Harga normal' : 'Normal price'} </span>
          {rp(item.price)}
        </span>
        <span className="promo">{rp(item.promo_price)}</span>
        <span className="save">
          {L.save} {savePct(item.price, item.promo_price)}%
        </span>
      </div>
    )
  }
  return (
    <div className="pr">
      <span className="price">{rp(item.price)}</span>
      {item.price_note && <span className="pn">{item.price_note}</span>}
    </div>
  )
}

function cardTags(item: Item, lang: Lang, now: number): string[] {
  const promo = promoLive(item, now) && item.promo_label ? [item.promo_label] : []
  return [...promo, ...item.tags.map((t) => tagLabel(t, lang))].slice(0, 2)
}

function heatText(item: Item): { lv: number; text: string } | null {
  const a = item.heat_min ?? item.heat_max
  const b = item.heat_max ?? item.heat_min
  if (a == null || b == null) return null
  return { lv: b, text: a === b ? `Level ${a}` : `Level ${a}-${b}` }
}

export function DishCard({ item, lang, now, open, onToggle, addable }: { item: Item; lang: Lang; now: number; open?: boolean; onToggle?: () => void; addable?: boolean }) {
  const L = T[lang]
  const so = !item.available
  const name = pick(item, 'name', lang) || item.name_id
  const desc = pick(item, 'desc', lang)
  const tags = so ? [L.sold] : cardTags(item, lang, now)
  const heat = heatText(item)
  const time = pick(item, 'time_note', lang)
  const placeholder = desc?.startsWith('[')
  return (
    <article
      className={`card${item.featured ? ' featured' : ''}${so ? ' so' : ''}${open ? ' open' : ''}${addable ? ' has-add' : ''}`}
      role="button"
      tabIndex={0}
      aria-expanded={!!open}
      aria-label={`${name}, ${open ? L.close : L.open}`}
      onClick={onToggle}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault()
          onToggle?.()
        }
      }}
    >
      <Photo url={item.image_url} alt={name} icon={open || item.featured ? 44 : 26} />
      <div className="cb">
        {tags.length > 0 && (
          <div className="tags">
            {tags.map((t) => (
              <span key={t} className={`tag${so ? ' so' : ''}`}>
                {t}
              </span>
            ))}
          </div>
        )}
        <h3 className="dn">{name}</h3>
        <PriceRow item={item} lang={lang} now={now} />
      </div>
      {desc && <p className={`dd${placeholder ? ' ph' : ''}`}>{desc}</p>}
      {time && (
        <div className="meta">
          <IconClock size={18} stroke={1.6} aria-hidden="true" />
          {time}
        </div>
      )}
      {heat && (
        <div className="meta">
          <Flames level={heat.lv} />
          <span style={{ color: 'var(--mu)' }}>{heat.text}</span>
        </div>
      )}
      {so && (
        <div className="so-line">
          <IconX size={16} stroke={1.6} aria-hidden="true" />
          {L.soldLine}
        </div>
      )}
      <span className="more" aria-hidden="true">
        <IconChevronDown size={18} stroke={1.6} />
      </span>
    </article>
  )
}

export function HeroCard({ item, lang, now, action }: { item: Item; lang: Lang; now: number; action?: ReactNode }) {
  const L = T[lang]
  const so = !item.available
  const name = pick(item, 'name', lang) || item.name_id
  const promo = promoLive(item, now) && item.promo_price != null ? item.promo_price : null
  const badge = so ? null : promo != null && item.promo_label ? item.promo_label : item.tags[0] ? tagLabel(item.tags[0], lang) : null
  return (
    <article className={`hero${so ? ' so' : ''}`}>
      <Photo url={item.image_url} alt={name} icon={44} />
      <div className="hb">
        <div className="tags">
          {so ? (
            <span className="tag so">{L.sold}</span>
          ) : (
            badge && (
              <span className="badge">
                <IconStar size={13} stroke={1.8} aria-hidden="true" />
                {badge}
              </span>
            )
          )}
        </div>
        <h3 className="dn">{name}</h3>
        {pick(item, 'options', lang) && <p className="opt">{pick(item, 'options', lang)}</p>}
        {pick(item, 'desc', lang) && <p className="dd">{pick(item, 'desc', lang)}</p>}
        {action}
      </div>
      <div className="hpr">
        {promo != null ? (
          <span className="hpr-promo">
            <span className="old">{rp(item.price)}</span>
            <span className="price">{rp(promo)}</span>
            <span className="save">
              {L.save} {savePct(item.price, promo)}%
            </span>
          </span>
        ) : (
          <span className="price">{rp(item.price)}</span>
        )}
        <span className="up">{so ? L.soldLine : pick(item, 'addon_note', lang)}</span>
      </div>
    </article>
  )
}

export function HighlightTile({ item, lang, now }: { item: Item; lang: Lang; now: number }) {
  const name = pick(item, 'name', lang) || item.name_id
  const promo = promoLive(item, now)
  const badge = item.highlight_badge || (promo ? item.promo_label || 'Promo' : null)
  return (
    <div className={`hl${item.available ? '' : ' so'}`}>
      <Photo url={item.image_url} alt={name} icon={30} />
      {badge && <span className="badge">{item.available ? tagLabel(badge, lang) : T[lang].sold}</span>}
      <h3 className="dn">{name}</h3>
      <PriceRow item={item} lang={lang} now={now} />
    </div>
  )
}

export function MerchCard({ m, lang, now }: { m: Merch; lang: Lang; now: number }) {
  const L = T[lang]
  const name = pick(m, 'name', lang) || m.name_id
  const promo = m.price != null && promoLive(m, now) && m.promo_price != null
  return (
    <div className={`mc${m.available ? '' : ' so'}`}>
      <Photo url={m.image_url} alt={name} />
      {!m.available && (
        <div className="tags">
          <span className="tag so">{L.sold}</span>
        </div>
      )}
      <h3 className="dn">{name}</h3>
      {m.price == null ? (
        <span className="pn">{L.ask}</span>
      ) : promo ? (
        <div className="pr">
          <span className="old">{rp(m.price)}</span>
          <span className="promo">{rp(m.promo_price!)}</span>
        </div>
      ) : (
        <span className="price">{rp(m.price)}</span>
      )}
      {m.price_note && <span className="pn">{m.price_note}</span>}
      {m.sizes && m.sizes.length > 0 && <span className="pn">{m.sizes.join(' / ')}</span>}
    </div>
  )
}
