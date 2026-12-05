import { describe, expect, it } from 'vitest'
import { accountLedger, balances, budgetStatus, byCategory, dueRecurring, isFrequentCategory, monthTotals, netWorthSeries, operationStats, purchaseCheck, readyToDecide, usdPosition } from './calc'
import type { Account, Data, Recurring, ThinkItem, Tx } from './types'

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
  thinking: [],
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

describe('purchaseCheck (¿Lo compro?)', () => {
  const TODAY = '2026-12-10'
  const rec = (r: Partial<Recurring> & Pick<Recurring, 'amount'>): Recurring => ({
    id: `r${++seq}`, type: 'expense', accountId: 'ars', categoryId: 'fun', dayOfMonth: 20, note: '', active: true, ...r,
  })
  const accs = () => [
    acc('ars', 'ARS', { initialBalance: 100_000 }),
    acc('fondo', 'ARS', { initialBalance: 1_000_000, isReserve: true }),
    acc('usd', 'USD', { initialBalance: 500 }),
  ]

  it('libre = disponible ARS (sin reservas ni USD) menos fijos que faltan este mes', () => {
    const d = base([], accs())
    d.recurring = [
      rec({ amount: 30_000 }), // falta
      rec({ amount: 10_000, lastDone: '2026-12' }), // ya cargado este mes
      rec({ amount: 5_000, active: false }), // inactivo
      rec({ amount: 7_000, accountId: 'fondo' }), // sale de una reserva: no toca lo libre
      rec({ amount: 50_000, type: 'income' }), // ingresos no se suman
    ]
    const c = purchaseCheck(d, { amount: 10_000 }, { today: TODAY })
    expect(c.available).toBe(100_000)
    expect(c.pendingFixed).toBe(30_000)
    expect(c.free).toBe(70_000)
    expect(c.freeAfter).toBe(60_000)
    expect(c.light).toBe('green')
  })

  it('nunca cuenta la reserva como plata disponible', () => {
    const d = base([], accs())
    const c = purchaseCheck(d, { amount: 150_000 }, { today: TODAY })
    expect(c.free).toBe(100_000)
    expect(c.light).toBe('red')
    expect(c.reason).toBe('free')
  })

  it('amarillo si se come el 80 % o más de lo libre', () => {
    const d = base([], accs())
    expect(purchaseCheck(d, { amount: 79_000 }, { today: TODAY }).light).toBe('green')
    expect(purchaseCheck(d, { amount: 80_000 }, { today: TODAY }).light).toBe('yellow')
    expect(purchaseCheck(d, { amount: 50_000 }, { today: TODAY, yellowPct: 50 }).light).toBe('yellow')
  })

  it('sin presupuesto en la categoría solo mira lo libre, pero informa la acumulación', () => {
    const d = base(
      [
        tx({ date: '2026-12-02', type: 'expense', accountId: 'ars', amount: 5_000, categoryId: 'food' }),
        tx({ date: '2026-12-05', type: 'expense', accountId: 'ars', amount: 7_000, categoryId: 'food' }),
        tx({ date: '2026-11-28', type: 'expense', accountId: 'ars', amount: 9_000, categoryId: 'food' }),
      ],
      accs(),
    )
    const c = purchaseCheck(d, { amount: 3_000, categoryId: 'food' }, { today: TODAY })
    expect(c.cat?.spent).toBe(12_000)
    expect(c.cat?.count).toBe(2)
    expect(c.cat?.after).toBe(15_000)
    expect(c.cat?.limit).toBeUndefined()
    expect(c.cat?.light).toBeUndefined()
    expect(c.light).toBe('green')
  })

  it('al borde del tope de la categoría da amarillo aunque sobre plata', () => {
    const d = base([tx({ date: '2026-12-02', type: 'expense', accountId: 'ars', amount: 15_000, categoryId: 'food' })], accs())
    d.budgets = [{ categoryId: 'food', monthly: 20_000 }]
    const c = purchaseCheck(d, { amount: 2_000, categoryId: 'food' }, { today: TODAY })
    expect(c.cat?.pct).toBe(85)
    expect(c.light).toBe('yellow')
    expect(c.reason).toBe('cat')
  })

  it('pasarse del tope da rojo', () => {
    const d = base([tx({ date: '2026-12-02', type: 'expense', accountId: 'ars', amount: 19_000, categoryId: 'food' })], accs())
    d.budgets = [{ categoryId: 'food', monthly: 20_000 }]
    const c = purchaseCheck(d, { amount: 2_000, categoryId: 'food' }, { today: TODAY })
    expect(c.light).toBe('red')
    expect(c.reason).toBe('cat')
  })

  it('el rojo gana sobre el amarillo', () => {
    const d = base([], accs())
    d.budgets = [{ categoryId: 'fun', monthly: 1_000_000 }]
    const c = purchaseCheck(d, { amount: 850_000, categoryId: 'fun' }, { today: TODAY })
    expect(c.light).toBe('red')
    expect(c.reason).toBe('free')
  })

  it('en cuotas mira el impacto mensual y arma el calendario con los fijos', () => {
    const d = base([], accs())
    d.recurring = [rec({ amount: 30_000 }), rec({ amount: 40_000, type: 'income' })]
    const c = purchaseCheck(d, { amount: 90_000, installments: 3 }, { today: TODAY })
    expect(c.monthly).toBe(30_000)
    expect(c.freeAfter).toBe(40_000)
    expect(c.light).toBe('green')
    expect(c.schedule).toEqual([
      { month: '2026-12', fixed: 30_000, income: 40_000, installment: 30_000 },
      { month: '2027-01', fixed: 30_000, income: 40_000, installment: 30_000 },
      { month: '2027-02', fixed: 30_000, income: 40_000, installment: 30_000 },
    ])
  })

  it('el freno de 24 h mira el monto total, aunque sea en cuotas', () => {
    const d = base([], accs())
    expect(purchaseCheck(d, { amount: 19_999 }, { today: TODAY }).hold).toBe(false)
    expect(purchaseCheck(d, { amount: 20_000 }, { today: TODAY }).hold).toBe(true)
    expect(purchaseCheck(d, { amount: 60_000, installments: 6 }, { today: TODAY }).hold).toBe(true)
    expect(purchaseCheck(d, { amount: 60_000 }, { today: TODAY, holdAmount: 100_000 }).hold).toBe(false)
  })

  it('gastos en USD del mes cuentan para la categoría al precio dado', () => {
    const d = base([tx({ date: '2026-12-02', type: 'expense', accountId: 'usd', amount: 10, categoryId: 'food' })], accs())
    expect(purchaseCheck(d, { amount: 1, categoryId: 'food' }, { today: TODAY, usdRate: 1000 }).cat?.spent).toBe(10_000)
  })
})

