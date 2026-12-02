export type Currency = 'ARS' | 'USD'
export type TxType = 'income' | 'expense' | 'transfer' | 'fx_buy' | 'fx_sell'
export type FxKind = 'oficial' | 'blue' | 'mep' | 'ccl' | 'tarjeta' | 'otro'
export type AccountKind = 'cash' | 'bank' | 'wallet' | 'other'

export interface Account {
  id: string
  name: string
  currency: Currency
  kind: AccountKind
  isReserve: boolean
  goalAmount?: number
  goalDate?: string
  initialBalance: number
  /** Para cuentas USD: precio promedio (ARS por USD) del saldo inicial */
  initialRate?: number
  archived: boolean
  color: string
}

export interface Category {
  id: string
  name: string
  type: 'income' | 'expense'
  color: string
  icon: string
  archived: boolean
}

export interface Tx {
  id: string
  /** YYYY-MM-DD */
  date: string
  type: TxType
  accountId: string
  /** Siempre positivo, en la moneda de accountId */
  amount: number
  toAccountId?: string
  /** En la moneda de toAccountId */
  toAmount?: number
  /** ARS por USD */
  rate?: number
  fxKind?: FxKind
  place?: string
  /** Comisión en ARS */
  fee?: number
  categoryId?: string
  note?: string
  recurringId?: string
  /** Operación (rulo) a la que pertenece una compra/venta */
  operationId?: string
  createdAt: number
}

export interface Operation {
  id: string
  name: string
  note?: string
  createdAt: number
  closed: boolean
  closedAt?: string
}

export interface Recurring {
  id: string
  type: 'income' | 'expense'
  accountId: string
  categoryId: string
  amount: number
  dayOfMonth: number
  note: string
  active: boolean
  /** YYYY-MM del último mes cargado */
  lastDone?: string
}

export interface Budget {
  categoryId: string
  monthly: number
}

export type Valuation = 'mep' | 'blue' | 'oficial'

export interface Settings {
  valuation: Valuation
  /** Cotización manual de respaldo si no hay internet */
  manualRate?: number
  /** ¿Lo compro?: desde este monto (ARS) la compra espera 24 h en "Pensándolo" */
  buyHoldAmount?: number
  /** ¿Lo compro?: % del libre o del tope a partir del cual el semáforo da amarillo */
  buyYellowPct?: number
}

/** Compra que se está pensando (freno de 24 h) o que ya se decidió. */
export interface ThinkItem {
  id: string
  /** cuándo se mandó a pensar (ms) */
  createdAt: number
  /** monto total en ARS */
  amount: number
  categoryId?: string
  note: string
  /** cuotas sin interés (1 = contado) */
  installments: number
  status: 'waiting' | 'bought' | 'skipped'
  decidedAt?: number
  /** gasto cargado al comprarlo */
  txId?: string
}

export interface Data {
  version: 1
  accounts: Account[]
  categories: Category[]
  txs: Tx[]
  recurring: Recurring[]
  budgets: Budget[]
  operations: Operation[]
  /** Lista "Pensándolo" de ¿Lo compro? */
  thinking: ThinkItem[]
  settings: Settings
}

export const TX_LABEL: Record<TxType, string> = {
  income: 'Ingreso',
  expense: 'Gasto',
  transfer: 'Transferencia',
  fx_buy: 'Compra USD',
  fx_sell: 'Venta USD',
}

export const FX_LABEL: Record<FxKind, string> = {
  oficial: 'Oficial',
  blue: 'Blue',
  mep: 'MEP',
  ccl: 'CCL',
  tarjeta: 'Tarjeta',
  otro: 'Otro',
}
