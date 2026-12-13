import { useEffect, useMemo, useRef, useState } from 'react'
import { IconArrowBackUp, IconCheck, IconCopy, IconEye, IconEyeOff, IconHistory, IconPlus, IconTrash, IconX } from '@tabler/icons-react'
import { fmtShort, rp } from '../lib/format'
import { TAG_CHOICES } from '../lib/menu'
import { readJSON, remove, writeJSON } from '../lib/storage'
import type { Item } from '../lib/types'
import { DishCard, HeroCard } from '../guest/cards'
import { ConflictError, errText, insert, patch } from './api'
import { PhotoField, photoFields, type PhotoState } from './PhotoField'
import { Confirm, Err, Lock, OfflineBar, parsePrice, Status, TopBar, useAdmin } from './ui'

interface Form {
  name_id: string
  name_en: string
  desc_id: string
  desc_en: string
  price: string
  price_note: string
  price_wings: string
  category_id: string
  tags: string[]
  heat_min: number | null
  heat_max: number | null
  sizes: { label: string; price: string }[]
  options_id: string
  options_en: string
  addon_note_id: string
  addon_note_en: string
  time_note_id: string
  time_note_en: string
}

interface Draft {
  form: Form
  savedAt: number
  base: string | null
}

const draftKey = (id: string) => `nashty-draft-item-${id}`
const s = (v: string | null | undefined) => v ?? ''
const n = (v: string) => (v.trim() ? v.trim() : null)

function toForm(i: Item): Form {
  return {
    name_id: i.name_id,
    name_en: i.name_en,
    desc_id: s(i.desc_id),
    desc_en: s(i.desc_en),
    price: String(i.price),
    price_note: s(i.price_note),
    price_wings: i.price_wings ? String(i.price_wings) : '',
    category_id: i.category_id,
    tags: i.tags ?? [],
    heat_min: i.heat_min,
    heat_max: i.heat_max,
    sizes: (i.sizes ?? []).map((z) => ({ label: z.label, price: String(z.price) })),
    options_id: s(i.options_id),
    options_en: s(i.options_en),
    addon_note_id: s(i.addon_note_id),
    addon_note_en: s(i.addon_note_en),
    time_note_id: s(i.time_note_id),
    time_note_en: s(i.time_note_en),
  }
}

function blank(categoryId: string): Item {
  return {
    id: 'new', category_id: categoryId, sort_order: 999, name_id: '', name_en: '', desc_id: null, desc_en: null, price: 0,
    sizes: null, price_note: null, price_wings: null, price_verify: false, options_id: null, options_en: null,
    addon_note_id: null, addon_note_en: null, time_note_id: null, time_note_en: null, featured: false, promo_price: null,
    promo_label: null, promo_active: false, promo_starts_at: null, promo_ends_at: null, is_highlight: false, highlight_order: 0,
    highlight_badge: null, heat_min: null, heat_max: null, tags: [], image_url: null, image_prev: null, available: true, is_visible: false,
  }
}

const same = (a: Form, b: Form) => JSON.stringify(a) === JSON.stringify(b)

