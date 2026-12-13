import type { Item, Merch } from '../lib/types'
import { errText, patch } from './api'
import type { Ctx } from './ui'

type Row = Item | Merch
type Key = 'items' | 'merch'
const TABLE = { items: 'menu_items', merch: 'merch_items' } as const

function replaceRows(ctx: Ctx, key: Key, ids: string[], fields: Partial<Row>) {
  ctx.setData((d) => ({ ...d, [key]: (d[key] as Row[]).map((r) => (ids.includes(r.id) ? { ...r, ...fields } : r)) }))
}

function storeSaved(ctx: Ctx, key: Key, saved: Row) {
  ctx.setData((d) => ({ ...d, [key]: (d[key] as Row[]).map((r) => (r.id === saved.id ? saved : r)) }))
}

// Changes one field on one or more rows at once on screen, then in the database.
// On failure the screen goes back to how it was. The toast offers "Batalkan" for 10 seconds.
export async function quickSet(ctx: Ctx, key: Key, rows: Row[], fields: Partial<Row>, text: string): Promise<boolean> {
  if (rows.length === 0) return true
  if (!ctx.online) {
    ctx.toast({ text: 'Offline. Belum bisa menyimpan, coba lagi saat internet kembali.', error: true })
    return false
  }
  const ids = rows.map((r) => r.id)
  const before = rows.map((r) => {
    const old: Partial<Row> = {}
    for (const f of Object.keys(fields) as (keyof Row)[]) (old as Record<string, unknown>)[f] = r[f]
    return { id: r.id, old }
  })
  replaceRows(ctx, key, ids, fields)
  try {
    const saved = await Promise.all(ids.map((id) => patch<Row>(TABLE[key], id, fields)))
    saved.forEach((s) => storeSaved(ctx, key, s))
  } catch (e) {
    before.forEach((b) => replaceRows(ctx, key, [b.id], b.old))
    ctx.toast({ text: errText(e), error: true })
    return false
  }
  ctx.toast({
    text,
    undo: async () => {
      before.forEach((b) => replaceRows(ctx, key, [b.id], b.old))
      try {
        const back = await Promise.all(before.map((b) => patch<Row>(TABLE[key], b.id, b.old)))
        back.forEach((s) => storeSaved(ctx, key, s))
      } catch (e) {
        ctx.toast({ text: errText(e), error: true })
        await ctx.reload()
      }
    },
  })
  return true
}
