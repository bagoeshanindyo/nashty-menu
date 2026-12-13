import { useCallback, useEffect, useState } from 'react'
import { IconArrowBackUp, IconLogout, IconTrash, IconUserPlus } from '@tabler/icons-react'
import { ago, rp } from '../lib/format'
import { addStaff, db, errText, loadLog, loadStaff, patch, removeStaff, restoreChange, type LogRow, type Role, type Staff, type Table } from './api'
import { Confirm, Err, Lock, Nav, OfflineBar, roleLabel, TopBar, useAdmin } from './ui'

const AUDIT = ['updated_at', 'updated_by', 'updated_by_name', 'deleted_by_name']
const FIELD: Record<string, string> = {
  name_id: 'nama', name_en: 'nama EN', desc_id: 'deskripsi', desc_en: 'deskripsi EN', price: 'harga', sizes: 'ukuran',
  price_note: 'catatan porsi', price_wings: 'harga sayap', category_id: 'kategori', tags: 'tag', heat_min: 'level pedas',
  heat_max: 'level pedas', options_id: 'pilihan', options_en: 'pilihan EN', addon_note_id: 'tambahan', addon_note_en: 'tambahan EN',
  time_note_id: 'catatan jam', time_note_en: 'catatan jam EN', is_highlight: 'Highlight', highlight_order: 'urutan Highlight',
  highlight_badge: 'badge', sort_order: 'urutan', subtitle_id: 'subjudul', subtitle_en: 'subjudul EN', starts_at: 'jadwal',
  ends_at: 'jadwal', title_id: 'judul', title_en: 'judul EN', subtitle: 'subjudul', highlight_title_id: 'judul Highlight',
  highlight_title_en: 'judul Highlight EN', promo_price: 'harga promo', promo_starts_at: 'jadwal promo', promo_ends_at: 'jadwal promo',
}
const KIND: Record<Table, string> = {
  menu_items: 'Menu', menu_categories: 'Kategori', merch_items: 'Merch', app_settings: 'Highlight', merch_settings: 'Judul merch',
}

function describe(r: LogRow): string {
  const who = r.label ?? KIND[r.table_name]
  if (r.action === 'insert') return `${who}: dibuat`
  if (r.action === 'delete') return `${who}: dihapus permanen`
  const o = r.old_data ?? {}
  const n = r.new_data ?? {}
  const keys = Object.keys(n).filter((k) => !AUDIT.includes(k) && JSON.stringify(n[k]) !== JSON.stringify(o[k]))
  const parts: string[] = []
  for (const k of keys) {
    if (k === 'available') parts.push(n[k] ? 'Tersedia' : 'Habis')
    else if (k === 'is_visible') parts.push(n[k] ? 'ditayangkan' : 'disembunyikan')
    else if (k === 'deleted_at') parts.push(n[k] ? 'dipindah ke tempat sampah' : 'dipulihkan')
    else if (k === 'image_url') parts.push(n[k] ? 'foto diganti' : 'foto dihapus')
    else if (k === 'image_prev') continue
    else if (k === 'promo_active') parts.push(n[k] ? 'promo ditayangkan' : 'promo dimatikan')
    else if (k === 'price' && typeof o[k] === 'number' && typeof n[k] === 'number') parts.push(`harga ${rp(o[k] as number)} jadi ${rp(n[k] as number)}`)
    else if (k === 'promo_price' && typeof n[k] === 'number') parts.push(`harga promo ${rp(n[k] as number)}`)
    else parts.push(`${FIELD[k] ?? k} diubah`)
  }
  return `${who}: ${[...new Set(parts)].join(', ') || 'diubah'}`
}

const DAY = 86_400_000