export default function EditItem({ id }: { id: string }) {
  const ctx = useAdmin()
  const { data, isOwner, online, now, go, toast } = ctx
  const isNew = id === 'new'
  const cats = useMemo(() => data.categories.filter((c) => !c.deleted_at).sort((a, b) => a.sort_order - b.sort_order), [data.categories])
  const found = data.items.find((i) => i.id === id)
  const [base, setBase] = useState<Item | null>(() => (isNew ? blank(cats[0]?.id ?? '') : found ?? null))
  const [form, setForm] = useState<Form | null>(() => (base ? toForm(base) : null))
  const [photo, setPhoto] = useState<PhotoState>({ kind: 'keep' })
  const [state, setState] = useState<'idle' | 'saving' | 'ok' | 'bad' | 'dirty'>('idle')
  const [err, setErr] = useState('')
  const [fieldErr, setFieldErr] = useState<Partial<Record<keyof Form | 'sizes', string>>>({})
  const [ask, setAsk] = useState<null | 'price' | 'trash' | 'leave'>(null)
  const [draft, setDraft] = useState<Draft | null>(() => {
    const d = readJSON<Draft>(draftKey(id))
    return d && base && !same(d.form, toForm(base)) ? d : null
  })
  const [more, setMore] = useState(false)
  const saving = useRef(false)
  useEffect(() => {
    if (err) window.scrollTo({ top: 0 })
  }, [err])

  // Someone else changed this dish while the form is open: keep the form, but tell the user.
  // Only counts when the fields in this form changed; a Habis switch elsewhere does not block saving.
  const remoteChanged = !!found && !!base && !same(toForm(found), toForm(base)) && state !== 'saving'
  const latest = found?.updated_at ?? base?.updated_at

  const dirty = !!form && !!base && (!same(form, toForm(base)) || photo.kind !== 'keep')
  useEffect(() => {
    if (!form || !base) return
    if (dirty) {
      writeJSON(draftKey(id), { form, savedAt: Date.now(), base: base.updated_at ?? null } satisfies Draft)
      setState((st) => (st === 'saving' ? st : 'dirty'))
    }
  }, [form, dirty, id, base])

  if (!base || !form)
    return (
      <>
        <TopBar title="Edit menu" back="menu" />
        <div className="a-body">
          <div className="empty">Menu ini tidak ditemukan. Mungkin sudah dipindah ke tempat sampah.</div>
        </div>
      </>
    )

  const cat = data.categories.find((c) => c.id === form.category_id)
  const ratio = cat?.layout === 'hero' ? 4 / 3 : 1
  const set = <K extends keyof Form>(k: K, v: Form[K]) => setForm((f) => (f ? { ...f, [k]: v } : f))
  const ro = !isOwner

  const priceNum = parsePrice(form.price)
  const preview: Item = {
    ...base,
    name_id: form.name_id || 'Nama menu',
    name_en: form.name_en || form.name_id || 'Menu name',
    desc_id: n(form.desc_id),
    desc_en: n(form.desc_en),
    price: priceNum && priceNum > 0 ? priceNum : base.price,
    price_note: n(form.price_note),
    tags: form.tags,
    heat_min: form.heat_min,
    heat_max: form.heat_max,
    sizes: form.sizes.length ? form.sizes.map((z) => ({ label: z.label, price: parsePrice(z.price) || 0 })) : null,
    options_id: n(form.options_id),
    addon_note_id: n(form.addon_note_id),
    time_note_id: n(form.time_note_id),
    image_url: photo.kind === 'new' ? photo.src : photo.kind === 'remove' ? null : base.image_url,
  }

  const validate = (): Partial<Item> | null => {
    const e: typeof fieldErr = {}
    if (!form.name_id.trim()) e.name_id = 'Nama (Indonesia) wajib diisi.'
    if (priceNum === null) e.price = 'Harga wajib diisi.'
    else if (Number.isNaN(priceNum)) e.price = 'Harga hanya angka, tanpa huruf. Contoh: 38000.'
    else if (priceNum <= 0) e.price = 'Harga harus lebih dari 0.'
    else if (priceNum > 10_000_000) e.price = 'Harga terlalu besar. Periksa lagi jumlah nolnya.'
    else if (base.promo_price != null && priceNum <= base.promo_price)
      e.price = `Harga normal harus lebih mahal dari harga promo (${rp(base.promo_price)}). Ubah promo dulu di tab Highlight.`
    const wings = parsePrice(form.price_wings)
    if (wings !== null && (Number.isNaN(wings) || wings <= 0)) e.price_wings = 'Isi angka lebih dari 0, atau kosongkan.'
    const sizes = form.sizes.map((z) => ({ label: z.label.trim(), price: parsePrice(z.price) }))
    if (sizes.some((z) => !z.label || !z.price || Number.isNaN(z.price) || z.price <= 0))
      e.sizes = 'Setiap ukuran perlu nama dan harga lebih dari 0. Hapus baris yang tidak dipakai.'
    if (!form.category_id) e.category_id = 'Pilih kategori.'
    setFieldErr(e)
    if (Object.keys(e).length) return null
    return {
      name_id: form.name_id.trim(),
      name_en: form.name_en.trim() || form.name_id.trim(),
      desc_id: n(form.desc_id),
      desc_en: n(form.desc_en),
      price: priceNum as number,
      price_note: n(form.price_note),
      price_wings: wings,
      category_id: form.category_id,
      tags: form.tags,
      heat_min: form.heat_min,
      heat_max: form.heat_max,
      sizes: sizes.length ? sizes.map((z) => ({ label: z.label, price: z.price as number })) : null,
      options_id: n(form.options_id),
      options_en: n(form.options_en),
      addon_note_id: n(form.addon_note_id),
      addon_note_en: n(form.addon_note_en),
      time_note_id: n(form.time_note_id),
      time_note_en: n(form.time_note_en),
    }
  }

  const changed = (all: Partial<Item>): Partial<Item> => {
    const out: Partial<Item> = {}
    for (const [k, v] of Object.entries(all)) {
      if (JSON.stringify(v) !== JSON.stringify((base as unknown as Record<string, unknown>)[k])) (out as Record<string, unknown>)[k] = v
    }
    return out
  }

  const absurd = () => {
    if (isNew || priceNum === null || Number.isNaN(priceNum)) return priceNum !== null && priceNum < 1000
    return priceNum < 1000 || priceNum > base.price * 5 || priceNum < base.price * 0.2
  }

  const save = async (confirmed = false) => {
    if (saving.current) return
    setErr('')
    if (!online) {
      setErr('Offline. Isian kamu tersimpan di HP ini. Tekan Simpan lagi saat internet kembali.')
      return
    }
    const all = isOwner ? validate() : {}
    if (!all) {
      setErr('Ada isian yang perlu diperbaiki, lihat tulisan oranye.')
      return
    }
    if (isOwner && !confirmed && priceNum !== base.price && absurd()) {
      setAsk('price')
      return
    }
    setAsk(null)
    saving.current = true
    setState('saving')
    try {
      const fields: Partial<Item> = isOwner ? changed(all) : {}
      if (isNew) {
        const row = await insert<Item>('menu_items', { ...fields, ...all, is_visible: false, available: true, sort_order: 999 })
        const ph = await photoFields(photo, `items/${row.id}`, null, ratio)
        const final = Object.keys(ph).length ? await patch<Item>('menu_items', row.id, ph) : row
        ctx.setData((d) => ({ ...d, items: [...d.items, final] }))
        remove(draftKey('new'))
        toast({ text: `${final.name_id} dibuat, masih tersembunyi. Tekan "Tayangkan" kalau sudah siap.` })
        go(`edit/${final.id}`)
        return
      }
      Object.assign(fields, await photoFields(photo, `items/${base.id}`, base.image_url, ratio))
      if (Object.keys(fields).length === 0) {
        setState('ok')
        remove(draftKey(id))
        return
      }
      if (remoteChanged) throw new ConflictError()
      const saved = await patch<Item>('menu_items', base.id, fields, latest)
      const before = found ?? base
      ctx.setData((d) => ({ ...d, items: d.items.map((i) => (i.id === saved.id ? saved : i)) }))
      setBase(saved)
      setForm(toForm(saved))
      setPhoto({ kind: 'keep' })
      remove(draftKey(id))
      setDraft(null)
      setState('ok')
      const undoFields: Partial<Item> = {}
      for (const k of Object.keys(fields)) (undoFields as Record<string, unknown>)[k] = (before as unknown as Record<string, unknown>)[k]
      toast({
        text: `${saved.name_id} tersimpan.`,
        undo: async () => {
          try {
            const back = await patch<Item>('menu_items', saved.id, undoFields)
            ctx.setData((d) => ({ ...d, items: d.items.map((i) => (i.id === back.id ? back : i)) }))
            setBase(back)
            setForm(toForm(back))
          } catch (e) {
            toast({ text: errText(e), error: true })
          }
        },
      })
    } catch (e) {
      setState('bad')
      setErr(e instanceof ConflictError ? e.message : errText(e))
      if (e instanceof ConflictError) ctx.reload()
    } finally {
      saving.current = false
    }
  }

  const quick = async (fields: Partial<Item>, text: string) => {
    if (saving.current) return
    saving.current = true
    setErr('')
    try {
      const saved = await patch<Item>('menu_items', base.id, fields, latest)
      const old: Partial<Item> = {}
      for (const k of Object.keys(fields)) (old as Record<string, unknown>)[k] = (base as unknown as Record<string, unknown>)[k]
      ctx.setData((d) => ({ ...d, items: d.items.map((i) => (i.id === saved.id ? saved : i)) }))
      setBase(saved)
      toast({
        text,
        undo: async () => {
          try {
            const back = await patch<Item>('menu_items', saved.id, old)
            ctx.setData((d) => ({ ...d, items: d.items.map((i) => (i.id === back.id ? back : i)) }))
            setBase(back)
          } catch (e) {
            toast({ text: errText(e), error: true })
          }
        },
      })
      if (fields.deleted_at) go('menu')
    } catch (e) {
      setErr(errText(e))
    } finally {
      saving.current = false
    }
  }

  const duplicate = async () => {
    if (saving.current) return
    saving.current = true
    try {
      const rest: Partial<Item> = { ...base }
      for (const k of ['id', 'updated_at', 'updated_by_name', 'deleted_at', 'deleted_by_name'] as const) delete rest[k]
      const copy = await insert<Item>('menu_items', {
        ...rest,
        name_id: `${base.name_id} (salinan)`,
        name_en: `${base.name_en} (copy)`,
        is_visible: false,
        is_highlight: false,
        promo_active: false,
        promo_price: null,
        sort_order: base.sort_order + 1,
      })
      ctx.setData((d) => ({ ...d, items: [...d.items, copy] }))
      toast({ text: 'Salinan dibuat, masih tersembunyi.' })
      go(`edit/${copy.id}`)
    } catch (e) {
      setErr(errText(e))
    } finally {
      saving.current = false
    }
  }

  const setHeat = (v: number | null) => {
    if (v === null) return setForm({ ...form, heat_min: null, heat_max: null })
    const { heat_min: a, heat_max: b } = form
    if (a === null || a !== b) return setForm({ ...form, heat_min: v, heat_max: v })
    if (v === a) return setForm({ ...form, heat_min: null, heat_max: null })
    setForm({ ...form, heat_min: Math.min(a, v), heat_max: Math.max(a, v) })
  }

  const toggleTag = (t: string) => {
    if (form.tags.includes(t)) set('tags', form.tags.filter((x) => x !== t))
    else if (form.tags.length < 2) set('tags', [...form.tags, t])
  }

  const fe = (k: keyof typeof fieldErr) => <Err>{fieldErr[k]}</Err>

  return (
    <>
      <TopBar title={isNew ? 'Menu baru' : 'Edit menu'} sub={cat?.name_id} help="edit" back="menu" />
      <OfflineBar />
      <div className="a-body" style={{ paddingBottom: 120 }}>
        {draft && (
          <div className="box">
            <h4>Ada isian yang belum disimpan</h4>
            <p>Dari {fmtShort(new Date(draft.savedAt).toISOString())}. Mau dipakai lagi?</p>
            <div className="two" style={{ marginTop: 10 }}>
              <button className="btn-ghost" onClick={() => { remove(draftKey(id)); setDraft(null) }}>
                Buang
              </button>
              <button className="btn-fire" onClick={() => { setForm(draft.form); setDraft(null) }}>
                Pakai lagi
              </button>
            </div>
          </div>
        )}
        {remoteChanged && (
          <div className="box confirm">
            <h4>Baru diubah orang lain</h4>
            <p>
              {found?.updated_by_name ?? 'Staf lain'} baru saja menyimpan menu ini. Muat versi terbaru supaya perubahan mereka tidak tertimpa. Isian
              kamu tetap disimpan sebagai draft.
            </p>
            <button className="btn-fire btn-block" style={{ marginTop: 10 }} onClick={() => { setErr(''); if (found) { setBase(found); setForm(toForm(found)); setState('idle') } }}>
              Muat versi terbaru
            </button>
          </div>
        )}

        {err && !remoteChanged && (
          <div className="box confirm" role="alert" style={{ marginTop: 0, marginBottom: 14 }}>
            <Err>{err}</Err>
          </div>
        )}
        <div className="pv" style={{ marginTop: draft || remoteChanged ? 14 : 0 }}>
          <div className="pv-l">
            <IconEye size={14} stroke={1.6} aria-hidden="true" />
            Tampilan untuk tamu
          </div>
          {cat?.layout === 'hero' ? <HeroCard item={preview} lang="id" now={now} /> : <DishCard item={preview} lang="id" now={now} open />}
        </div>
        {!isNew && base.updated_at && (
          <div className="lastby">
            <IconHistory size={16} stroke={1.6} aria-hidden="true" />
            Terakhir diubah {base.updated_by_name ?? 'Sistem'}, {fmtShort(base.updated_at)}
          </div>
        )}

        <PhotoField current={base.image_url} ratio={ratio} value={photo} onChange={setPhoto} alt={form.name_id} />
        {ro && <Lock>Operator boleh ganti foto dan saklar Habis. Isian lain hanya untuk Owner.</Lock>}

        <fieldset disabled={ro} className="plain">
          <div className="fld">
            <label htmlFor="nid">Nama (Indonesia)</label>
            <input id="nid" className="inp" value={form.name_id} onChange={(e) => set('name_id', e.target.value)} maxLength={60} />
            {fe('name_id')}
            <div className="hint">Nama seperti di menu cetak.</div>
          </div>
          <div className="fld">
            <label htmlFor="nen">Nama (English)</label>
            <input id="nen" className="inp" value={form.name_en} onChange={(e) => set('name_en', e.target.value)} maxLength={60} />
            <div className="hint">Kosongkan kalau sama dengan nama Indonesia.</div>
          </div>
          <div className="fld">
            <label htmlFor="did">Deskripsi (Indonesia)</label>
            <textarea id="did" className="inp ta" rows={2} value={form.desc_id} onChange={(e) => set('desc_id', e.target.value)} maxLength={200} />
            <div className="hint">Satu baris saja. Tamu membaca sambil antre.</div>
          </div>
          <div className="fld">
            <label htmlFor="den">Deskripsi (English)</label>
            <textarea id="den" className="inp ta" rows={2} value={form.desc_en} onChange={(e) => set('desc_en', e.target.value)} maxLength={200} />
          </div>
          <div className="fld two">
            <div>
              <label htmlFor="pr">Harga normal</label>
              <input id="pr" className="inp mono" inputMode="numeric" value={form.price} onChange={(e) => set('price', e.target.value)} />
            </div>
            <div>
              <label htmlFor="pn">Catatan porsi</label>
              <input id="pn" className="inp" placeholder="misal 3 pcs" value={form.price_note} onChange={(e) => set('price_note', e.target.value)} maxLength={30} />
            </div>
          </div>
          {fe('price')}
          <div className="hint">Harga dalam rupiah, tanpa titik. Contoh: 38000.</div>
          {ask === 'price' && (
            <Confirm
              title="Yakin harganya?"
              text={isNew || priceNum === null || Number.isNaN(priceNum) ? `Harga ${rp(priceNum ?? 0)} terlihat sangat kecil.` : `Harga berubah dari ${rp(base.price)} ke ${rp(priceNum)}. Itu perubahan besar.`}
              yes="Ya, simpan"
              onYes={() => save(true)}
              onNo={() => setAsk(null)}
            />
          )}

          <div className="fld">
            <label>Pilihan ukuran</label>
            {form.sizes.map((z, k) => (
              <div className="size-row" key={k}>
                <input className="inp" placeholder="misal Single" value={z.label} aria-label={`Nama ukuran ${k + 1}`} onChange={(e) => set('sizes', form.sizes.map((x, j) => (j === k ? { ...x, label: e.target.value } : x)))} />
                <input className="inp mono" placeholder="Harga" inputMode="numeric" value={z.price} aria-label={`Harga ukuran ${k + 1}`} onChange={(e) => set('sizes', form.sizes.map((x, j) => (j === k ? { ...x, price: e.target.value } : x)))} />
                <button type="button" className="ib" aria-label="Hapus ukuran" onClick={() => set('sizes', form.sizes.filter((_, j) => j !== k))}>
                  <IconX size={20} stroke={1.6} />
                </button>
              </div>
            ))}
            {fe('sizes')}
            <button type="button" className="btn-ghost btn-block" onClick={() => set('sizes', [...form.sizes, { label: '', price: '' }])}>
              <IconPlus size={18} stroke={1.6} aria-hidden="true" />
              Tambah ukuran
            </button>
            <div className="hint">Hanya untuk menu dengan beberapa ukuran (misal Single / Prime). Kalau ada, harga ukuran yang tampil.</div>
          </div>

          {(base.price_wings != null || cat?.layout === 'hero') && (
            <div className="fld">
              <label htmlFor="pw">Harga pilihan sayap (tidak tampil)</label>
              <input id="pw" className="inp mono" inputMode="numeric" value={form.price_wings} onChange={(e) => set('price_wings', e.target.value)} />
              {fe('price_wings')}
              <div className="hint">Disimpan untuk keputusan nanti. Tamu tidak melihat ini.</div>
            </div>
          )}

          <div className="fld">
            <label htmlFor="cat">Kategori</label>
            <select id="cat" className="inp" value={form.category_id} onChange={(e) => set('category_id', e.target.value)}>
              {cats.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name_id}
                </option>
              ))}
            </select>
            {fe('category_id')}
            <div className="hint">Pindah kategori di sini.</div>
          </div>
          <div className="fld">
            <label>Tag (maks 2)</label>
            <div className="seg">
              {TAG_CHOICES.map((t) => (
                <button type="button" key={t} className={form.tags.includes(t) ? 'on' : ''} aria-pressed={form.tags.includes(t)} onClick={() => toggleTag(t)} disabled={!form.tags.includes(t) && form.tags.length >= 2}>
                  {t}
                </button>
              ))}
            </div>
            <div className="hint">"Habis" diatur dengan saklar, bukan tag.</div>
          </div>
          <div className="fld">
            <label>Level pedas (dari - sampai)</label>
            <div className="seg">
              <button type="button" className={form.heat_min === null ? 'on' : ''} onClick={() => setHeat(null)}>
                Kosong
              </button>
              {[1, 2, 3, 4].map((v) => {
                const on = form.heat_min !== null && form.heat_max !== null && v >= form.heat_min && v <= form.heat_max
                return (
                  <button type="button" key={v} className={on ? 'on' : ''} aria-pressed={on} onClick={() => setHeat(v)}>
                    {v}
                  </button>
                )
              })}
            </div>
            <div className="hint">Tekan satu angka, lalu angka kedua untuk rentang (misal 1 sampai 4). Biarkan kosong kalau belum ditentukan.</div>
          </div>

          <button type="button" className="btn-ghost btn-block" style={{ marginTop: 16 }} onClick={() => setMore(!more)} aria-expanded={more}>
            {more ? 'Tutup detail lain' : 'Detail lain (pilihan, catatan, jam)'}
          </button>
          {more && (
            <>
              <div className="fld">
                <label htmlFor="oid">Pilihan (Indonesia)</label>
                <input id="oid" className="inp" placeholder="misal Pilih: Sayap / Paha / Dada" value={form.options_id} onChange={(e) => set('options_id', e.target.value)} />
              </div>
              <div className="fld">
                <label htmlFor="oen">Pilihan (English)</label>
                <input id="oen" className="inp" value={form.options_en} onChange={(e) => set('options_en', e.target.value)} />
              </div>
              <div className="fld two">
                <div>
                  <label htmlFor="aid">Tambahan (ID)</label>
                  <input id="aid" className="inp" placeholder="Upsize +Rp20K" value={form.addon_note_id} onChange={(e) => set('addon_note_id', e.target.value)} />
                </div>
                <div>
                  <label htmlFor="aen">Tambahan (EN)</label>
                  <input id="aen" className="inp" value={form.addon_note_en} onChange={(e) => set('addon_note_en', e.target.value)} />
                </div>
              </div>
              <div className="fld two">
                <div>
                  <label htmlFor="tid">Catatan jam (ID)</label>
                  <input id="tid" className="inp" placeholder="Hanya jam 15.00-17.00" value={form.time_note_id} onChange={(e) => set('time_note_id', e.target.value)} />
                </div>
                <div>
                  <label htmlFor="ten">Catatan jam (EN)</label>
                  <input id="ten" className="inp" value={form.time_note_en} onChange={(e) => set('time_note_en', e.target.value)} />
                </div>
              </div>
            </>
          )}
        </fieldset>

        {!isNew && (
          <div className="box">
            <h4>Tampil di menu</h4>
            <p>
              {base.is_visible
                ? 'Menu ini sedang tayang.'
                : 'Menu ini tersembunyi dari tamu.'}{' '}
              Menu baru selalu mulai tersembunyi sampai kamu tekan "Tayangkan".
            </p>
            {!base.is_visible && (
              <button className="btn-fire btn-block" style={{ marginTop: 10 }} disabled={ro || dirty} onClick={() => quick({ is_visible: true }, `${base.name_id} sekarang tayang.`)}>
                <IconEye size={18} stroke={1.6} aria-hidden="true" />
                Tayangkan
              </button>
            )}
            {!base.is_visible && dirty && <div className="hint">Simpan dulu perubahanmu, lalu tekan Tayangkan.</div>}
            <div className="two" style={{ marginTop: 10 }}>
              <button className="btn-ghost" disabled={ro} onClick={duplicate}>
                <IconCopy size={18} stroke={1.6} aria-hidden="true" />
                Duplikat
              </button>
              <button className="btn-ghost" disabled={ro || !base.is_visible} onClick={() => quick({ is_visible: false }, `${base.name_id} disembunyikan.`)}>
                <IconEyeOff size={18} stroke={1.6} aria-hidden="true" />
                Sembunyikan
              </button>
            </div>
            <button className="btn-ghost btn-block" style={{ marginTop: 8 }} disabled={ro} onClick={() => setAsk('trash')}>
              <IconTrash size={18} stroke={1.6} aria-hidden="true" />
              Pindah ke tempat sampah
            </button>
            {ask === 'trash' && (
              <Confirm
                title="Pindah ke tempat sampah?"
                text={`${base.name_id} hilang dari menu tamu. Bisa dipulihkan dari Lainnya, Tempat sampah, selama 30 hari.`}
                yes="Ya, pindahkan"
                danger
                onYes={() => { setAsk(null); quick({ deleted_at: new Date().toISOString(), is_highlight: false }, `${base.name_id} dipindah ke tempat sampah.`) }}
                onNo={() => setAsk(null)}
              />
            )}
            {ro && <Lock>Tayangkan, sembunyikan, duplikat dan hapus hanya untuk Owner.</Lock>}
          </div>
        )}
        {base.image_prev && photo.kind === 'keep' && (
          <button className="btn-ghost btn-block" style={{ marginTop: 12 }} onClick={() => quick({ image_url: base.image_prev, image_prev: base.image_url }, 'Foto lama dipakai lagi.')}>
            <IconArrowBackUp size={18} stroke={1.6} aria-hidden="true" />
            Pakai foto sebelumnya
          </button>
        )}
      </div>
      <div className="sticky-save">
        <div className="ss-col">
          <Status state={!dirty && state === 'dirty' ? 'idle' : state} />
        </div>
        <button className="btn-fire" onClick={() => save()} disabled={state === 'saving' || (!dirty && !isNew)}>
          <IconCheck size={20} stroke={1.6} aria-hidden="true" />
          {state === 'saving' ? 'Menyimpan' : 'Simpan'}
        </button>
      </div>
    </>
  )
}
