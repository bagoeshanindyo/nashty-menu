import { useMemo, useState } from 'react'
import { IconAlertTriangle, IconCheck, IconEye, IconEyeOff, IconLock, IconLogout, IconPlus, IconRefresh, IconSearch, IconX } from '@tabler/icons-react'
import { endsIn, rp } from '../lib/format'
import { promoLive } from '../lib/menu'
import type { Item } from '../lib/types'
import { Photo } from '../guest/cards'
import { quickSet } from './actions'
import { Confirm, Lock, Nav, OfflineBar, Switch, TopBar, useAdmin } from './ui'

const RULES: [string, boolean][] = [
  ['Proses pesanan (terima, siap, selesai, tolak)', true],
  ['Saklar Tersedia / Habis', true],
  ['Upload / ganti foto', true],
  ['Pilih Highlight', true],
  ['Nyalakan / matikan promo', true],
  ['Ubah harga & tanggal promo (dalam batas)', true],
  ['Ubah harga normal', false],
  ['Tambah / hapus menu', false],
  ['Buat / hapus kategori', false],
  ['Kelola akun', false],
  ['Lihat riwayat perubahan', false],
]

export function priceText(i: Item): string {
  return i.sizes && i.sizes.length > 0 ? i.sizes.map((s) => rp(s.price)).join(' / ') : rp(i.price)
}

export default function Home() {
  const ctx = useAdmin()
  const { data, me, isOwner, now, go, logout } = ctx
  const [q, setQ] = useState('')
  const [askAll, setAskAll] = useState(false)

  const live = useMemo(() => data.items.filter((i) => !i.deleted_at), [data.items])
  const sold = live.filter((i) => !i.available)
  const promos = live.filter((i) => promoLive(i, now))
  const noPhoto = live.filter((i) => !i.image_url).length
  const query = q.trim().toLowerCase()

  const groups = useMemo(
    () =>
      data.categories
        .filter((c) => !c.deleted_at)
        .sort((a, b) => a.sort_order - b.sort_order)
        .map((c) => ({
          c,
          items: live
            .filter((i) => i.category_id === c.id)
            .filter((i) => !query || i.name_id.toLowerCase().includes(query) || i.name_en.toLowerCase().includes(query))
            .sort((a, b) => a.sort_order - b.sort_order),
        }))
        .filter((g) => g.items.length > 0 || !query),
    [data.categories, live, query],
  )

  const toggle = (i: Item, on: boolean) =>
    quickSet(ctx, 'items', [i], { available: on }, `${i.name_id} ditandai ${on ? 'Tersedia' : 'Habis'}.`)

  const allAvailable = async () => {
    setAskAll(false)
    await quickSet(ctx, 'items', sold, { available: true }, `${sold.length} menu kembali Tersedia.`)
  }

  return (
    <>
      <TopBar title="Dashboard" sub={`Masuk sebagai ${me.display_name}`} help="menu" />
      <OfflineBar />
      <div className="a-body">
        <div className="kpis">
          <div className={`kpi${sold.length ? ' hot' : ''}`}>
            <b>{sold.length}</b>
            <span>menu habis</span>
          </div>
          <div className="kpi">
            <b>{promos.length}</b>
            <span>promo aktif</span>
          </div>
          <div className="kpi">
            <b>{noPhoto}</b>
            <span>menu tanpa foto</span>
          </div>
        </div>
        <div className="kpi-sub">
          {promos.length === 0
            ? 'Belum ada promo berjalan.'
            : promos.map((p) => `${p.name_id}${p.promo_ends_at ? `, ${endsIn(p.promo_ends_at, now)}` : ', tanpa batas waktu'}`).join('. ') + '.'}
        </div>
        <div className="a-actions">
          <a className="btn-ghost" href="/" target="_blank" rel="noopener">
            <IconEye size={18} stroke={1.6} aria-hidden="true" />
            Preview
          </a>
          <button className="btn-ghost" onClick={() => setAskAll(true)} disabled={sold.length === 0}>
            <IconRefresh size={18} stroke={1.6} aria-hidden="true" />
            Semua tersedia
          </button>
          {isOwner ? (
            <button className="btn-ghost" onClick={() => go('edit/new')}>
              <IconPlus size={18} stroke={1.6} aria-hidden="true" />
              Tambah menu
            </button>
          ) : (
            <button className="btn-ghost" disabled title="Hanya owner">
              <IconLock size={18} stroke={1.6} aria-hidden="true" />
              Tambah menu
            </button>
          )}
          <button className="btn-ghost" onClick={logout}>
            <IconLogout size={18} stroke={1.6} aria-hidden="true" />
            Logout
          </button>
        </div>
        {askAll && (
          <Confirm
            title="Semua jadi tersedia?"
            text={`${sold.length} menu yang sekarang Habis akan tampil Tersedia lagi: ${sold.map((s) => s.name_id).join(', ')}.`}
            yes="Ya, semua tersedia"
            onYes={allAvailable}
            onNo={() => setAskAll(false)}
          />
        )}
        {!isOwner && <Lock>Tambah, hapus dan ubah harga normal hanya untuk Owner.</Lock>}

        <label className="search" style={{ marginTop: 14 }}>
          <IconSearch size={20} stroke={1.6} aria-hidden="true" />
          <input type="search" placeholder="Cari menu" aria-label="Cari menu" value={q} onChange={(e) => setQ(e.target.value)} />
          {q && (
            <button className="ib-clear" onClick={() => setQ('')} aria-label="Hapus pencarian">
              <IconX size={18} stroke={1.6} />
            </button>
          )}
        </label>
        {query && groups.length === 0 && <div className="empty">Tidak ketemu. Coba kata lain.</div>}

        {groups.map(({ c, items }) => (
          <section key={c.id}>
            <div className="grp-h">
              {c.name_id}
              <span>
                {items.length} menu{c.is_visible ? '' : ', kategori tersembunyi'}
              </span>
            </div>
            {items.map((i) => (
              <div className={`ai${i.available ? '' : ' so'}`} key={i.id}>
                <Photo url={i.image_url} alt={i.name_id} icon={18} />
                <button className="ai-main" onClick={() => go(`edit/${i.id}`)} aria-label={`Edit ${i.name_id}`}>
                  <div className="ai-n">{i.name_id}</div>
                  <div className="ai-p">
                    {priceText(i)}
                    {i.price_verify && (
                      <span className="ai-w">
                        <IconAlertTriangle size={13} stroke={1.6} aria-hidden="true" />
                        cek harga
                      </span>
                    )}
                  </div>
                  {!i.is_visible && (
                    <span className="ai-w">
                      <IconEyeOff size={13} stroke={1.6} aria-hidden="true" />
                      tersembunyi
                    </span>
                  )}
                </button>
                <Switch on={i.available} onChange={(v) => toggle(i, v)} label={i.name_id} />
              </div>
            ))}
          </section>
        ))}

        {!isOwner && (
          <div className="box">
            <h4>Owner vs Operator</h4>
            <table className="cmp">
              <thead>
                <tr>
                  <th />
                  <th>Owner</th>
                  <th>Operator</th>
                </tr>
              </thead>
              <tbody>
                {RULES.map(([t, op]) => (
                  <tr key={t}>
                    <td>{t}</td>
                    <td className="yes">
                      <IconCheck size={18} stroke={1.6} aria-label="boleh" />
                    </td>
                    <td className={op ? 'yes' : 'no'}>{op ? <IconCheck size={18} stroke={1.6} aria-label="boleh" /> : <IconX size={18} stroke={1.6} aria-label="tidak" />}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
      <Nav on="menu" />
    </>
  )
}
