import { useMemo, useState } from 'react'
import { IconArrowDown, IconArrowUp, IconCalendarTime, IconEye, IconLock, IconPlus, IconX } from '@tabler/icons-react'
import { MAX_HIGHLIGHTS } from '../config'
import { endsIn, fmtDateTime, fromLocalInput, rp, savePct, toLocalInput } from '../lib/format'
import { BADGE_CHOICES, promoLive } from '../lib/menu'
import type { Item, Settings } from '../lib/types'
import { DishCard, Photo } from '../guest/cards'
import { errText, patch } from './api'
import { Confirm, Err, Nav, OfflineBar, parsePrice, TopBar, useAdmin } from './ui'

function promoState(i: Item, now: number): string {
  if (i.promo_price == null) return 'Belum ada promo'
  if (!i.promo_active) return 'Draft, belum tayang'
  if (i.promo_ends_at && now >= new Date(i.promo_ends_at).getTime()) return 'Sudah berakhir, harga kembali normal'
  if (i.promo_starts_at && now < new Date(i.promo_starts_at).getTime()) return `Terjadwal mulai ${fmtDateTime(i.promo_starts_at)}`
  return i.promo_ends_at ? `Tayang, ${endsIn(i.promo_ends_at, now)}` : 'Tayang, tanpa batas waktu'
}

