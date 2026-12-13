import { useMemo } from 'react'
import qrcode from 'qrcode-generator'
import { IconPrinter } from '@tabler/icons-react'
import './qr.css'
import { SITE_URL } from '../config'

export default function Qr() {
  const url = SITE_URL
  const svg = useMemo(() => {
    const qr = qrcode(0, 'M')
    qr.addData(url)
    qr.make()
    return qr.createSvgTag({ cellSize: 8, margin: 0, scalable: true })
  }, [url])
  return (
    <div className="page qr-wrap">
      <div className="logo big">
        <img src="/icons/logo-256.webp" alt="Nashty" width={88} height={88} />
        <div className="brand">NASHTY</div>
      </div>
      <div className="qr" role="img" aria-label={`QR code ${url}`} dangerouslySetInnerHTML={{ __html: svg }} />
      <h1>Scan untuk lihat menu</h1>
      <p>Scan to see the menu</p>
      <p className="qr-url">{url.replace(/^https?:\/\//, '').replace(/\/$/, '')}</p>
      <button className="btn-ghost no-print" onClick={() => window.print()}>
        <IconPrinter size={20} stroke={1.6} aria-hidden="true" />
        Cetak
      </button>
    </div>
  )
}