export default function More() {
  const ctx = useAdmin()
  const { data, isOwner, me, now, toast, reload, logout, online } = ctx
  const [log, setLog] = useState<LogRow[] | null>(null)
  const [staff, setStaff] = useState<Staff[] | null>(null)
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  const [ask, setAsk] = useState<string | null>(null)
  const [nf, setNf] = useState({ email: '', name: '', role: 'operator' as Role })
  const [pw, setPw] = useState('')
  const [pwMsg, setPwMsg] = useState('')

  const refresh = useCallback(async () => {
    if (!isOwner) return
    try {
      const [l, s] = await Promise.all([loadLog(), loadStaff()])
      setLog(l)
      setStaff(s)
    } catch (e) {
      setErr(errText(e))
    }
  }, [isOwner])
  useEffect(() => {
    refresh()
  }, [refresh, data])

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
      setAsk(null)
    }
  }

  const trash = [
    ...data.items.filter((i) => i.deleted_at).map((i) => ({ table: 'menu_items' as const, id: i.id, name: i.name_id, kind: 'Menu', at: i.deleted_at as string, by: i.deleted_by_name })),
    ...data.categories.filter((c) => c.deleted_at).map((c) => ({ table: 'menu_categories' as const, id: c.id, name: c.name_id, kind: 'Kategori', at: c.deleted_at as string, by: c.deleted_by_name })),
    ...data.merch.filter((m) => m.deleted_at).map((m) => ({ table: 'merch_items' as const, id: m.id, name: m.name_id, kind: 'Merch', at: m.deleted_at as string, by: m.deleted_by_name })),
  ].sort((a, b) => b.at.localeCompare(a.at))

  const restore = (t: (typeof trash)[number]) =>
    run(async () => {
      await patch(t.table, t.id, { deleted_at: null })
      await reload()
      toast({ text: `${t.name} dipulihkan.` })
    })

  const undoLog = (r: LogRow) =>
    run(async () => {
      await restoreChange(r.id)
      await reload()
      await refresh()
      toast({ text: 'Perubahan dikembalikan.' })
    })

  const add = () =>
    run(async () => {
      if (!/^\S+@\S+\.\S+$/.test(nf.email.trim())) throw new Error('Email belum benar.')
      if (!nf.name.trim()) throw new Error('Isi nama yang tampil di riwayat, misal "Kasir 2".')
      await addStaff(nf.email.trim(), nf.name.trim(), nf.role)
      setNf({ email: '', name: '', role: 'operator' })
      await refresh()
      toast({ text: 'Akun staf disimpan.' })
    })

  const changePw = async () => {
    setPwMsg('')
    if (pw.length < 8) return setPwMsg('Password minimal 8 karakter.')
    const c = await db()
    const { error } = await c.auth.updateUser({ password: pw })
    setPw('')
    setPwMsg(error ? 'Gagal mengganti password. Coba lagi.' : 'Password sudah diganti.')
  }

  return (
    <>
      <TopBar title="Lainnya" sub="Tempat sampah dan riwayat" help="lainnya" />
      <OfflineBar />
      <div className="a-body">
        <Err>{err}</Err>
        <div className="grp-h" style={{ marginTop: 0 }}>
          Tempat sampah<span>disimpan 30 hari</span>
        </div>
        {trash.length === 0 && <p className="hint">Kosong.</p>}
        {trash.map((t) => {
          const left = Math.min(30, Math.max(0, 30 - Math.floor((now - new Date(t.at).getTime()) / DAY)))
          return (
            <div className="hist" key={t.id}>
              <div>
                <b>{t.name}</b>
                <span>
                  {t.kind}, dihapus {t.by ?? 'staf'}, {ago(t.at, now)}. Hilang permanen {left} hari lagi.
                </span>
              </div>
              <button className="btn-ghost" disabled={!isOwner || busy} onClick={() => restore(t)}>
                <IconArrowBackUp size={16} stroke={1.6} aria-hidden="true" />
                Pulihkan
              </button>
            </div>
          )
        })}

        <div className="grp-h" style={{ marginTop: 28 }}>
          Riwayat perubahan<span>50 terakhir</span>
        </div>
        {!isOwner && <Lock>Riwayat dan Kembalikan hanya untuk Owner. Salah tekan? Pakai "Batalkan" di bawah layar dalam 10 detik.</Lock>}
        {isOwner && log === null && <p className="hint">Memuat...</p>}
        {log?.map((r) => (
          <div className="hist" key={r.id}>
            <div>
              <b>{describe(r)}</b>
              <span>
                {r.actor_name ?? 'Sistem'}, {ago(r.at, now)}
              </span>
            </div>
            {r.old_data && r.action !== 'insert' && (
              <button className="btn-ghost" disabled={busy} onClick={() => setAsk(`log-${r.id}`)}>
                <IconArrowBackUp size={16} stroke={1.6} aria-hidden="true" />
                Kembalikan
              </button>
            )}
            {ask === `log-${r.id}` && (
              <div style={{ gridColumn: '1 / -1' }}>
                <Confirm title="Kembalikan perubahan ini?" text={`${r.label ?? 'Data'} kembali seperti sebelum perubahan ini. Perubahan setelahnya pada data yang sama ikut tertimpa.`} yes="Ya, kembalikan" onYes={() => undoLog(r)} onNo={() => setAsk(null)} />
              </div>
            )}
          </div>
        ))}

        <div className="grp-h" style={{ marginTop: 28 }}>
          Akun staf<span>khusus Owner</span>
        </div>
        {!isOwner && <Lock>Akun staf hanya bisa dikelola Owner.</Lock>}
        {staff?.map((s) => (
          <div className="hist" key={s.user_id}>
            <div>
              <b>{s.display_name}</b>
              <span>
                {roleLabel(s.role)}, {s.email}
              </span>
            </div>
            {s.user_id !== me.user_id && (
              <button className="btn-ghost" disabled={busy} onClick={() => setAsk(`staff-${s.user_id}`)} aria-label={`Cabut akses ${s.display_name}`}>
                <IconTrash size={16} stroke={1.6} aria-hidden="true" />
                Cabut
              </button>
            )}
            {ask === `staff-${s.user_id}` && (
              <div style={{ gridColumn: '1 / -1' }}>
                <Confirm title="Cabut akses?" text={`${s.display_name} tidak bisa masuk dashboard lagi. Bisa ditambahkan lagi nanti.`} yes="Ya, cabut" danger onYes={() => run(async () => { await removeStaff(s.user_id); await refresh() })} onNo={() => setAsk(null)} />
              </div>
            )}
          </div>
        ))}
        {isOwner && (
          <div className="box">
            <h4>Tambah staf</h4>
            <p>Buat user-nya dulu di Supabase (Authentication, Add user), lalu daftarkan email yang sama di sini.</p>
            <div className="fld">
              <label htmlFor="se">Email</label>
              <input id="se" className="inp" type="email" value={nf.email} onChange={(e) => setNf({ ...nf, email: e.target.value })} />
            </div>
            <div className="fld">
              <label htmlFor="sn">Nama di riwayat</label>
              <input id="sn" className="inp" placeholder="misal Kasir 2" value={nf.name} onChange={(e) => setNf({ ...nf, name: e.target.value })} maxLength={30} />
            </div>
            <div className="fld">
              <label>Peran</label>
              <div className="seg">
                {(['operator', 'owner'] as Role[]).map((r) => (
                  <button key={r} className={nf.role === r ? 'on' : ''} aria-pressed={nf.role === r} onClick={() => setNf({ ...nf, role: r })}>
                    {roleLabel(r)}
                  </button>
                ))}
              </div>
            </div>
            <button className="btn-fire btn-block" style={{ marginTop: 14 }} disabled={busy} onClick={add}>
              <IconUserPlus size={18} stroke={1.6} aria-hidden="true" />
              Simpan akun
            </button>
          </div>
        )}

        <div className="grp-h" style={{ marginTop: 28 }}>
          Akun saya<span>{me.email}</span>
        </div>
        <div className="fld" style={{ marginTop: 0 }}>
          <label htmlFor="np">Password baru</label>
          <input id="np" className="inp" type="password" autoComplete="new-password" value={pw} onChange={(e) => setPw(e.target.value)} />
          <div className="hint">{pwMsg || 'Minimal 8 karakter.'}</div>
        </div>
        <button className="btn-ghost btn-block" style={{ marginTop: 8 }} disabled={!pw} onClick={changePw}>
          Ganti password
        </button>
        <button className="btn-ghost btn-block" style={{ marginTop: 8 }} onClick={logout}>
          <IconLogout size={18} stroke={1.6} aria-hidden="true" />
          Logout
        </button>
        <div style={{ height: 60 }} />
      </div>
      <Nav on="lainnya" />
    </>
  )
}
