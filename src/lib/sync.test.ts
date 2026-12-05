import { describe, expect, it } from 'vitest'
import { usdPosition } from './calc'
import { seedData } from './seed'
import { ChunkCollector, applyPhoneEntries, buildSnapshot, decodePayload, encodePayload, mergeThinkFromPc, phoneBuyNumbers, splitChunks, type PhoneEntry, type PhoneThink } from './sync'
import { buyNumbers, judgePurchase } from './calc'
const buyNumbersFromData = (d: Parameters<typeof buyNumbers>[0]) => buyNumbers(d, '2026-12-10', 1000)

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

describe('¿Lo compro? en el celular', () => {
  const TODAY = '2026-12-10'
  const setup = () => {
    const d = base()
    acc(d, 'Efectivo').initialBalance = 100_000
    acc(d, 'Fondo de emergencia').initialBalance = 500_000
    const food = d.categories.find((c) => c.name === 'Comida')!
    const rent = d.categories.find((c) => c.name === 'Alquiler')!
    d.budgets = [{ categoryId: food.id, monthly: 30_000 }]
    d.txs.push({ id: 'f1', date: '2026-12-02', type: 'expense', accountId: acc(d, 'Efectivo').id, amount: 10_000, categoryId: food.id, createdAt: 1 })
    d.recurring = [{ id: 'r1', type: 'expense', accountId: acc(d, 'Efectivo').id, categoryId: rent.id, amount: 40_000, dayOfMonth: 20, note: '', active: true }]
    return { d, food }
  }
  const pe = (e: Partial<PhoneEntry> & Pick<PhoneEntry, 'k' | 'a'>): PhoneEntry => ({ id: Math.random().toString(36), t: 1, d: TODAY, ...e })

  it('el resumen trae los números del mes sin contar reservas', () => {
    const { d, food } = setup()
    const b = buildSnapshot(d, 1000, TODAY).b!
    expect(b).toMatchObject({ m: '2026-12', av: 90_000, pf: 40_000, fo: 40_000, h: 20_000, y: 80 })
    expect(b.c.find((c) => c.i === food.id)).toEqual({ i: food.id, s: 10_000, k: 1, l: 30_000, f: 1 })
  })

  it('el celular llega al mismo veredicto que la compu', () => {
    const { d, food } = setup()
    const snap = buildSnapshot(d, 1000, TODAY)
    const n = phoneBuyNumbers(snap, [], TODAY)!
    const input = { amount: 15_000, categoryId: food.id }
    expect(judgePurchase(n, input)).toEqual(judgePurchase(buyNumbersFromData(d), input))
    expect(n.stale).toBe(false)
  })

  it('descuenta lo anotado en el celular que todavía no pasó a la compu', () => {
    const { d, food } = setup()
    const snap = buildSnapshot(d, 1000, TODAY)
    const efectivo = acc(d, 'Efectivo')
    const fondo = acc(d, 'Fondo de emergencia')
    const n = phoneBuyNumbers(
      snap,
      [
        pe({ k: 'expense', a: 12_000, c: 'ARS', ac: efectivo.id, can: 'Comida' }),
        pe({ k: 'expense', a: 5_000, c: 'ARS', ac: fondo.id }), // sale de la reserva
        pe({ k: 'income', a: 3_000, c: 'ARS', ac: efectivo.id }),
        pe({ k: 'fx_buy', a: 10, r: 1000, f: 100, ac: efectivo.id }),
      ],
      TODAY,
    )!
    expect(n.available).toBe(90_000 - 12_000 + 3_000 - 10_100)
    const c = n.cats.find((x) => x.categoryId === food.id)!
    expect(c.spent).toBe(22_000)
    expect(c.count).toBe(2)
    expect(judgePurchase(n, { amount: 5_000, categoryId: food.id }).light).toBe('yellow')
  })

  it('con un resumen del mes pasado arranca lo gastado de cero y cuenta todos los fijos', () => {
    const { d, food } = setup()
    d.recurring[0].lastDone = '2026-12'
    const n = phoneBuyNumbers(buildSnapshot(d, 1000, TODAY), [], '2027-01-03')!
    expect(n.stale).toBe(true)
    expect(n.pendingFixed).toBe(40_000)
    expect(n.cats.find((x) => x.categoryId === food.id)!.spent).toBe(0)
  })

  it('un resumen viejo sin ¿Lo compro? no rompe', () => {
    const { b: _, ...old } = buildSnapshot(setup().d, 1000, TODAY)
    expect(phoneBuyNumbers(old, [], TODAY)).toBeNull()
  })

  it('Pensándolo viaja del celular a la compu y no se duplica', () => {
    const { d } = setup()
    const th: PhoneThink[] = [
      { id: 'p1', createdAt: 5, amount: 45_000, note: 'Ventilador', installments: 1, status: 'waiting', cn: 'Otros gastos', u: 1 },
    ]
    const r1 = applyPhoneEntries(d, [], th)
    expect(r1.thought).toBe(1)
    const item = r1.data.thinking[0]
    expect(item).toMatchObject({ id: 'p1', amount: 45_000, status: 'waiting' })
    expect(item.categoryId).toBe(d.categories.find((c) => c.name === 'Otros gastos')!.id)
    expect('u' in item || 'cn' in item).toBe(false)
    expect(applyPhoneEntries(r1.data, [], th).thought).toBe(0)

    const e = pe({ k: 'expense', a: 45_000, c: 'ARS' })
    const r2 = applyPhoneEntries(r1.data, [e], [{ ...th[0], status: 'bought', decidedAt: 9, txId: `ph_${e.id}` }])
    expect(r2.data.thinking[0]).toMatchObject({ status: 'bought', txId: `ph_${e.id}` })
    expect(r2.data.txs.some((t) => t.id === `ph_${e.id}`)).toBe(true)
  })

  it('al recibir el resumen toma lo que se mandó a pensar o se decidió en la compu', () => {
    const now = 100 * 24 * 3_600_000
    const mine: PhoneThink[] = [
      { id: 'a', createdAt: 1, amount: 1, note: '', installments: 1, status: 'waiting' },
      { id: 'viejo', createdAt: 1, amount: 1, note: '', installments: 1, status: 'skipped', decidedAt: 1 },
    ]
    const out = mergeThinkFromPc(
      mine,
      [
        { id: 'a', createdAt: 1, amount: 1, note: '', installments: 1, status: 'skipped', decidedAt: now },
        { id: 'b', createdAt: now, amount: 2, note: '', installments: 1, status: 'waiting' },
      ],
      now,
    )
    expect(out.map((t) => [t.id, t.status])).toEqual([
      ['a', 'skipped'],
      ['b', 'waiting'],
    ])
  })
})

