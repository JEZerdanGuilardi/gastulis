import type { Account, Data, Recurring, ThinkItem, Tx } from './types'

const EPS = 1e-9

export function sortTxs(txs: Tx[]): Tx[] {
  return [...txs].sort((a, b) => (a.date === b.date ? a.createdAt - b.createdAt : a.date < b.date ? -1 : 1))
}

function accountMap(d: Data): Record<string, Account> {
  return Object.fromEntries(d.accounts.map((a) => [a.id, a]))
}

/** Efecto de un movimiento sobre los saldos de las cuentas. */
function applyTx(b: Record<string, number>, t: Tx) {
  const add = (id: string | undefined, v: number) => {
    if (id && id in b) b[id] += v
  }
  switch (t.type) {
    case 'income':
      add(t.accountId, t.amount)
      break
    case 'expense':
      add(t.accountId, -t.amount)
      break
    case 'transfer':
      add(t.accountId, -t.amount)
      add(t.toAccountId, t.toAmount ?? t.amount)
      break
    case 'fx_buy':
      add(t.accountId, -(t.amount + (t.fee ?? 0)))
      add(t.toAccountId, t.toAmount ?? 0)
      break
    case 'fx_sell':
      add(t.accountId, -t.amount)
      add(t.toAccountId, t.toAmount ?? 0)
      break
  }
}

export function balances(d: Data, upTo?: string): Record<string, number> {
  const b: Record<string, number> = Object.fromEntries(d.accounts.map((a) => [a.id, a.initialBalance]))
  for (const t of d.txs) if (!upTo || t.date <= upTo) applyTx(b, t)
  return b
}

export interface UsdPosition {
  holding: number
  avgCost: number
  /** Ganancia realizada (ARS) por ventas */
  realized: number
  /** Costo total en ARS de los USD que todavía tenés */
  invested: number
  sales: Record<string, { profit: number; avgCostAtSale: number }>
}

/** Tenencia de USD y ganancias con precio promedio ponderado (PPP). */
export function usdPosition(d: Data): UsdPosition {
  const accs = accountMap(d)
  const isUsd = (id?: string) => !!id && accs[id]?.currency === 'USD'
  let holding = 0
  let cost = 0
  let realized = 0
  const sales: UsdPosition['sales'] = {}
  for (const a of d.accounts) {
    if (a.currency === 'USD') {
      holding += a.initialBalance
      cost += a.initialBalance * (a.initialRate ?? 0)
    }
  }
  const avg = () => (holding > EPS ? cost / holding : 0)
  const out = (usd: number) => {
    const a = avg()
    cost -= usd * a
    holding -= usd
    if (holding <= EPS) {
      cost = 0
      if (Math.abs(holding) < EPS) holding = 0
    }
    return a
  }

  for (const t of sortTxs(d.txs)) {
    if (t.type === 'fx_buy' && isUsd(t.toAccountId)) {
      cost += t.amount + (t.fee ?? 0)
      holding += t.toAmount ?? 0
    } else if (t.type === 'fx_sell' && isUsd(t.accountId)) {
      const a = out(t.amount)
      const profit = (t.toAmount ?? 0) - t.amount * a
      realized += profit
      sales[t.id] = { profit, avgCostAtSale: a }
    } else if (t.type === 'income' && isUsd(t.accountId)) {
      cost += t.amount * (t.rate ?? avg())
      holding += t.amount
    } else if (t.type === 'expense' && isUsd(t.accountId)) {
      out(t.amount)
    } else if (t.type === 'transfer') {
      // entre monedas distintas no se permite; USD→USD no cambia nada
      const fromUsd = isUsd(t.accountId)
      const toUsd = isUsd(t.toAccountId)
      if (fromUsd && !toUsd) out(t.amount)
    }
  }
  return { holding, avgCost: avg(), realized, invested: cost, sales }
}

