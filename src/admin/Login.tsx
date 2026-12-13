import { useState, type FormEvent } from 'react'
import { IconLock, IconPlus } from '@tabler/icons-react'
import { db } from './api'
import { Err } from './ui'

export default function Login({ onLoggedIn }: { onLoggedIn: () => void }) {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const [info, setInfo] = useState('')

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (busy) return
    setErr('')
    setInfo('')
    if (!email.trim() || !password) {
      setErr('Isi email dan password dulu.')
      return
    }
    setBusy(true)
    try {
      const c = await db()
      const { error } = await c.auth.signInWithPassword({ email: email.trim(), password })
      if (error) setErr(/invalid/i.test(error.message) ? 'Email atau password salah.' : 'Belum bisa masuk. Coba lagi sebentar.')
      else onLoggedIn()
    } catch {
      setErr('Tidak bisa terhubung. Periksa internet lalu coba lagi.')
    } finally {
      setBusy(false)
    }
  }

  const reset = async () => {
    setErr('')
    setInfo('')
    if (!email.trim()) {
      setErr('Tulis email kamu dulu di atas, lalu tekan lagi.')
      return
    }
    setBusy(true)
    try {
      const c = await db()
      await c.auth.resetPasswordForEmail(email.trim(), { redirectTo: `${window.location.origin}/admin` })
      setInfo('Kalau email ini terdaftar, link untuk ganti password sudah dikirim. Cek inbox dan folder spam.')
    } catch {
      setErr('Tidak bisa terhubung. Periksa internet lalu coba lagi.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="page admin">
      <form className="login" onSubmit={submit} noValidate>
        <div className="logo big">
          <img src="/icons/logo-256.webp" alt="Nashty" width={88} height={88} />
          <div className="brand">NASHTY</div>
        </div>
        <h1>Masuk dashboard</h1>
        <p>Khusus staf Nashty.</p>
        <div className="fld">
          <label htmlFor="em">Email</label>
          <input id="em" className="inp" type="email" autoComplete="username" placeholder="nama@email.com" value={email} onChange={(e) => setEmail(e.target.value)} />
          <div className="hint">Satu akun per orang. Jangan pakai akun bersama.</div>
        </div>
        <div className="fld">
          <label htmlFor="pw">Password</label>
          <input id="pw" className="inp" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />
        </div>
        <Err>{err}</Err>
        {info && <div className="hint ok-note">{info}</div>}
        <button className="btn-fire btn-block" style={{ marginTop: 20 }} disabled={busy}>
          {busy ? 'Memproses...' : 'Masuk'}
        </button>
        <button type="button" className="btn-ghost btn-block" style={{ marginTop: 10 }} onClick={reset} disabled={busy}>
          Lupa password? Kirim link ke email
        </button>
        <div className="lockline">
          <IconLock size={16} stroke={1.6} aria-hidden="true" />
          Tetap masuk 30 hari di HP ini.
        </div>
        <div className="pwa" style={{ marginTop: 30 }}>
          <IconPlus size={20} stroke={1.6} className="ic" aria-hidden="true" />
          <div>Tips: tambahkan dashboard ke layar utama HP lewat menu browser, "Tambahkan ke layar utama".</div>
        </div>
      </form>
    </div>
  )
}
