// QRIS (EMVCo) helpers. The outlet's printed QRIS is "static": the guest types the amount.
// Adding the order total (tag 54) and marking it single-use (tag 01 = 12) makes the e-wallet show the amount already filled in.

function crc16(s: string): string {
  let crc = 0xffff
  for (let i = 0; i < s.length; i++) {
    crc ^= s.charCodeAt(i) << 8
    for (let b = 0; b < 8; b++) crc = crc & 0x8000 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff
  }
  return crc.toString(16).toUpperCase().padStart(4, '0')
}

function fields(payload: string): [string, string][] {
  const out: [string, string][] = []
  let i = 0
  while (i < payload.length) {
    const id = payload.slice(i, i + 2)
    const len = Number(payload.slice(i + 2, i + 4))
    if (!/^\d{2}$/.test(id) || !Number.isInteger(len)) throw new Error('Bad QRIS payload')
    out.push([id, payload.slice(i + 4, i + 4 + len)])
    i += 4 + len
  }
  if (i !== payload.length) throw new Error('Bad QRIS payload')
  return out
}

const tlv = ([id, v]: [string, string]) => id + String(v.length).padStart(2, '0') + v

export function qrisValid(payload: string): boolean {
  try {
    fields(payload)
    return payload.slice(-8, -4) === '6304' && crc16(payload.slice(0, -4)) === payload.slice(-4)
  } catch {
    return false
  }
}

// The same QRIS with the amount (whole rupiah) filled in. Falls back to the original if it can't be read.
export function qrisWithAmount(payload: string, amount: number): string {
  if (!qrisValid(payload) || !Number.isInteger(amount) || amount <= 0) return payload
  const out: [string, string][] = []
  for (const [id, v] of fields(payload)) {
    if (id === '63' || id === '54') continue
    out.push(id === '01' ? ['01', '12'] : [id, v])
    if (id === '53') out.push(['54', String(amount)])
  }
  const body = out.map(tlv).join('') + '6304'
  return body + crc16(body)
}
