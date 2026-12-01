import { describe, expect, it } from 'vitest'
import { balances, budgetStatus, byCategory, dueRecurring, monthTotals, netWorthSeries, operationStats, usdPosition } from './calc'
import type { Account, Data, Tx } from './types'

const acc = (id: string, currency: 'ARS' | 'USD', extra: Partial<Account> = {}): Account => ({
  id, name: id, currency, kind: 'cash', isReserve: false, initialBalance: 0, archived: false, color: '#fff', ...extra,
})

let seq = 0
const tx = (t: Partial<Tx> & Pick<Tx, 'type' | 'accountId' | 'amount' | 'date'>): Tx => ({ id: `t${++seq}`, createdAt: seq, ...t })

const base = (txs: Tx[], accounts?: Account[]): Data => ({
  version: 1,
  accounts: accounts ?? [acc('ars', 'ARS', { initialBalance: 1_000_000 }), acc('ars2', 'ARS'), acc('usd', 'USD')],
  categories: [
    { id: 'food', name: 'Comida', type: 'expense', color: '#f00', icon: '', archived: false },
    { id: 'fun', name: 'Salidas', type: 'expense', color: '#0f0', icon: '', archived: false },
    { id: 'sal', name: 'Sueldo', type: 'income', color: '#00f', icon: '', archived: false },
  ],
  txs,
  recurring: [],
  budgets: [],
  operations: [],
  settings: { valuation: 'mep' },
})

const buy = (date: string, usd: number, rate: number, fee = 0) =>
  tx({ date, type: 'fx_buy', accountId: 'ars', amount: usd * rate, toAccountId: 'usd', toAmount: usd, rate, fee })
const sell = (date: string, usd: number, rate: number, fee = 0) =>
  tx({ date, type: 'fx_sell', accountId: 'usd', amount: usd, toAccountId: 'ars', toAmount: usd * rate - fee, rate, fee })

describe('usdPosition', () => {
  it('promedia dos compras', () => {
    const p = usdPosition(base([buy('2026-01-01', 100, 1000), buy('2026-01-02', 100, 1200)]))
    expect(p.holding).toBe(200)
    expect(p.avgCost).toBe(1100)
    expect(p.invested).toBe(220000)
  })

  it('calcula la ganancia de una venta contra el promedio', () => {
    const s = sell('2026-01-03', 50, 1300)
    const p = usdPosition(base([buy('2026-01-01', 100, 1000), buy('2026-01-02', 100, 1200), s]))
    expect(p.sales[s.id].profit).toBe(10000)
    expect(p.sales[s.id].avgCostAtSale).toBe(1100)
    expect(p.realized).toBe(10000)
    expect(p.holding).toBe(150)
    expect(p.avgCost).toBe(1100)
  })

  it('suma la comisión al costo de compra', () => {
    const d = base([buy('2026-01-01', 100, 1000, 2000)])
    expect(usdPosition(d).avgCost).toBe(1020)
    expect(balances(d).ars).toBe(1_000_000 - 102000)
  })

  it('recalcula si una compra se mueve después de la venta', () => {
    const s = sell('2026-01-03', 50, 1300)
    const late = buy('2026-01-05', 100, 1200)
    const p = usdPosition(base([buy('2026-01-01', 100, 1000), late, s]))
    expect(p.sales[s.id].avgCostAtSale).toBe(1000)
    expect(p.sales[s.id].profit).toBe(15000)
  })

  it('un gasto en USD baja la tenencia pero no el promedio', () => {
    const p = usdPosition(base([buy('2026-01-01', 100, 1000), tx({ date: '2026-01-02', type: 'expense', accountId: 'usd', amount: 40 })]))
    expect(p.holding).toBe(60)
    expect(p.avgCost).toBe(1000)
  })

  it('un ingreso en USD entra al precio indicado', () => {
    const p = usdPosition(base([buy('2026-01-01', 100, 1000), tx({ date: '2026-01-02', type: 'income', accountId: 'usd', amount: 100, rate: 1200 })]))
    expect(p.avgCost).toBe(1100)
  })

  it('usa el saldo inicial y su precio', () => {
    const d = base([], [acc('ars', 'ARS'), acc('usd', 'USD', { initialBalance: 500, initialRate: 900 })])
    const p = usdPosition(d)
    expect(p.holding).toBe(500)
    expect(p.avgCost).toBe(900)
  })

  it('vender todo deja promedio 0 y no negativo', () => {
    const p = usdPosition(base([buy('2026-01-01', 100, 1000), sell('2026-01-02', 100, 1100)]))
    expect(p.holding).toBe(0)
    expect(p.avgCost).toBe(0)
    expect(p.realized).toBe(10000)
  })
})

describe('balances', () => {
  it('ingreso, gasto y transferencia', () => {
    const d = base([
      tx({ date: '2026-01-01', type: 'income', accountId: 'ars2', amount: 1000 }),
      tx({ date: '2026-01-02', type: 'expense', accountId: 'ars2', amount: 300 }),
      tx({ date: '2026-01-03', type: 'transfer', accountId: 'ars2', amount: 200, toAccountId: 'ars' }),
    ])
    const b = balances(d)
    expect(b.ars2).toBe(500)
    expect(b.ars).toBe(1_000_200)
  })

  it('compra y venta mueven ambas cuentas', () => {
    const b = balances(base([buy('2026-01-01', 100, 1000), sell('2026-01-02', 40, 1100, 400)]))
    expect(b.usd).toBe(60)
    expect(b.ars).toBe(1_000_000 - 100000 + 44000 - 400)
  })
})