/** Monto del movimiento expresado en ARS (USD convertido con su precio o con `usdRate`). */
export function toArs(d: Data, t: Tx, usdRate = 0): number {
  const a = d.accounts.find((x) => x.id === t.accountId)
  if (a?.currency === 'USD') return t.amount * (t.rate ?? usdRate)
  return t.amount
}

export function monthTotals(d: Data, month: string, usdRate = 0): { income: number; expense: number } {
  let income = 0
  let expense = 0
  for (const t of d.txs) {
    if (!t.date.startsWith(month)) continue
    if (t.type === 'income') income += toArs(d, t, usdRate)
    else if (t.type === 'expense') expense += toArs(d, t, usdRate)
  }
  return { income, expense }
}

export function byCategory(
  d: Data,
  from: string,
  to: string,
  type: 'income' | 'expense' = 'expense',
  usdRate = 0,
): { categoryId: string; total: number }[] {
  const m: Record<string, number> = {}
  for (const t of d.txs) {
    if (t.type !== type || t.date < from || t.date > to) continue
    const k = t.categoryId ?? '_none'
    m[k] = (m[k] ?? 0) + toArs(d, t, usdRate)
  }
  return Object.entries(m)
    .map(([categoryId, total]) => ({ categoryId, total }))
    .sort((a, b) => b.total - a.total)
}

export function budgetStatus(d: Data, month: string, usdRate = 0) {
  const spent: Record<string, number> = {}
  for (const t of d.txs) {
    if (t.type === 'expense' && t.date.startsWith(month) && t.categoryId) {
      spent[t.categoryId] = (spent[t.categoryId] ?? 0) + toArs(d, t, usdRate)
    }
  }
  return d.budgets
    .filter((b) => b.monthly > 0)
    .map((b) => {
      const s = spent[b.categoryId] ?? 0
      return { categoryId: b.categoryId, budget: b.monthly, spent: s, pct: Math.round((s / b.monthly) * 1000) / 10 }
    })
}

function lastDayOfMonth(ym: string): number {
  const [y, m] = ym.split('-').map(Number)
  return new Date(y, m, 0).getDate()
}

export function dueRecurring(d: Data, today: string): Recurring[] {
  const ym = today.slice(0, 7)
  const day = Number(today.slice(8, 10))
  return d.recurring.filter((r) => {
    if (!r.active) return false
    if (r.lastDone && r.lastDone >= ym) return false
    return day >= Math.min(r.dayOfMonth, lastDayOfMonth(ym))
  })
}

