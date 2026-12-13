// Photo handling in the browser: check the file, crop to the slot ratio, compress to WebP (JPEG fallback).

export const MAX_INPUT_MB = 25
const TARGET_BYTES = 120 * 1024

export function checkFile(f: File): string | null {
  if (!f.type.startsWith('image/')) return 'File ini bukan foto. Pilih foto JPG, PNG atau WebP.'
  if (/image\/(svg|gif)/.test(f.type)) return 'Pakai foto JPG, PNG atau WebP, bukan SVG atau GIF.'
  if (f.size > MAX_INPUT_MB * 1024 * 1024) return `Foto terlalu besar (${Math.round(f.size / 1024 / 1024)} MB). Maksimal ${MAX_INPUT_MB} MB.`
  return null
}

export async function decode(f: File): Promise<ImageBitmap> {
  try {
    return await createImageBitmap(f, { imageOrientation: 'from-image' })
  } catch {
    throw new Error('Foto tidak bisa dibaca. Coba foto lain atau ambil ulang dengan kamera.')
  }
}

const toBlob = (c: HTMLCanvasElement, type: string, q: number) =>
  new Promise<Blob | null>((ok) => c.toBlob(ok, type, q))

// pos: 0..1 for where the crop window sits along the free axis (0.5 = centre).
export async function compress(img: ImageBitmap, ratio: number, posX: number, posY: number): Promise<Blob> {
  const srcRatio = img.width / img.height
  let sw = img.width
  let sh = img.height
  if (srcRatio > ratio) sw = img.height * ratio
  else sh = img.width / ratio
  const sx = (img.width - sw) * posX
  const sy = (img.height - sh) * posY

  for (const width of [900, 720, 560]) {
    const w = Math.min(width, Math.round(sw))
    const h = Math.round(w / ratio)
    const c = document.createElement('canvas')
    c.width = w
    c.height = h
    const ctx = c.getContext('2d')
    if (!ctx) throw new Error('Browser ini tidak bisa memproses foto.')
    ctx.drawImage(img, sx, sy, sw, sh, 0, 0, w, h)
    for (const q of [0.82, 0.72, 0.6, 0.5, 0.4]) {
      let b = await toBlob(c, 'image/webp', q)
      if (!b || b.type !== 'image/webp') b = await toBlob(c, 'image/jpeg', q)
      if (b && b.size <= TARGET_BYTES) return b
    }
  }
  throw new Error('Foto tidak bisa dikecilkan sampai 120 KB. Coba foto lain.')
}