describe('monthTotals / byCategory / budgetStatus', () => {
  const d = base([
    tx({ date: '2026-03-01', type: 'income', accountId: 'ars', amount: 5000, categoryId: 'sal' }),
    tx({ date: '2026-03-02', type: 'expense', accountId: 'ars', amount: 1500, categoryId: 'food' }),
    tx({ date: '2026-03-05', type: 'expense', accountId: 'ars', amount: 500, categoryId: 'fun' }),
    tx({ date: '2026-03-06', type: 'expense', accountId: 'usd', amount: 10, rate: 1000, categoryId: 'fun' }),
    tx({ date: '2026-04-01', type: 'expense', accountId: 'ars', amount: 999, categoryId: 'food' }),
  ])
  d.budgets = [{ categoryId: 'food', monthly: 1000 }]

  it('suma el mes, convirtiendo USD con su precio', () => {
    expect(monthTotals(d, '2026-03')).toEqual({ income: 5000, expense: 12000 })
  })

  it('agrupa gastos por categoría, de mayor a menor', () => {
    expect(byCategory(d, '2026-03-01', '2026-03-31')).toEqual([
      { categoryId: 'fun', total: 10500 },
      { categoryId: 'food', total: 1500 },
    ])
  })

  it('presupuesto excedido', () => {
    expect(budgetStatus(d, '2026-03')).toEqual([{ categoryId: 'food', budget: 1000, spent: 1500, pct: 150 }])
  })
})

describe('dueRecurring', () => {
  const d = base([])
  d.recurring = [{ id: 'r1', type: 'expense', accountId: 'ars', categoryId: 'food', amount: 100, dayOfMonth: 5, note: 'Alquiler', active: true, lastDone: '2026-02' }]

  it('aparece cuando llegó el día', () => expect(dueRecurring(d, '2026-03-06').map((r) => r.id)).toEqual(['r1']))
  it('no aparece antes del día', () => expect(dueRecurring(d, '2026-03-04')).toEqual([]))
  it('no aparece si ya se cargó este mes', () => {
    const d2 = { ...d, recurring: [{ ...d.recurring[0], lastDone: '2026-03' }] }
    expect(dueRecurring(d2, '2026-03-10')).toEqual([])
  })
  it('día 31 en un mes corto vence el último día', () => {
    const d3 = { ...d, recurring: [{ ...d.recurring[0], dayOfMonth: 31, lastDone: '2026-01' }] }
    expect(dueRecurring(d3, '2026-02-28').length).toBe(1)
  })
  it('inactivo no aparece', () => {
    const d4 = { ...d, recurring: [{ ...d.recurring[0], active: false }] }
    expect(dueRecurring(d4, '2026-03-10')).toEqual([])
  })
})

describe('netWorthSeries', () => {
  it('patrimonio en ARS y USD al cierre de cada mes', () => {
    const d = base([buy('2026-02-10', 100, 1000)], [acc('ars', 'ARS', { initialBalance: 200000 }), acc('usd', 'USD')])
    const s = netWorthSeries(d, () => 1000, 2, '2026-02-15')
    expect(s).toEqual([
      { month: '2026-01', ars: 200000, usd: 200 },
      { month: '2026-02', ars: 200000, usd: 200 },
    ])
  })
})

describe('operationStats (rulito)', () => {
  const inOp = (t: Tx, op = 'op1') => ({ ...t, operationId: op })

  it('compra una tanda y la vende: calcula la diferencia', () => {
    const d = base([inOp(buy('2026-05-01', 1000, 1000)), inOp(sell('2026-05-03', 1000, 1050))])
    const s = operationStats(d, 'op1')
    expect(s.buyUsd).toBe(1000)
    expect(s.sellUsd).toBe(1000)
    expect(s.avgBuy).toBe(1000)
    expect(s.avgSell).toBe(1050)
    expect(s.profit).toBe(50000)
    expect(s.openUsd).toBe(0)
    expect(s.profitPct).toBe(5)
  })

  it('varias tandas, venta parcial y comisiones', () => {
    const d = base([
      inOp(buy('2026-05-01', 500, 1000, 1000)),
      inOp(buy('2026-05-02', 500, 1100)),
      inOp(sell('2026-05-03', 600, 1200, 2000)),
    ])
    const s = operationStats(d, 'op1')
    // costo 500k+1k+550k = 1.051.000 por 1000 → 1051 c/u; vende 600 → cobra 720k-2k = 718k; costo 630.600
    expect(s.avgBuy).toBeCloseTo(1051)
    expect(s.profit).toBeCloseTo(718000 - 630600)
    expect(s.openUsd).toBe(400)
    expect(s.openCost).toBeCloseTo(420400)
  })

  it('ignora movimientos de otras operaciones y los sueltos', () => {
    const d = base([inOp(buy('2026-05-01', 100, 1000)), buy('2026-05-01', 100, 500), inOp(sell('2026-05-02', 100, 2000), 'op2')])
    const s = operationStats(d, 'op1')
    expect(s.sellUsd).toBe(0)
    expect(s.profit).toBe(0)
    expect(s.openUsd).toBe(100)
  })

  it('pérdida', () => {
    const d = base([inOp(buy('2026-05-01', 100, 1200)), inOp(sell('2026-05-02', 100, 1100))])
    expect(operationStats(d, 'op1').profit).toBe(-10000)
  })
})
