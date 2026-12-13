import { useState } from 'react'
import { IconArrowDown, IconArrowUp, IconEye, IconEyeOff, IconPencil, IconPlus, IconTrash, IconX } from '@tabler/icons-react'
import { fromLocalInput, toLocalInput } from '../lib/format'
import type { Category } from '../lib/types'
import { errText, insert, patch } from './api'
import { Confirm, Err, Lock, Nav, OfflineBar, Switch, TopBar, useAdmin } from './ui'

interface Form {
  name_id: string
  name_en: string
  subtitle_id: string
  subtitle_en: string
  start: string
  end: string
}

const toForm = (c: Category): Form => ({
  name_id: c.name_id,
  name_en: c.name_en,
  subtitle_id: c.subtitle_id ?? '',
  subtitle_en: c.subtitle_en ?? '',
  start: toLocalInput(c.starts_at),
  end: toLocalInput(c.ends_at),
})

export default function Categories() {
  const ctx = useAdmin()
  const { data, isOwner, toast, online } = ctx
  const cats = data.categories.filter((c) => !c.deleted_at).sort((a, b) => a.sort_order - b.sort_order)
  const [open, setOpen] = useState<string | null>(null)
  const [form, setForm] = useState<Form | null>(null)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const [askDel, setAskDel] = useState(false)

  if (!isOwner)
    return (
      <>
        <TopBar title="Kategori" sub="Urutan sama dengan menu tamu" help="kategori" />
        <div className="a-body">
          <Lock>Kategori hanya bisa diubah Owner. Minta Owner kalau perlu kategori baru atau ganti urutan.</Lock>
        </div>
        <Nav on="kategori" />
      </>
    )

  const count = (c: Category) => data.items.filter((i) => i.category_id === c.id && !i.deleted_at).length
  const setCats = (saved: Category[]) =>
    ctx.setData((d) => ({ ...d, categories: d.categories.map((c) => saved.find((s) => s.id === c.id) ?? c) }))

  const run = async (fn: () => Promise<void>) => {
    if (busy) return
    if (!online) return setErr('Offline. Coba lagi saat internet kembali.')
    setBusy(true)
    setErr('')
    try {
      await fn()
    } catch (e) {
      setErr(errText(e))
    } finally {
      setBusy(false)
    }
  }

  const move = (k: number, dir: -1 | 1) =>
    run(async () => {
      const list = [...cats]
      ;[list[k], list[k + dir]] = [list[k + dir], list[k]]
      const changed = list.map((c, idx) => ({ c, idx: (idx + 1) * 10 })).filter(({ c, idx }) => c.sort_order !== idx)
      const saved = await Promise.all(changed.map(({ c, idx }) => patch<Category>('menu_categories', c.id, { sort_order: idx })))
      setCats(saved)
    })

  const toggleVisible = (c: Category) =>
    run(async () => {
      const saved = await patch<Category>('menu_categories', c.id, { is_visible: !c.is_visible })
      setCats([saved])
      toast({
        text: `${c.name_id} ${saved.is_visible ? 'tampil lagi' : 'disembunyikan'}.`,
        undo: async () => setCats([await patch<Category>('menu_categories', c.id, { is_visible: c.is_visible })]),
      })
    })

  const expand = (c: Category | null) => {
    setOpen(c?.id ?? null)
    setForm(c ? toForm(c) : null)
    setAskDel(false)
    setErr('')
  }

  const save = (c: Category) =>
    run(async () => {
      if (!form) return
      if (!form.name_id.trim()) throw new Error('Nama (ID) wajib diisi.')
      const s = fromLocalInput(form.start)
      const e = fromLocalInput(form.end)
      if (s && e && new Date(e) <= new Date(s)) throw new Error('Waktu "sampai" harus setelah waktu mulai.')
      const old = toForm(c)
      const saved = await patch<Category>(
        'menu_categories',
        c.id,
        {
          name_id: form.name_id.trim(),
          name_en: form.name_en.trim() || form.name_id.trim(),
          subtitle_id: form.subtitle_id.trim() || null,
          subtitle_en: form.subtitle_en.trim() || null,
          starts_at: s,
          ends_at: e,
        },
        c.updated_at,
      )
      setCats([saved])
      expand(null)
      toast({
        text: `${saved.name_id} tersimpan.`,
        undo: async () =>
          setCats([
            await patch<Category>('menu_categories', c.id, {
              name_id: old.name_id, name_en: old.name_en, subtitle_id: old.subtitle_id || null, subtitle_en: old.subtitle_en || null,
              starts_at: c.starts_at, ends_at: c.ends_at,
            }),
          ]),
      })
    })

  const setHighlight = (c: Category, v: boolean) =>
    run(async () => {
      setCats([await patch<Category>('menu_categories', c.id, { is_highlight: v })])
    })

  const del = (c: Category) =>
    run(async () => {
      const saved = await patch<Category>('menu_categories', c.id, { deleted_at: new Date().toISOString() })
      setCats([saved])
      expand(null)
      toast({ text: `${c.name_id} dipindah ke tempat sampah.`, undo: async () => setCats([await patch<Category>('menu_categories', c.id, { deleted_at: null })]) })
    })

  const create = () =>
    run(async () => {
      const max = Math.max(0, ...cats.map((c) => c.sort_order))
      const c = await insert<Category>('menu_categories', { name_id: 'Kategori baru', name_en: 'New category', sort_order: max + 10, is_visible: true })
      ctx.setData((d) => ({ ...d, categories: [...d.categories, c] }))
      expand(c)
      toast({ text: 'Kategori baru dibuat. Ganti namanya, lalu isi dengan menu.' })
    })

  return (
    <>
      <TopBar title="Kategori" sub="Urutan sama dengan menu tamu" help="kategori" />
      <OfflineBar />
      <div className="a-body">
        <button className="btn-fire btn-block" onClick={create} disabled={busy}>
          <IconPlus size={20} stroke={1.6} aria-hidden="true" />
          Kategori baru
        </button>
        <div style={{ height: 14 }} />
        {!open && <Err>{err}</Err>}
        {cats.map((c, k) => {
          const n = count(c)
          const drink = c.chip_label_id ? `${c.chip_label_id}, ` : ''
          if (open === c.id && form)
            return (
              <div className="cat-row exp" key={c.id}>
                <div className="cat-head">
                  <div>
                    <b>{c.name_id}</b>
                    <span>
                      {drink}
                      {n} menu, {c.is_visible ? 'tampil' : 'tersembunyi'}
                    </span>
                  </div>
                  <button className="ib" aria-label="Tutup" onClick={() => expand(null)}>
                    <IconX size={20} stroke={1.6} />
                  </button>
                </div>
                <div className="two">
                  <div className="fld" style={{ marginTop: 4 }}>
                    <label htmlFor="cn">Nama (ID)</label>
                    <input id="cn" className="inp" value={form.name_id} onChange={(e) => setForm({ ...form, name_id: e.target.value })} maxLength={40} />
                  </div>
                  <div className="fld" style={{ marginTop: 4 }}>
                    <label htmlFor="ce">Nama (EN)</label>
                    <input id="ce" className="inp" value={form.name_en} onChange={(e) => setForm({ ...form, name_en: e.target.value })} maxLength={40} />
                  </div>
                </div>
                <div className="fld" style={{ marginTop: 4 }}>
                  <label htmlFor="cs">Subjudul (ID)</label>
                  <input id="cs" className="inp" value={form.subtitle_id} onChange={(e) => setForm({ ...form, subtitle_id: e.target.value })} maxLength={60} />
                </div>
                <div className="fld" style={{ marginTop: 4 }}>
                  <label htmlFor="cse">Subjudul (EN)</label>
                  <input id="cse" className="inp" value={form.subtitle_en} onChange={(e) => setForm({ ...form, subtitle_en: e.target.value })} maxLength={60} />
                </div>
                <div className="two">
                  <div className="fld" style={{ marginTop: 4 }}>
                    <label htmlFor="cst">Tampil mulai</label>
                    <input id="cst" className="inp" type="datetime-local" value={form.start} onChange={(e) => setForm({ ...form, start: e.target.value })} />
                  </div>
                  <div className="fld" style={{ marginTop: 4 }}>
                    <label htmlFor="cen">Sampai</label>
                    <input id="cen" className="inp" type="datetime-local" value={form.end} onChange={(e) => setForm({ ...form, end: e.target.value })} />
                  </div>
                </div>
                <div className="hint">Waktu Jakarta (WIB). Kosongkan untuk kapan saja. Contoh: tampil Jumat 11.00, hilang Minggu 22.00.</div>
                <div className="ai" style={{ gridTemplateColumns: '1fr auto', margin: '10px 0 0' }}>
                  <div>
                    <div className="ai-n">Jadikan kategori Highlight</div>
                    <div className="ai-p plain">Dipasang di atas menu dengan gaya promo</div>
                  </div>
                  <Switch on={c.is_highlight} onLabel="Ya" offLabel="Tidak" disabled={busy} onChange={(v) => setHighlight(c, v)} label="Kategori Highlight" />
                </div>
                <Err>{err}</Err>
                <button className="btn-fire btn-block" style={{ marginTop: 10 }} disabled={busy} onClick={() => save(c)}>
                  Simpan
                </button>
                <button className="btn-ghost btn-block" style={{ marginTop: 8 }} disabled={n > 0 || busy} onClick={() => setAskDel(true)}>
                  <IconTrash size={18} stroke={1.6} aria-hidden="true" />
                  Hapus kategori
                </button>
                {n > 0 && <Lock>Masih ada {n} menu. Pindahkan dulu menunya.</Lock>}
                {askDel && (
                  <Confirm title="Hapus kategori?" text={`${c.name_id} masuk tempat sampah dan bisa dipulihkan selama 30 hari.`} yes="Ya, hapus" danger onYes={() => del(c)} onNo={() => setAskDel(false)} />
                )}
              </div>
            )
          return (
            <div className={`cat-row${c.is_visible ? '' : ' hid'}`} key={c.id}>
              <button className="ai-main" onClick={() => expand(c)} aria-label={`Edit ${c.name_id}`}>
                <b>{c.name_id}</b>
                <span>
                  {drink}
                  {n} menu, {c.is_visible ? 'tampil' : 'tersembunyi'}
                  {c.starts_at || c.ends_at ? ', terjadwal' : ''}
                </span>
              </button>
              <div className="acts">
                <button className="ib" disabled={k === 0 || busy} aria-label="Naik" onClick={() => move(k, -1)}>
                  <IconArrowUp size={20} stroke={1.6} />
                </button>
                <button className="ib" disabled={k === cats.length - 1 || busy} aria-label="Turun" onClick={() => move(k, 1)}>
                  <IconArrowDown size={20} stroke={1.6} />
                </button>
                <button className="ib" disabled={busy} aria-label={c.is_visible ? 'Sembunyikan' : 'Tampilkan'} onClick={() => toggleVisible(c)}>
                  {c.is_visible ? <IconEye size={20} stroke={1.6} /> : <IconEyeOff size={20} stroke={1.6} />}
                </button>
              </div>
            </div>
          )
        })}
        <p className="hint">
          <IconPencil size={13} stroke={1.6} aria-hidden="true" /> Tekan nama kategori untuk ganti nama, subjudul, jadwal atau hapus.
        </p>
      </div>
      <Nav on="kategori" />
    </>
  )
}
