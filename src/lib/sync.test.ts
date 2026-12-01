import { describe, expect, it } from 'vitest'
import { usdPosition } from './calc'
import { seedData } from './seed'
import { ChunkCollector, applyPhoneEntries, buildSnapshot, decodePayload, encodePayload, splitChunks, type PhoneEntry } from './sync'

const base = () => {
  const d = seedData()
  d.operations.push({ id: 'op1', name: 'Rulito dic', createdAt: 1, closed: false })
  return d
}
const acc = (d: ReturnType<typeof base>, name: string) => d.accounts.find((a) => a.name === name)!

describe('encode / decode', () => {
  it('ida y vuelta', async () => {
    const obj = { hola: 'mundo', n: [1, 2, 3], ñ: 'acentos áé' }
    const s = await encodePayload(obj)
    expect(s.startsWith('G1')).toBe(true)
    expect(await decodePayload(s)).toEqual(obj)
  })
  it('rechaza códigos que no son de Gastulis', async () => {
    await expect(decodePayload('cualquier cosa')).rejects.toThrow()
  })
})

describe('partes de QR', () => {
  it('divide y junta en cualquier orden, ignorando repetidas', () => {
    const payload = 'G1' + 'x'.repeat(2500)
    const parts = splitChunks(payload, 1000)
    expect(parts.length).toBe(3)
    const c = new ChunkCollector()
    expect(c.add(parts[2]).done).toBe(false)
    expect(c.add(parts[2]).have).toBe(1)
    c.add(parts[0])
    const r = c.add(parts[1])
    expect(r.done).toBe(true)
    expect(r.payload).toBe(payload)
  })
  it('un payload corto va en un solo QR sin envoltorio', () => {
    expect(splitChunks('G1abc', 1000)).toEqual(['G1abc'])
    const r = new ChunkCollector().add('G1abc')
    expect(r.done).toBe(true)
    expect(r.payload).toBe('G1abc')
  })
  it('texto ajeno no rompe', () => {
    expect(new ChunkCollector().add('https://algo.com').error).toBeTruthy()
  })
})

describe('applyPhoneEntries', () => {
  it('crea gasto por nombre de cuenta y categoría', () => {
    const d = base()
    const e: PhoneEntry = { id: 'a1', t: 1, d: '2026-12-01', k: 'expense', a: 45000, c: 'ARS', acn: 'mercado pago', can: 'Súper', p: 'Coto' }
    const r = applyPhoneEntries(d, [e])
    expect(r.added).toBe(1)
    const tx = r.data.txs[0]
    expect(tx.accountId).toBe(acc(d, 'Mercado Pago').id)
    expect(r.data.categories.find((c) => c.id === tx.categoryId)?.name).toBe('Súper')
    expect(tx.place).toBe('Coto')
  })

  it('no duplica si se recibe dos veces', () => {
    const d = base()
    const e: PhoneEntry = { id: 'a1', t: 1, d: '2026-12-01', k: 'income', a: 10, c: 'ARS' }
    const once = applyPhoneEntries(d, [e]).data
    const twice = applyPhoneEntries(once, [e])
    expect(twice.added).toBe(0)
    expect(twice.skipped).toBe(1)
    expect(twice.data.txs.length).toBe(1)
  })

  it('cuenta o categoría desconocida usa la primera de esa moneda y "Otros gastos"', () => {
    const d = base()
    const r = applyPhoneEntries(d, [{ id: 'x', t: 1, d: '2026-12-01', k: 'expense', a: 5, c: 'USD', acn: 'No existe', can: 'Tampoco' }])
    const tx = r.data.txs[0]
    expect(tx.accountId).toBe(acc(d, 'Dólares billete').id)
    expect(r.data.categories.find((c) => c.id === tx.categoryId)?.name).toBe('Otros gastos')
  })

  it('compra y venta de dólares dentro de un rulito', () => {
    const d = base()
    const r = applyPhoneEntries(d, [
      { id: 'b', t: 1, d: '2026-12-01', k: 'fx_buy', a: 100, r: 1600, x: 'blue', f: 500, p: 'Cueva', op: 'op1' },
      { id: 's', t: 2, d: '2026-12-02', k: 'fx_sell', a: 100, r: 1700, x: 'blue', opn: 'Rulito dic' },
    ])
    const [b, s] = r.data.txs
    expect(b.type).toBe('fx_buy')
    expect(b.amount).toBe(160000)
    expect(b.toAmount).toBe(100)
    expect(b.fee).toBe(500)
    expect(b.operationId).toBe('op1')
    expect(s.type).toBe('fx_sell')
    expect(s.toAmount).toBe(170000)
    expect(s.operationId).toBe('op1')
    expect(usdPosition(r.data).realized).toBe(170000 - 160500)
  })

  it('rulito con nombre nuevo se crea', () => {
    const d = base()
    const r = applyPhoneEntries(d, [{ id: 'b', t: 1, d: '2026-12-01', k: 'fx_buy', a: 10, r: 1000, opn: 'Rulito nuevo' }])
    const op = r.data.operations.find((o) => o.name === 'Rulito nuevo')
    expect(op).toBeTruthy()
    expect(r.data.txs[0].operationId).toBe(op!.id)
  })
})

describe('buildSnapshot', () => {
  it('incluye catálogo y resumen, sin cuentas archivadas', () => {
    const d = base()
    d.accounts[1].archived = true
    const s = buildSnapshot(d, 1500)
    expect(s.v).toBe(1)
    expect(s.accounts.length).toBe(d.accounts.length - 1)
    expect(s.ops).toEqual([{ i: 'op1', n: 'Rulito dic' }])
    expect(s.cats.some((c) => c.n === 'Sueldo' && c.t === 'income')).toBe(true)
    expect(typeof s.s.nwArs).toBe('number')
  })
})
