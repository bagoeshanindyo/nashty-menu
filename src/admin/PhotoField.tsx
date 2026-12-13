import { useEffect, useRef, useState, type PointerEvent } from 'react'
import { IconCamera, IconFlame, IconPhoto, IconTrash } from '@tabler/icons-react'
import { uploadPhoto } from './api'
import { checkFile, compress, decode } from './photo'
import { Err } from './ui'

export type PhotoState =
  | { kind: 'keep' }
  | { kind: 'remove' }
  | { kind: 'new'; img: ImageBitmap; src: string; x: number; y: number }

// Uploads a new photo (if any) and returns the fields to save. The old photo address is kept in image_prev.
export async function photoFields(p: PhotoState, folder: string, current: string | null, ratio: number) {
  if (p.kind === 'keep') return {}
  if (p.kind === 'remove') return { image_url: null, image_prev: current }
  const blob = await compress(p.img, ratio, p.x, p.y)
  const url = await uploadPhoto(folder, blob)
  return { image_url: url, image_prev: current }
}

export function PhotoField({ current, ratio, value, onChange, alt }: {
  current: string | null
  ratio: number
  value: PhotoState
  onChange: (p: PhotoState) => void
  alt: string
}) {
  const cam = useRef<HTMLInputElement>(null)
  const gal = useRef<HTMLInputElement>(null)
  const drag = useRef<{ px: number; py: number; x: number; y: number } | null>(null)
  const box = useRef<HTMLDivElement>(null)
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)

  const src = value.kind === 'new' ? value.src : null
  useEffect(() => () => {
    if (src) URL.revokeObjectURL(src)
  }, [src])

  const pick = async (f: File | undefined) => {
    setErr('')
    if (!f) return
    const bad = checkFile(f)
    if (bad) {
      setErr(bad)
      return
    }
    setBusy(true)
    try {
      const img = await decode(f)
      onChange({ kind: 'new', img, src: URL.createObjectURL(f), x: 0.5, y: 0.5 })
    } catch (e) {
      setErr((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  const shown = value.kind === 'new' ? value.src : value.kind === 'remove' ? null : current
  const freeX = value.kind === 'new' && value.img.width / value.img.height > ratio
  const onDown = (e: PointerEvent) => {
    if (value.kind !== 'new') return
    drag.current = { px: e.clientX, py: e.clientY, x: value.x, y: value.y }
    ;(e.target as Element).setPointerCapture(e.pointerId)
  }
  const onMove = (e: PointerEvent) => {
    if (value.kind !== 'new' || !drag.current || !box.current) return
    const w = box.current.clientWidth
    const clamp = (n: number) => Math.min(1, Math.max(0, n))
    if (freeX) onChange({ ...value, x: clamp(drag.current.x - (e.clientX - drag.current.px) / w) })
    else onChange({ ...value, y: clamp(drag.current.y - (e.clientY - drag.current.py) / w) })
  }

  return (
    <div className="fld">
      <label>Foto</label>
      <div
        ref={box}
        className={`crop${value.kind === 'new' ? ' live' : ''}`}
        style={{ aspectRatio: String(ratio) }}
        onPointerDown={onDown}
        onPointerMove={onMove}
        onPointerUp={() => (drag.current = null)}
      >
        {shown ? (
          <img
            src={shown}
            alt={alt}
            draggable={false}
            style={value.kind === 'new' ? { objectPosition: `${value.x * 100}% ${value.y * 100}%` } : undefined}
          />
        ) : (
          <IconFlame size={48} stroke={1.4} aria-hidden="true" />
        )}
        {value.kind === 'new' && <small>Geser untuk atur potongan</small>}
      </div>
      <input ref={cam} type="file" accept="image/*" capture="environment" hidden onChange={(e) => { pick(e.target.files?.[0]); e.target.value = '' }} />
      <input ref={gal} type="file" accept="image/*" hidden onChange={(e) => { pick(e.target.files?.[0]); e.target.value = '' }} />
      <div className="two" style={{ marginTop: 8 }}>
        <button type="button" className="btn-ghost" onClick={() => cam.current?.click()} disabled={busy}>
          <IconCamera size={18} stroke={1.6} aria-hidden="true" />
          Kamera
        </button>
        <button type="button" className="btn-ghost" onClick={() => gal.current?.click()} disabled={busy}>
          <IconPhoto size={18} stroke={1.6} aria-hidden="true" />
          Galeri
        </button>
      </div>
      <button
        type="button"
        className="btn-ghost btn-block"
        style={{ marginTop: 8 }}
        disabled={!shown}
        onClick={() => onChange(value.kind === 'new' ? { kind: 'keep' } : { kind: 'remove' })}
      >
        <IconTrash size={18} stroke={1.6} aria-hidden="true" />
        {value.kind === 'new' ? 'Batal pakai foto ini' : 'Hapus foto'}
      </button>
      <Err>{err}</Err>
      <div className="hint">
        {busy ? 'Membaca foto...' : `Foto otomatis dipotong ${ratio === 1 ? 'persegi' : '4:3'} dan dikecilkan (WebP, maks 120 KB). Foto lama disimpan.`}
      </div>
    </div>
  )
}
