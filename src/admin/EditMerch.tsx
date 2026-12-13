import { useEffect, useRef, useState } from 'react'
import { IconCheck, IconEye, IconTrash } from '@tabler/icons-react'
import type { Merch } from '../lib/types'
import { MerchCard } from '../guest/cards'
import { quickSet } from './actions'
import { ConflictError, errText, patch } from './api'
import { PhotoField, photoFields, type PhotoState } from './PhotoField'
import { Confirm, Err, Lock, OfflineBar, parsePrice, Status, Switch, TopBar, useAdmin } from './ui'

interface Form {
  name_id: string
  name_en: string
  desc_id: string
  desc_en: string
  price: string
  price_note: string
  sizes: string
}

const toForm = (m: Merch): Form => ({
  name_id: m.name_id,
  name_en: m.name_en,
  desc_id: m.desc_id ?? '',
  desc_en: m.desc_en ?? '',
  price: m.price ? String(m.price) : '',
  price_note: m.price_note ?? '',
  sizes: (m.sizes ?? []).join(', '),
})

export default function EditMerch({ id }: { id: string }) {
  const ctx = useAdmin()
  const { data, isOwner, online, now, go, toast } = ctx
  const found = data.merch.find((m) => m.id === id && !m.deleted_at)
  const [base, setBase] = useState<Merch | null>(found ?? null)
  const [form, setForm] = useState<Form | null>(found ? toForm(found) : null)
  const [photo, setPhoto] = useState<PhotoState>({ kind: 'keep' })
  const [state, setState] = useState<'idle' | 'saving' | 'ok' | 'bad'>('idle')
  const [err, setErr] = useState('')
  const [askDel, setAskDel] = useState(false)
  const saving = useRef(false)
  useEffect(() => {
    if (err) window.scrollTo({ top: 0 })
  }, [err])

  if (!base || !form)
    return (
      <>
        <TopBar title="Edit merch" back="merch" />
        <div className="a-body">
          <div className="empty">Barang ini tidak ditemukan.</div>
        </div>
      </>
    )

  const live = found ?? base
  // Only a change to the fields in this form by someone else counts as a conflict.
  const remote = !!found && JSON.stringify(toForm(found)) !== JSON.stringify(toForm(base)) && state !== 'saving'
  const dirty = JSON.stringify(form) !== JSON.stringify(toForm(base)) || photo.kind !== 'keep'
  const price = parsePrice(form.price)
  const set = (k: keyof Form, v: string) => setForm({ ...form, [k]: v })

  const save = async () => {
    if (saving.current) return
    setErr('')
    if (!online) return setErr('Offline. Coba lagi saat internet kembali.')
    if (remote) return setErr(new ConflictError().message)
    if (isOwner && !form.name_id.trim()) return setErr('Nama (Indonesia) wajib diisi.')
    if (isOwner && price !== null && (Number.isNaN(price) || price <= 0)) return setErr('Harga harus angka lebih dari 0, atau kosongkan untuk "Tanya kasir".')
    if (isOwner && price !== null && live.promo_price != null && price <= live.promo_price) return setErr('Harga normal harus lebih mahal dari harga promo.')
    saving.current = true
    setState('saving')
    try {
      const fields: Partial<Merch> = { price_note: form.price_note.trim() || null }
      if (isOwner)
        Object.assign(fields, {
          name_id: form.name_id.trim(),
          name_en: form.name_en.trim() || form.name_id.trim(),
          desc_id: form.desc_id.trim() || null,
          desc_en: form.desc_en.trim() || null,
          price,
          sizes: form.sizes.split(',').map((x) => x.trim()).filter(Boolean),
        })
      for (const k of Object.keys(fields) as (keyof Merch)[]) if (JSON.stringify(fields[k]) === JSON.stringify(base[k] ?? (k === 'sizes' ? [] : null))) delete fields[k]
      Object.assign(fields, await photoFields(photo, `merch/${base.id}`, base.image_url, 1))
      if (Object.keys(fields).length) {
        const saved = await patch<Merch>('merch_items', base.id, fields, live.updated_at)
        ctx.setData((d) => ({ ...d, merch: d.merch.map((m) => (m.id === saved.id ? saved : m)) }))
        setBase(saved)
        setForm(toForm(saved))
        setPhoto({ kind: 'keep' })
        toast({ text: `${saved.name_id} tersimpan.` })
      }
      setState('ok')
    } catch (e) {
      setState('bad')
      setErr(e instanceof ConflictError ? e.message : errText(e))
      if (e instanceof ConflictError) ctx.reload()
    } finally {
      saving.current = false
    }
  }

  const trash = async () => {
    setAskDel(false)
    const ok = await quickSet(ctx, 'merch', [live], { deleted_at: new Date().toISOString() }, `${live.name_id} dipindah ke tempat sampah.`)
    if (ok) go('merch')
  }

  const preview: Merch = {
    ...live,
    name_id: form.name_id || 'Nama barang',
    name_en: form.name_en || form.name_id,
    desc_id: form.desc_id || null,
    price: price && !Number.isNaN(price) ? price : null,
    price_note: form.price_note || null,
    image_url: photo.kind === 'new' ? photo.src : photo.kind === 'remove' ? null : live.image_url,
  }

  return (
    <>
      <TopBar title="Edit merch" sub="Nashty Merch" help="merch" back="merch" />
      <OfflineBar />
      <div className="a-body" style={{ paddingBottom: 120 }}>
        {remote && (
          <div className="box confirm" style={{ marginTop: 0, marginBottom: 14 }}>
            <h4>Baru diubah orang lain</h4>
            <p>{found?.updated_by_name ?? 'Staf lain'} baru saja menyimpan barang ini. Muat versi terbaru dulu.</p>
            <button className="btn-fire btn-block" style={{ marginTop: 10 }} onClick={() => { setErr(''); if (found) { setBase(found); setForm(toForm(found)) } }}>
              Muat versi terbaru
            </button>
          </div>
        )}
        {err && !remote && (
          <div className="box confirm" role="alert" style={{ marginTop: 0, marginBottom: 14 }}>
            <Err>{err}</Err>
          </div>
        )}
        <div className="pv">
          <div className="pv-l">
            <IconEye size={14} stroke={1.6} aria-hidden="true" />
            Tampilan untuk tamu
          </div>
          <div className="merch-grid one">
            <MerchCard m={preview} lang="id" now={now} />
          </div>
        </div>
        <div className="ai" style={{ gridTemplateColumns: '1fr auto', marginTop: 14 }}>
          <div className="ai-n">Tampil di menu tamu</div>
          <Switch on={live.is_visible} onLabel="Tampil" offLabel="Sembunyi" label="Tampil di menu" onChange={(v) => quickSet(ctx, 'merch', [live], { is_visible: v }, `${live.name_id} ${v ? 'tampil di menu' : 'disembunyikan'}.`)} />
        </div>
        <div className="ai" style={{ gridTemplateColumns: '1fr auto' }}>
          <div className="ai-n">Stok</div>
          <Switch on={live.available} label="Stok" onChange={(v) => quickSet(ctx, 'merch', [live], { available: v }, `${live.name_id} ditandai ${v ? 'Tersedia' : 'Habis'}.`)} />
        </div>

        <PhotoField current={base.image_url} ratio={1} value={photo} onChange={setPhoto} alt={form.name_id} />
        <div className="fld">
          <label htmlFor="mpn">Catatan harga</label>
          <input id="mpn" className="inp" placeholder="misal Segera hadir" value={form.price_note} onChange={(e) => set('price_note', e.target.value)} maxLength={30} />
          <div className="hint">Tampil kecil di bawah harga.</div>
        </div>
        {!isOwner && <Lock>Operator boleh ganti foto, catatan harga, stok dan tampil. Isian lain hanya untuk Owner.</Lock>}
        <fieldset disabled={!isOwner} className="plain">
          <div className="fld">
            <label htmlFor="mn">Nama (Indonesia)</label>
            <input id="mn" className="inp" value={form.name_id} onChange={(e) => set('name_id', e.target.value)} maxLength={60} />
          </div>
          <div className="fld">
            <label htmlFor="mne">Nama (English)</label>
            <input id="mne" className="inp" value={form.name_en} onChange={(e) => set('name_en', e.target.value)} maxLength={60} />
          </div>
          <div className="fld">
            <label htmlFor="md">Deskripsi (Indonesia)</label>
            <textarea id="md" className="inp ta" rows={2} value={form.desc_id} onChange={(e) => set('desc_id', e.target.value)} maxLength={200} />
          </div>
          <div className="fld">
            <label htmlFor="mde">Deskripsi (English)</label>
            <textarea id="mde" className="inp ta" rows={2} value={form.desc_en} onChange={(e) => set('desc_en', e.target.value)} maxLength={200} />
          </div>
          <div className="fld">
            <label htmlFor="mp">Harga</label>
            <input id="mp" className="inp mono" inputMode="numeric" value={form.price} onChange={(e) => set('price', e.target.value)} />
            <div className="hint">Kosongkan untuk tampil "Tanya kasir".</div>
          </div>
          <div className="fld">
            <label htmlFor="ms">Ukuran</label>
            <input id="ms" className="inp" placeholder="misal S, M, L, XL" value={form.sizes} onChange={(e) => set('sizes', e.target.value)} />
            <div className="hint">Pisahkan dengan koma. Kosongkan kalau tidak ada ukuran.</div>
          </div>
          <button type="button" className="btn-ghost btn-block" style={{ marginTop: 16 }} onClick={() => setAskDel(true)}>
            <IconTrash size={18} stroke={1.6} aria-hidden="true" />
            Pindah ke tempat sampah
          </button>
        </fieldset>
        {askDel && <Confirm title="Pindah ke tempat sampah?" text={`${live.name_id} bisa dipulihkan dari Lainnya selama 30 hari.`} yes="Ya, pindahkan" danger onYes={trash} onNo={() => setAskDel(false)} />}
      </div>
      <div className="sticky-save">
        <div className="ss-col">
          <Status state={dirty && state !== 'saving' && state !== 'bad' ? 'dirty' : state} />
        </div>
        <button className="btn-fire" onClick={save} disabled={state === 'saving' || !dirty}>
          <IconCheck size={20} stroke={1.6} aria-hidden="true" />
          {state === 'saving' ? 'Menyimpan' : 'Simpan'}
        </button>
      </div>
    </>
  )
}