describe('isFrequentCategory', () => {
  it('por nombre (comida) o por uso (4+ veces en 30 días)', () => {
    const d = base([])
    d.categories = d.categories.map((c) => (c.id === 'fun' ? { ...c, name: 'Ropa' } : c))
    expect(isFrequentCategory(d, 'food', '2026-12-10')).toBe(true)
    expect(isFrequentCategory(d, 'fun', '2026-12-10')).toBe(false)
    const days = ['2026-11-15', '2026-11-20', '2026-12-01', '2026-12-05']
    d.txs = days.map((date) => tx({ date, type: 'expense', accountId: 'ars', amount: 1, categoryId: 'fun' }))
    expect(isFrequentCategory(d, 'fun', '2026-12-10')).toBe(true)
    expect(isFrequentCategory(d, 'fun', '2027-01-20')).toBe(false)
  })
})

describe('readyToDecide', () => {
  const item = (createdAt: number, status: ThinkItem['status'] = 'waiting'): ThinkItem => ({ id: 'x', createdAt, amount: 1, note: '', installments: 1, status })
  const H = 3_600_000
  it('pasa a decidir recién a las 24 h', () => {
    expect(readyToDecide(item(0), 23 * H)).toBe(false)
    expect(readyToDecide(item(0), 24 * H)).toBe(true)
    expect(readyToDecide(item(0, 'skipped'), 48 * H)).toBe(false)
  })
})

describe('accountLedger', () => {
  it('muestra solo los movimientos de la cuenta con el saldo que fue quedando', () => {
    const accounts = [acc('cash', 'ARS', { initialBalance: 4500 }), acc('uala', 'ARS', { initialBalance: 100000 })]
    const d = base(
      [
        tx({ date: '2026-12-03', type: 'transfer', accountId: 'uala', toAccountId: 'cash', amount: 20000 }),
        tx({ date: '2026-12-03', type: 'expense', accountId: 'cash', amount: 2200, categoryId: 'food' }),
        tx({ date: '2026-12-04', type: 'expense', accountId: 'uala', amount: 5000, categoryId: 'food' }),
        tx({ date: '2026-11-20', type: 'income', accountId: 'cash', amount: 1000, categoryId: 'sal' }),
      ],
      accounts,
    )
    const l = accountLedger(d, 'cash', '2026-12')
    expect(l.rows.map((r) => r.delta)).toEqual([-2200, 20000, 1000])
    expect(l.rows.map((r) => r.after)).toEqual([23300, 25500, 5500])
    expect(l.balance).toBe(balances(d).cash)
    expect(l.monthIn).toBe(20000)
    expect(l.monthOut).toBe(2200)
  })
})