export default function Highlight() {
  const ctx = useAdmin()
  const { data, isOwner, now, toast, online } = ctx
  const live = useMemo(() => {
    const order = new Map(data.categories.map((c) => [c.id, c.sort_order]))
    return data.items
      .filter((i) => !i.deleted_at)
      .sort((a, b) => (order.get(a.category_id) ?? 0) - (order.get(b.category_id) ?? 0) || a.sort_order - b.sort_order)
  }, [data.items, data.categories])
  const hl = useMemo(() => live.filter((i) => i.is_highlight).sort((a, b) => a.highlight_order - b.highlight_order), [live])

  const [title, setTitle] = useState({ id: data.settings.highlight_title_id, en: data.settings.highlight_title_en })
  const [sel, setSel] = useState<string | null>(hl[0]?.id ?? null)
  const [custom, setCustom] = useState('')
  const [addId, setAddId] = useState('')
  const [busy, setBusy] = useState(false)
  const [hlErr, setHlErr] = useState('')

  const [promoId, setPromoId] = useState<string>(() => live.find((i) => i.promo_price != null)?.id ?? hl[0]?.id ?? live[0]?.id ?? '')
  const pItem = live.find((i) => i.id === promoId)
  const [pf, setPf] = useState(() => ({
    price: pItem?.promo_price ? String(pItem.promo_price) : '',
    start: toLocalInput(pItem?.promo_starts_at ?? null),
    end: toLocalInput(pItem?.promo_ends_at ?? null),
  }))
  const [pErr, setPErr] = useState('')
  const [askLow, setAskLow] = useState(false)

  const setItem = (saved: Item) => ctx.setData((d) => ({ ...d, items: d.items.map((i) => (i.id === saved.id ? saved : i)) }))

  const run = async (fn: () => Promise<void>, onErr: (s: string) => void) => {
    if (busy) return
    if (!online) return onErr('Offline. Coba lagi saat internet kembali.')
    setBusy(true)
    onErr('')
    try {
      await fn()
    } catch (e) {
      onErr(errText(e))
    } finally {
      setBusy(false)
    }
  }

  const saveTitle = () =>
    run(async () => {
      const old = data.settings
      const saved = await patch<Settings & { id: number }>('app_settings', 1, { highlight_title_id: title.id.trim() || 'Pilihan hari ini', highlight_title_en: title.en.trim() || title.id.trim() || "Today's picks" })
      ctx.setData((d) => ({ ...d, settings: saved }))
      toast({
        text: 'Judul Highlight tersimpan.',
        undo: async () => {
          const back = await patch<Settings & { id: number }>('app_settings', 1, { highlight_title_id: old.highlight_title_id, highlight_title_en: old.highlight_title_en })
          ctx.setData((d) => ({ ...d, settings: back }))
          setTitle({ id: back.highlight_title_id, en: back.highlight_title_en })
        },
      })
    }, setHlErr)

  const move = (k: number, dir: -1 | 1) =>
    run(async () => {
      const a = hl[k]
      const b = hl[k + dir]
      const [sa, sb] = await Promise.all([patch<Item>('menu_items', a.id, { highlight_order: k + dir }), patch<Item>('menu_items', b.id, { highlight_order: k })])
      setItem(sa)
      setItem(sb)
    }, setHlErr)

  const add = () =>
    run(async () => {
      if (!addId) throw new Error('Pilih menunya dulu.')
      const saved = await patch<Item>('menu_items', addId, { is_highlight: true, highlight_order: hl.length, highlight_badge: 'Promo' })
      setItem(saved)
      setSel(saved.id)
      setAddId('')
      toast({ text: `${saved.name_id} masuk Highlight.`, undo: async () => setItem(await patch<Item>('menu_items', saved.id, { is_highlight: false })) })
    }, setHlErr)

  const drop = (i: Item) =>
    run(async () => {
      const saved = await patch<Item>('menu_items', i.id, { is_highlight: false })
      setItem(saved)
      toast({ text: `${i.name_id} keluar dari Highlight.`, undo: async () => setItem(await patch<Item>('menu_items', i.id, { is_highlight: true })) })
    }, setHlErr)

  const badge = (b: string | null) =>
    run(async () => {
      if (!sel) return
      setItem(await patch<Item>('menu_items', sel, { highlight_badge: b }))
    }, setHlErr)

  // ---------- promo ----------
  const choose = (id: string) => {
    const it = live.find((i) => i.id === id)
    setPromoId(id)
    setPf({ price: it?.promo_price ? String(it.promo_price) : '', start: toLocalInput(it?.promo_starts_at ?? null), end: toLocalInput(it?.promo_ends_at ?? null) })
    setPErr('')
    setAskLow(false)
  }

  const normal = pItem?.price ?? 0
  const v = parsePrice(pf.price)
  const minPct = data.settings.operator_promo_min_pct ?? 50
  const startIso = fromLocalInput(pf.start)
  const endIso = fromLocalInput(pf.end)
  let err = ''
  let warn = ''
  if (v === null) err = 'Isi harga promo.'
  else if (Number.isNaN(v)) err = 'Harga promo hanya angka, tanpa huruf. Contoh: 25000.'
  else if (v <= 0) err = 'Harga promo harus lebih dari 0.'
  else if (v >= normal) err = `Harga promo harus lebih murah dari harga normal (${rp(normal)}).`
  else if (!isOwner && v < Math.ceil((normal * minPct) / 100)) err = `Batas operator: harga promo minimal ${minPct}% dari harga normal (${rp(Math.ceil((normal * minPct) / 100))}). Minta Owner untuk diskon lebih besar.`
  else if (v < normal * 0.2) warn = 'Harga promo di bawah 20% dari harga normal. Yakin? Kamu akan diminta konfirmasi.'
  if (!err && startIso && endIso && new Date(endIso) <= new Date(startIso)) err = 'Waktu berakhir harus setelah waktu mulai.'
  if (!err && endIso && new Date(endIso).getTime() <= now) err = 'Waktu berakhir sudah lewat. Pilih waktu yang akan datang.'

  const previewItem: Item | null = pItem
    ? { ...pItem, promo_active: !err, promo_price: !err ? v : null, promo_starts_at: null, promo_ends_at: null, tags: pItem.tags }
    : null

  const savePromo = (active: boolean, confirmed = false) => {
    if (!pItem || err) return
    if (active && warn && !confirmed) {
      setAskLow(true)
      return
    }
    setAskLow(false)
    run(async () => {
      const old = { promo_price: pItem.promo_price, promo_active: pItem.promo_active, promo_starts_at: pItem.promo_starts_at, promo_ends_at: pItem.promo_ends_at }
      const saved = await patch<Item>('menu_items', pItem.id, { promo_price: v, promo_active: active, promo_starts_at: startIso, promo_ends_at: endIso }, pItem.updated_at)
      setItem(saved)
      toast({
        text: active ? `Promo ${saved.name_id} ditayangkan.` : `Draft promo ${saved.name_id} disimpan, belum tayang.`,
        undo: async () => setItem(await patch<Item>('menu_items', saved.id, old)),
      })
    }, setPErr)
  }

  const stopPromo = () =>
    run(async () => {
      if (!pItem) return
      const saved = await patch<Item>('menu_items', pItem.id, { promo_active: false })
      setItem(saved)
      toast({ text: `Promo ${saved.name_id} dimatikan.`, undo: async () => setItem(await patch<Item>('menu_items', saved.id, { promo_active: true })) })
    }, setPErr)

  const selItem = hl.find((i) => i.id === sel)
  const endText = endIso ? endsIn(endIso, now).replace(/^b/, 'B') : 'Tanpa batas waktu'

  return (
    <>
      <TopBar title="Highlight" sub="Pilihan di atas menu" help="highlight" />
      <OfflineBar />
      <div className="a-body">
        <div className="fld" style={{ marginTop: 0 }}>
          <label htmlFor="hid">Judul area Highlight</label>
          <input id="hid" className="inp" value={title.id} onChange={(e) => setTitle({ ...title, id: e.target.value })} maxLength={40} />
          <input className="inp" style={{ marginTop: 8 }} aria-label="Judul area Highlight (English)" placeholder="English" value={title.en} onChange={(e) => setTitle({ ...title, en: e.target.value })} maxLength={40} />
          <div className="hint">Contoh: "Promo minggu ini", "Chef Special".</div>
          {(title.id !== data.settings.highlight_title_id || title.en !== data.settings.highlight_title_en) && (
            <button className="btn-fire btn-block" style={{ marginTop: 8 }} disabled={busy} onClick={saveTitle}>
              Simpan judul
            </button>
          )}
        </div>

        <div className="grp-h">
          Menu di Highlight
          <span>
            {hl.length} dari {MAX_HIGHLIGHTS}
          </span>
        </div>
        {hl.length === 0 && <p className="hint">Belum ada. Area Highlight tidak tampil di menu tamu sampai ada menu yang dipilih.</p>}
        {hl.map((i, k) => (
          <div className={`ai hl-row${sel === i.id ? ' sel' : ''}`} key={i.id}>
            <Photo url={i.image_url} alt={i.name_id} icon={18} />
            <button className="ai-main" onClick={() => setSel(i.id)} aria-pressed={sel === i.id}>
              <div className="ai-n">{i.name_id}</div>
              {i.highlight_badge && <span className="badge" style={{ marginTop: 4 }}>{i.highlight_badge}</span>}
              {(!i.is_visible || !i.available) && <span className="ai-w"> {!i.is_visible ? 'tersembunyi' : 'habis'}</span>}
            </button>
            <div className="acts">
              <button className="ib" disabled={k === 0 || busy} aria-label="Naik" onClick={() => move(k, -1)}>
                <IconArrowUp size={20} stroke={1.6} />
              </button>
              <button className="ib" disabled={k === hl.length - 1 || busy} aria-label="Turun" onClick={() => move(k, 1)}>
                <IconArrowDown size={20} stroke={1.6} />
              </button>
              <button className="ib" disabled={busy} aria-label={`Keluarkan ${i.name_id}`} onClick={() => drop(i)}>
                <IconX size={20} stroke={1.6} />
              </button>
            </div>
          </div>
        ))}
        {hl.length < MAX_HIGHLIGHTS ? (
          <div className="add-row">
            <select className="inp" value={addId} onChange={(e) => setAddId(e.target.value)} aria-label="Pilih menu untuk Highlight">
              <option value="">Pilih menu...</option>
              {live.filter((i) => !i.is_highlight).map((i) => (
                <option key={i.id} value={i.id}>
                  {i.name_id}
                </option>
              ))}
            </select>
            <button className="btn-ghost" onClick={add} disabled={!addId || busy}>
              <IconPlus size={18} stroke={1.6} aria-hidden="true" />
              Tambah
            </button>
          </div>
        ) : (
          <div className="lockline">
            <IconLock size={16} stroke={1.6} aria-hidden="true" />
            Sudah {MAX_HIGHLIGHTS} menu. Keluarkan satu dulu untuk menambah.
          </div>
        )}
        <Err>{hlErr}</Err>

        {selItem && (
          <div className="fld">
            <label>Jenis badge: {selItem.name_id}</label>
            <div className="seg">
              {BADGE_CHOICES.map((b) => (
                <button key={b} className={selItem.highlight_badge === b ? 'on' : ''} aria-pressed={selItem.highlight_badge === b} disabled={busy} onClick={() => badge(b)}>
                  {b}
                </button>
              ))}
              <button className={!selItem.highlight_badge ? 'on' : ''} disabled={busy} onClick={() => badge(null)}>
                Tanpa badge
              </button>
            </div>
            <div className="add-row">
              <input className="inp" placeholder="Teks sendiri, maks 16 huruf" maxLength={16} value={custom} onChange={(e) => setCustom(e.target.value)} aria-label="Badge teks sendiri" />
              <button className="btn-ghost" disabled={!custom.trim() || busy} onClick={() => { badge(custom.trim()); setCustom('') }}>
                Pakai
              </button>
            </div>
          </div>
        )}

        <div className="grp-h" style={{ marginTop: 30 }}>
          Harga promo
          <span>{pItem ? promoState(pItem, now) : ''}</span>
        </div>
        <div className="fld" style={{ marginTop: 0 }}>
          <label htmlFor="pi">Menu</label>
          <select id="pi" className="inp" value={promoId} onChange={(e) => choose(e.target.value)}>
            {live.map((i) => (
              <option key={i.id} value={i.id}>
                {i.name_id}
                {promoLive(i, now) ? ' (promo tayang)' : i.promo_price != null ? ' (ada draft)' : ''}
              </option>
            ))}
          </select>
        </div>
        {previewItem && (
          <div className="pv" style={{ marginTop: 12 }}>
            <div className="pv-l">
              <IconEye size={14} stroke={1.6} aria-hidden="true" />
              Tampilan untuk tamu
            </div>
            <DishCard item={previewItem} lang="id" now={now} />
          </div>
        )}
        <div className="fld two">
          <div>
            <label>Harga normal</label>
            <div className="inp ro mono">
              {normal}
              <IconLock size={16} stroke={1.6} aria-hidden="true" />
            </div>
          </div>
          <div>
            <label htmlFor="pp">Harga promo</label>
            <input id="pp" className="inp mono" inputMode="numeric" value={pf.price} onChange={(e) => setPf({ ...pf, price: e.target.value })} />
          </div>
        </div>
        <div className="hint">Harga normal diambil dari data menu, tidak bisa diketik di sini.</div>
        {pf.price && err ? <Err>{err}</Err> : warn ? <div className="err warn">{warn}</div> : null}
        <div className="fld two">
          <div>
            <label htmlFor="ps">Mulai</label>
            <input id="ps" className="inp" type="datetime-local" value={pf.start} onChange={(e) => setPf({ ...pf, start: e.target.value })} />
          </div>
          <div>
            <label htmlFor="pe">Berakhir</label>
            <input id="pe" className="inp" type="datetime-local" value={pf.end} onChange={(e) => setPf({ ...pf, end: e.target.value })} />
          </div>
        </div>
        <div className="hint">Waktu Jakarta (WIB). Kosongkan jika tanpa batas. Setelah berakhir, harga kembali normal sendiri.</div>
        <div className="box">
          {err ? (
            <>
              <h4>Belum bisa ditayangkan</h4>
              <p>Perbaiki harga promo dulu. Tombol "Tayangkan promo" dimatikan.</p>
            </>
          ) : (
            <>
              <h4>
                <IconCalendarTime size={18} stroke={1.6} aria-hidden="true" /> {endText}
              </h4>
              <p className="tx2">
                Harga {pItem?.name_id} akan tampil {rp(v as number)} (hemat {savePct(normal, v as number)}%), dicoret dari {rp(normal)}
                {startIso ? `, mulai ${fmtDateTime(startIso)}` : ''}
                {endIso ? `, sampai ${fmtDateTime(endIso)}` : ', tanpa batas waktu'}. Lanjut?
              </p>
            </>
          )}
        </div>
        {askLow && (
          <Confirm title="Diskon sangat besar" text={`${rp(v as number)} dari ${rp(normal)}, hemat ${savePct(normal, v as number)}%. Yakin ditayangkan?`} yes="Ya, tayangkan" onYes={() => savePromo(true, true)} onNo={() => setAskLow(false)} />
        )}
        <Err>{pErr}</Err>
        <div className="two" style={{ marginTop: 12 }}>
          <button className="btn-ghost" disabled={!!err || busy} onClick={() => savePromo(false)}>
            Simpan draft
          </button>
          <button className="btn-fire" disabled={!!err || busy} onClick={() => savePromo(true)} style={{ fontSize: 16, padding: '0 12px' }}>
            Tayangkan promo
          </button>
        </div>
        {pItem?.promo_active && (
          <button className="btn-ghost btn-block" style={{ marginTop: 8 }} disabled={busy} onClick={stopPromo}>
            Matikan promo
          </button>
        )}
        <div style={{ height: 30 }} />
      </div>
      <Nav on="highlight" />
    </>
  )
}
