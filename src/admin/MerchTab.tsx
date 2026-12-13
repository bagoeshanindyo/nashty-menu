import { useState } from 'react'
import { IconEye, IconEyeOff, IconPlus } from '@tabler/icons-react'
import { rp } from '../lib/format'
import type { Merch, MerchSettings } from '../lib/types'
import { Photo } from '../guest/cards'
import { quickSet } from './actions'
import { errText, insert, patch } from './api'
import { Err, Lock, Nav, OfflineBar, Switch, TopBar, useAdmin } from './ui'

export default function MerchTab() {
  const ctx = useAdmin()
  const { data, isOwner, go, toast, online } = ctx
  const ms = data.merchSettings
  const [t, setT] = useState({ title_id: ms.title_id, title_en: ms.title_en, subtitle_id: ms.subtitle_id, subtitle_en: ms.subtitle_en })
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const list = data.merch.filter((m) => !m.deleted_at).sort((a, b) => a.sort_order - b.sort_order)
  const shown = list.filter((m) => m.is_visible).length
  const changed = (Object.keys(t) as (keyof typeof t)[]).some((k) => t[k] !== ms[k])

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

  const saveTitles = () =>
    run(async () => {
      const saved = await patch<MerchSettings & { id: number }>('merch_settings', 1, {
        title_id: t.title_id.trim() || 'Nashty Merch',
        title_en: t.title_en.trim() || t.title_id.trim() || 'Nashty Merch',
        subtitle_id: t.subtitle_id.trim(),
        subtitle_en: t.subtitle_en.trim(),
      })
      ctx.setData((d) => ({ ...d, merchSettings: saved }))
      toast({ text: 'Judul merch tersimpan.' })
    })

  const add = () =>
    run(async () => {
      const m = await insert<Merch>('merch_items', { name_id: 'Merch baru', name_en: 'New merch', is_visible: false, sort_order: list.length + 1 })
      ctx.setData((d) => ({ ...d, merch: [...d.merch, m] }))
      go(`merch/${m.id}`)
    })

  const fld = (k: keyof typeof t, label: string) => (
    <div className="fld" style={{ marginTop: k.startsWith('title') ? 0 : undefined }}>
      <label htmlFor={k}>{label}</label>
      <input id={k} className="inp" value={t[k]} disabled={!isOwner} onChange={(e) => setT({ ...t, [k]: e.target.value })} maxLength={40} />
    </div>
  )

  return (
    <>
      <TopBar title="Merch" sub="Bagian bawah menu tamu" help="merch" />
      <OfflineBar />
      <div className="a-body">
        <div className="two">
          {fld('title_id', 'Judul (ID)')}
          {fld('title_en', 'Judul (EN)')}
        </div>
        <div className="two">
          {fld('subtitle_id', 'Subjudul (ID)')}
          {fld('subtitle_en', 'Subjudul (EN)')}
        </div>
        <div className="hint">Kalau tidak ada merch yang tampil, bagian ini otomatis disembunyikan dari tamu.</div>
        {isOwner && changed && (
          <button className="btn-fire btn-block" style={{ marginTop: 8 }} disabled={busy} onClick={saveTitles}>
            Simpan judul
          </button>
        )}

        <div className="grp-h">
          Barang
          <span>
            {list.length} barang, {shown} tampil
          </span>
        </div>
        {list.map((m) => (
          <div className={`ai${m.available ? '' : ' so'}`} key={m.id}>
            <Photo url={m.image_url} alt={m.name_id} icon={18} />
            <button className="ai-main" onClick={() => go(`merch/${m.id}`)} aria-label={`Edit ${m.name_id}`}>
              <div className="ai-n">{m.name_id}</div>
              <div className="ai-p">{m.price ? rp(m.price) : 'Tanya kasir'}</div>
              {!m.is_visible && (
                <span className="ai-w">
                  <IconEyeOff size={13} stroke={1.6} aria-hidden="true" />
                  tersembunyi
                </span>
              )}
            </button>
            <div className="acts col">
              <Switch on={m.available} label={m.name_id} onChange={(v) => quickSet(ctx, 'merch', [m], { available: v }, `${m.name_id} ditandai ${v ? 'Tersedia' : 'Habis'}.`)} />
              <button
                className="ib"
                aria-label={m.is_visible ? `Sembunyikan ${m.name_id}` : `Tampilkan ${m.name_id}`}
                onClick={() => quickSet(ctx, 'merch', [m], { is_visible: !m.is_visible }, `${m.name_id} ${m.is_visible ? 'disembunyikan' : 'tampil di menu'}.`)}
              >
                {m.is_visible ? <IconEye size={20} stroke={1.6} /> : <IconEyeOff size={20} stroke={1.6} />}
              </button>
            </div>
          </div>
        ))}
        <Err>{err}</Err>
        <button className="btn-fire btn-block" style={{ marginTop: 6 }} disabled={!isOwner || busy} onClick={add}>
          <IconPlus size={20} stroke={1.6} aria-hidden="true" />
          Tambah merch
        </button>
        <Lock>Tambah, hapus dan ganti judul merch hanya untuk Owner.</Lock>
      </div>
      <Nav on="merch" />
    </>
  )
}
