import type { Currency } from './types'

const nf2 = new Intl.NumberFormat('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const nf0 = new Intl.NumberFormat('es-AR', { maximumFractionDigits: 0 })

const PREFIX: Record<Currency, string> = { ARS: '$', USD: 'US$' }

export function fmtMoney(n: number, c: Currency, opts: { decimals?: boolean } = {}): string {
  const abs = Math.abs(n)
  const body = opts.decimals === false ? nf0.format(abs) : nf2.format(abs)
  return `${n < 0 ? '-' : ''}${PREFIX[c]} ${body}`
}

export function fmtNumber(n: number, decimals = 2): string {
  return new Intl.NumberFormat('es-AR', { minimumFractionDigits: decimals, maximumFractionDigits: decimals }).format(n)
}

export function fmtPct(n: number): string {
  return `${n >= 0 ? '+' : ''}${fmtNumber(n, 1)}%`
}

export function fmtDate(iso: string): string {
  const [y, m, d] = iso.split('-')
  return `${d}/${m}/${y}`
}

const MONTHS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic']

/** 'YYYY-MM' → 'dic 26' */
export function fmtMonth(ym: string): string {
  const [y, m] = ym.split('-')
  return `${MONTHS[Number(m) - 1]} ${y.slice(2)}`
}

/** Interpreta montos escritos a la argentina o con punto decimal. */
export function parseAmount(s: string): number | null {
  let t = s.replace(/US\$|\$|\s/gi, '')
  if (!t) return null
  const hasDot = t.includes('.')
  const hasComma = t.includes(',')
  if (hasDot && hasComma) {
    if (t.lastIndexOf(',') > t.lastIndexOf('.')) t = t.replace(/\./g, '').replace(',', '.')
    else t = t.replace(/,/g, '')
  } else if (hasComma) {
    t = t.replace(/\./g, '').replace(',', '.')
  } else if (hasDot) {
    // "1.234" o "1.234.567" → miles; "1234.5" → decimal
    if (/^-?\d{1,3}(\.\d{3})+$/.test(t)) t = t.replace(/\./g, '')
  }
  if (!/^-?\d*\.?\d+$/.test(t)) return null
  const n = Number(t)
  return Number.isFinite(n) ? n : null
}

export function todayISO(): string {
  const d = new Date()
  const p = (x: number) => String(x).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`
}
