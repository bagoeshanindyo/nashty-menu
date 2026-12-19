import { useCallback, useEffect, useState } from 'react'
import { lineKey, MAX_QTY, type CartLine } from '../lib/order'
import { readJSON, writeJSON } from '../lib/storage'

const CART_KEY = 'nashty-cart'

function restore(): CartLine[] {
  const raw = readJSON<unknown>(CART_KEY)
  if (!Array.isArray(raw)) return []
  return raw
    .map((l) => (l && typeof l === 'object' && !Array.isArray(l.mods) ? { ...l, mods: [] } : l))
    .filter(
      (l): l is CartLine =>
        !!l && typeof l.itemId === 'string' && (l.size === null || typeof l.size === 'string') &&
        l.mods.every((m: unknown) => typeof m === 'string') &&
        Number.isInteger(l.qty) && l.qty > 0 && l.qty <= MAX_QTY && l.key === lineKey(l.itemId, l.size, l.mods),
    )
}

export interface Cart {
  lines: CartLine[]
  add: (itemId: string, size: string | null, mods?: string[], qty?: number) => void
  change: (key: string, delta: number) => void
  clear: () => void
  qtyOf: (itemId: string) => number
}

// The guest's cart, kept on this phone so a reload or a closed tab doesn't lose it.
export function useCart(): Cart {
  const [lines, setLines] = useState<CartLine[]>(restore)

  useEffect(() => {
    writeJSON(CART_KEY, lines)
  }, [lines])

  const change = useCallback((key: string, delta: number) => {
    setLines((ls) =>
      ls.flatMap((l) => {
        if (l.key !== key) return [l]
        const qty = Math.min(MAX_QTY, l.qty + delta)
        return qty > 0 ? [{ ...l, qty }] : []
      }),
    )
  }, [])

  const add = useCallback((itemId: string, size: string | null, mods: string[] = [], qty = 1) => {
    const key = lineKey(itemId, size, mods)
    setLines((ls) =>
      ls.some((l) => l.key === key)
        ? ls.map((l) => (l.key === key ? { ...l, qty: Math.min(MAX_QTY, l.qty + qty) } : l))
        : [...ls, { key, itemId, size, mods, qty: Math.min(MAX_QTY, qty) }],
    )
  }, [])

  const clear = useCallback(() => setLines([]), [])
  const qtyOf = useCallback((itemId: string) => lines.reduce((n, l) => (l.itemId === itemId ? n + l.qty : n), 0), [lines])

  return { lines, add, change, clear, qtyOf }
}
