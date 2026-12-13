import { useState } from 'react'
import { IconPhoto, IconX } from '@tabler/icons-react'

const TOPICS: Record<string, { name: string; steps: [string, string][] }> = {
  menu: {
    name: 'Dashboard',
    steps: [
      ['Cari menunya', 'Ketik nama menu di kotak cari, atau gulir ke kategorinya.'],
      ['Geser saklar', 'Tersedia = bisa dipesan. Habis = abu-abu di menu tamu. Langsung tersimpan.'],
      ['Salah tekan?', 'Tekan "Batalkan" di bawah layar dalam 10 detik, atau minta Owner buka Lainnya, Riwayat, lalu "Kembalikan".'],
    ],
  },
  edit: {
    name: 'Edit menu',
    steps: [
      ['Ganti foto', 'Tekan Kamera atau Galeri. Geser foto untuk atur potongan. Foto dikecilkan otomatis.'],
      ['Ubah isian', 'Kartu di atas langsung menunjukkan hasilnya untuk tamu. Isian disimpan di HP walau tab tertutup.'],
      ['Tekan Simpan', 'Tunggu tulisan "Tersimpan". Kalau gagal, isian tidak hilang, tekan Simpan lagi.'],
    ],
  },
  highlight: {
    name: 'Highlight dan promo',
    steps: [
      ['Pilih menu Highlight', 'Maksimal 6. Atur urutan dengan panah, pilih badge untuk tiap menu.'],
      ['Ketik harga promo', 'Harga normal diambil otomatis. Kartu, persen hemat dan kalimat konfirmasi langsung berubah.'],
      ['Tayangkan', 'Isi waktu berakhir kalau perlu. Setelah lewat, harga kembali normal sendiri.'],
    ],
  },
  kategori: {
    name: 'Kategori',
    steps: [
      ['Atur urutan', 'Panah naik / turun. Urutan sama dengan menu tamu.'],
      ['Tampil atau sembunyi', 'Tekan ikon mata. Kategori kosong tidak tampil di menu tamu.'],
      ['Ganti nama atau jadwal', 'Tekan nama kategori. Hapus hanya bisa kalau kategorinya sudah kosong.'],
    ],
  },
  merch: {
    name: 'Merch',
    steps: [
      ['Atur stok', 'Saklar Tersedia / Habis sama seperti menu makanan.'],
      ['Tampil di menu', 'Ikon mata menampilkan atau menyembunyikan barang dari menu tamu.'],
      ['Harga kosong', 'Kalau harga dikosongkan, tamu melihat "Tanya kasir".'],
    ],
  },
  lainnya: {
    name: 'Lainnya',
    steps: [
      ['Tempat sampah', 'Yang dihapus disimpan 30 hari. Tekan "Pulihkan" untuk mengembalikan.'],
      ['Riwayat', '50 perubahan terakhir: siapa dan kapan. "Kembalikan" membatalkan satu perubahan.'],
      ['Akun staf', 'Satu akun per orang. Owner menambah atau mencabut akses di sini.'],
    ],
  },
}

function Shot({ src, n }: { src: string; n: number }) {
  const [ok, setOk] = useState(true)
  if (!ok)
    return (
      <div className="shot">
        <IconPhoto size={18} stroke={1.6} aria-hidden="true" />
        Langkah {n}
      </div>
    )
  return <img className="shot-img" src={src} alt={`Contoh langkah ${n}`} loading="lazy" onError={() => setOk(false)} />
}

export default function Help({ topic }: { topic: string }) {
  const t = TOPICS[topic] ?? TOPICS.menu
  const key = TOPICS[topic] ? topic : 'menu'
  const back = () => {
    if (window.history.length > 1) window.history.back()
    else window.location.hash = '/menu'
  }
  return (
    <>
      <div className="a-top">
        <button className="ib" aria-label="Kembali" onClick={back}>
          <IconX size={22} stroke={1.6} />
        </button>
        <h2>
          Bantuan<small>Layar: {t.name}</small>
        </h2>
      </div>
      <div className="a-body">
        {t.steps.map(([title, text], i) => (
          <div className="help-step" key={title}>
            <span className="n">{i + 1}</span>
            <div>
              <b>{title}</b>
              <p>{text}</p>
              <Shot src={`/help/${key}-${i + 1}.webp`} n={i + 1} />
            </div>
          </div>
        ))}
        <button className="btn-fire btn-block" style={{ marginTop: 26 }} onClick={back}>
          Mengerti
        </button>
      </div>
    </>
  )
}
