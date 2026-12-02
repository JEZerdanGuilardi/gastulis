import type { Category, Data } from './types'

export function uid(): string {
  return Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4)
}

const EXPENSES: [string, string, string][] = [
  ['Comida', 'utensils', '#f97316'],
  ['Súper', 'shopping-cart', '#eab308'],
  ['Alquiler', 'home', '#8b5cf6'],
  ['Servicios', 'zap', '#06b6d4'],
  ['Transporte', 'car', '#3b82f6'],
  ['Salud', 'heart-pulse', '#ef4444'],
  ['Salidas', 'party-popper', '#ec4899'],
  ['Ropa', 'shirt', '#a855f7'],
  ['Educación', 'graduation-cap', '#14b8a6'],
  ['Suscripciones', 'tv', '#6366f1'],
  ['Regalos', 'gift', '#f43f5e'],
  ['Otros gastos', 'circle', '#64748b'],
]

const INCOMES: [string, string, string][] = [
  ['Sueldo', 'briefcase', '#22c55e'],
  ['Ventas', 'store', '#10b981'],
  ['Changas', 'hammer', '#84cc16'],
  ['Intereses', 'percent', '#0ea5e9'],
  ['Otros ingresos', 'plus-circle', '#94a3b8'],
]

export function seedData(): Data {
  const cats: Category[] = [
    ...EXPENSES.map(([name, icon, color]) => ({ id: uid(), name, icon, color, type: 'expense' as const, archived: false })),
    ...INCOMES.map(([name, icon, color]) => ({ id: uid(), name, icon, color, type: 'income' as const, archived: false })),
  ]
  return {
    version: 1,
    accounts: [
      { id: uid(), name: 'Efectivo', currency: 'ARS', kind: 'cash', isReserve: false, initialBalance: 0, archived: false, color: '#22c55e' },
      { id: uid(), name: 'Banco', currency: 'ARS', kind: 'bank', isReserve: false, initialBalance: 0, archived: false, color: '#3b82f6' },
      { id: uid(), name: 'Mercado Pago', currency: 'ARS', kind: 'wallet', isReserve: false, initialBalance: 0, archived: false, color: '#0ea5e9' },
      { id: uid(), name: 'Dólares billete', currency: 'USD', kind: 'cash', isReserve: false, initialBalance: 0, initialRate: 0, archived: false, color: '#16a34a' },
      { id: uid(), name: 'Fondo de emergencia', currency: 'ARS', kind: 'other', isReserve: true, initialBalance: 0, archived: false, color: '#f59e0b' },
    ],
    categories: cats,
    txs: [],
    recurring: [],
    budgets: [],
    operations: [],
    thinking: [],
    settings: { valuation: 'mep' },
  }
}