export function addMonths(ym: string, n: number): string {
  const [y, m] = ym.split('-').map(Number)
  const dt = new Date(y, m - 1 + n, 1)
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}`
}

/**
 * Patrimonio al cierre de cada uno de los últimos `months` meses (incluido el actual).
 * `rateAt(fechaISO)` da los ARS por USD para valuar ese día.
 */
export function netWorthSeries(
  d: Data,
  rateAt: (date: string) => number,
  months: number,
  today: string,
): { month: string; ars: number; usd: number }[] {
  const accs = d.accounts
  const cur = today.slice(0, 7)
  const res: { month: string; ars: number; usd: number }[] = []
  for (let i = months - 1; i >= 0; i--) {
    const month = addMonths(cur, -i)
    const end = i === 0 ? today : `${month}-${String(lastDayOfMonth(month)).padStart(2, '0')}`
    const b = balances(d, end)
    const rate = rateAt(end) || 1
    let ars = 0
    for (const a of accs) ars += a.currency === 'USD' ? b[a.id] * rate : b[a.id]
    res.push({ month, ars, usd: ars / rate })
  }
  return res
}

export interface OperationStats {
  buyUsd: number
  /** ARS pagados en compras, con comisiones */
  buyArs: number
  sellUsd: number
  /** ARS cobrados en ventas, neto de comisiones */
  sellArs: number
  avgBuy: number
  avgSell: number
  /** Ganancia realizada dentro de la operación (PPP propio de la operación) */
  profit: number
  /** % de ganancia sobre el costo de lo vendido */
  profitPct: number
  openUsd: number
  openCost: number
  legs: number
  firstDate?: string
  lastDate?: string
}

/** Resultado de una operación (ej. rulito): solo cuenta sus propias compras y ventas. */
export function operationStats(d: Data, operationId: string): OperationStats {
  const txs = sortTxs(d.txs.filter((t) => t.operationId === operationId && (t.type === 'fx_buy' || t.type === 'fx_sell')))
  let buyUsd = 0
  let buyArs = 0
  let sellUsd = 0
  let sellArs = 0
  let holding = 0
  let cost = 0
  let profit = 0
  let soldCost = 0
  for (const t of txs) {
    if (t.type === 'fx_buy') {
      const usd = t.toAmount ?? 0
      const ars = t.amount + (t.fee ?? 0)
      buyUsd += usd
      buyArs += ars
      holding += usd
      cost += ars
    } else {
      const avg = holding > EPS ? cost / holding : 0
      const got = t.toAmount ?? 0
      sellUsd += t.amount
      sellArs += got
      profit += got - t.amount * avg
      soldCost += t.amount * avg
      cost -= t.amount * avg
      holding -= t.amount
      if (holding <= EPS) {
        cost = 0
        if (Math.abs(holding) < EPS) holding = 0
      }
    }
  }
  return {
    buyUsd,
    buyArs,
    sellUsd,
    sellArs,
    avgBuy: buyUsd ? buyArs / buyUsd : 0,
    avgSell: sellUsd ? sellArs / sellUsd : 0,
    profit,
    profitPct: soldCost ? (profit / soldCost) * 100 : 0,
    openUsd: holding,
    openCost: cost,
    legs: txs.length,
    firstDate: txs[0]?.date,
    lastDate: txs[txs.length - 1]?.date,
  }
}

/* ================= ¿Lo compro? ================= */

export type Light = 'green' | 'yellow' | 'red'

export const BUY_DEFAULTS = { holdAmount: 20_000, yellowPct: 80 }
export const HOLD_MS = 24 * 3_600_000

export interface PurchaseInput {
  /** Monto total en ARS */
  amount: number
  categoryId?: string
  /** Cuotas sin interés (1 = contado) */
  installments?: number
}

export interface PurchaseOpts {
  today: string
  /** ARS por USD, para gastos del mes hechos en dólares */
  usdRate?: number
  yellowPct?: number
  holdAmount?: number
}

export interface PurchaseCheck {
  amount: number
  installments: number
  /** Lo que pega este mes (monto / cuotas) */
  monthly: number
  /** ARS en cuentas que no son reserva */
  available: number
  /** Gastos fijos en ARS que todavía no se cargaron este mes */
  pendingFixed: number
  free: number
  freeAfter: number
  freeLight: Light
  cat?: {
    categoryId: string
    /** Gastado este mes en la categoría */
    spent: number
    /** Cuántos gastos este mes en la categoría */
    count: number
    after: number
    limit?: number
    /** % del tope después de comprar */
    pct?: number
    light?: Light
    frequent: boolean
  }
  light: Light
  /** Qué regla manda en el veredicto */
  reason: 'free' | 'cat'
  /** Va a "Pensándolo" en vez de veredicto directo */
  hold: boolean
  /** Próximos meses con la cuota (solo si hay más de una) */
  schedule: { month: string; fixed: number; income: number; installment: number }[]
}

const RANK: Record<Light, number> = { green: 0, yellow: 1, red: 2 }

/** Fijos que salen de (o entran a) plata disponible en pesos. */
function arsRecurring(d: Data): Recurring[] {
  const accs = accountMap(d)
  return d.recurring.filter((r) => {
    const a = accs[r.accountId]
    return r.active && a && a.currency === 'ARS' && !a.isReserve && !a.archived
  })
}

const FREQUENT_NAME = /comida|delivery|s[uú]per|almac[eé]n|salidas|caf[eé]|kiosco|bar\b|transporte|uber|taxi/i

/** Categorías de consumo frecuente: por nombre o porque se usaron 4+ veces en los últimos 30 días. */
export function isFrequentCategory(d: Data, categoryId: string, today: string): boolean {
  const c = d.categories.find((x) => x.id === categoryId)
  if (c && FREQUENT_NAME.test(c.name)) return true
  const from = new Date(`${today}T12:00:00`)
  from.setDate(from.getDate() - 30)
  const fromIso = from.toISOString().slice(0, 10)
  const n = d.txs.filter((t) => t.type === 'expense' && t.categoryId === categoryId && t.date > fromIso && t.date <= today).length
  return n >= 4
}

/** Veredicto semáforo: libre del mes + presupuesto de la categoría. */
export function purchaseCheck(d: Data, input: PurchaseInput, opts: PurchaseOpts): PurchaseCheck {
  const { today, usdRate = 0 } = opts
  const yellow = (opts.yellowPct ?? BUY_DEFAULTS.yellowPct) / 100
  const holdAmount = opts.holdAmount ?? BUY_DEFAULTS.holdAmount
  const ym = today.slice(0, 7)
  const installments = Math.max(1, Math.floor(input.installments ?? 1))
  const amount = input.amount
  const monthly = amount / installments

  const bal = balances(d)
  let available = 0
  for (const a of d.accounts) if (!a.archived && !a.isReserve && a.currency === 'ARS') available += bal[a.id] ?? 0

  const recs = arsRecurring(d)
  const fixedOut = recs.filter((r) => r.type === 'expense')
  const pendingFixed = fixedOut.filter((r) => !r.lastDone || r.lastDone < ym).reduce((s, r) => s + r.amount, 0)
  const free = available - pendingFixed
  const freeAfter = free - monthly
  const freeLight: Light = freeAfter < 0 ? 'red' : monthly >= free * yellow ? 'yellow' : 'green'

  let cat: PurchaseCheck['cat']
  if (input.categoryId) {
    let spent = 0
    let count = 0
    for (const t of d.txs) {
      if (t.type === 'expense' && t.categoryId === input.categoryId && t.date.startsWith(ym)) {
        spent += toArs(d, t, usdRate)
        count++
      }
    }
    const after = spent + monthly
    const limit = d.budgets.find((b) => b.categoryId === input.categoryId && b.monthly > 0)?.monthly
    const pct = limit ? Math.round((after / limit) * 1000) / 10 : undefined
    const light: Light | undefined = limit ? (after > limit ? 'red' : after >= limit * yellow ? 'yellow' : 'green') : undefined
    cat = { categoryId: input.categoryId, spent, count, after, limit, pct, light, frequent: isFrequentCategory(d, input.categoryId, today) }
  }

  const catLight = cat?.light ?? 'green'
  const reason: PurchaseCheck['reason'] = RANK[catLight] > RANK[freeLight] ? 'cat' : 'free'
  const light = reason === 'cat' ? catLight : freeLight

  const schedule: PurchaseCheck['schedule'] = []
  if (installments > 1) {
    const fixed = fixedOut.reduce((s, r) => s + r.amount, 0)
    const income = recs.filter((r) => r.type === 'income').reduce((s, r) => s + r.amount, 0)
    for (let i = 0; i < installments; i++) schedule.push({ month: addMonths(ym, i), fixed, income, installment: monthly })
  }

  return {
    amount,
    installments,
    monthly,
    available,
    pendingFixed,
    free,
    freeAfter,
    freeLight,
    cat,
    light,
    reason,
    hold: amount >= holdAmount,
    schedule,
  }
}

/** Una compra en "Pensándolo" se puede decidir recién pasadas las 24 h. */
export function readyToDecide(item: ThinkItem, now: number): boolean {
  return item.status === 'waiting' && now - item.createdAt >= HOLD_MS
}