describe('transferencias desde el celular', () => {
  it('pasa plata entre dos cuentas y la compu la toma como transferencia', () => {
    const d = base()
    const ars = d.accounts.filter((a) => a.currency === 'ARS' && !a.isReserve)
    const [from, to] = ars
    const r = applyPhoneEntries(d, [{ id: 'tr', t: 1, d: '2026-12-03', k: 'transfer', a: 20000, ac: from.id, acn: from.name, ta: to.id, tan: to.name, n: 'Retiro cajero' }])
    const tx = r.data.txs[0]
    expect(r.added).toBe(1)
    expect(tx.type).toBe('transfer')
    expect(tx.accountId).toBe(from.id)
    expect(tx.toAccountId).toBe(to.id)
    expect(tx.amount).toBe(20000)
    expect(tx.categoryId).toBeUndefined()
  })
  it('si no encuentra la cuenta destino no inventa una', () => {
    const d = base()
    const from = d.accounts.find((a) => a.currency === 'ARS')!
    const r = applyPhoneEntries(d, [{ id: 'tr', t: 1, d: '2026-12-03', k: 'transfer', a: 100, ac: from.id, tan: 'No existe' }])
    expect(r.added).toBe(0)
    expect(r.skipped).toBe(1)
  })
  it('el resumen manda el saldo de cada cuenta', () => {
    const d = base()
    const s = buildSnapshot(d, 1000)
    const a = d.accounts.find((x) => !x.archived)!
    expect(s.accounts.find((x) => x.i === a.id)?.b).toBe(a.initialBalance)
  })
})
