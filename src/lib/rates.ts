import { useEffect, useState } from 'react'
import type { FxKind, Settings } from './types'

export type Quote = { compra: number; venta: number }
export type Rates = Partial<Record<FxKind, Quote>>

const CACHE = 'gastulis:rates'
const CASA_TO_KIND: Record<string, FxKind> = {
  oficial: 'oficial',
  blue: 'blue',
  bolsa: 'mep',
  contadoconliqui: 'ccl',
  tarjeta: 'tarjeta',
}
export const KIND_TO_CASA: Partial<Record<FxKind, string>> = {
  oficial: 'oficial',
  blue: 'blue',
  mep: 'bolsa',
  ccl: 'contadoconliqui',
  tarjeta: 'tarjeta',
}

interface Cached {
  rates: Rates
  updated: string
}

function readCache(): Cached | null {
  try {
    const raw = localStorage.getItem(CACHE)
    return raw ? (JSON.parse(raw) as Cached) : null
  } catch {
    return null
  }
}

export async function fetchRates(): Promise<Cached> {
  const res = await fetch('https://dolarapi.com/v1/dolares')
  if (!res.ok) throw new Error('No se pudo obtener la cotización')
  const arr = (await res.json()) as { casa: string; compra: number; venta: number; fechaActualizacion: string }[]
  const rates: Rates = {}
  let updated = ''
  for (const q of arr) {
    const k = CASA_TO_KIND[q.casa]
    if (k) {
      rates[k] = { compra: q.compra, venta: q.venta }
      if (q.fechaActualizacion > updated) updated = q.fechaActualizacion
    }
  }
  const c = { rates, updated }
  localStorage.setItem(CACHE, JSON.stringify(c))
  return c
}

export function useRates() {
  const [state, setState] = useState<{ rates: Rates | null; updated: string | null; loading: boolean; error: boolean }>(() => {
    const c = readCache()
    return { rates: c?.rates ?? null, updated: c?.updated ?? null, loading: true, error: false }
  })
  useEffect(() => {
    let alive = true
    const load = () =>
      fetchRates()
        .then((c) => alive && setState({ rates: c.rates, updated: c.updated, loading: false, error: false }))
        .catch(() => alive && setState((s) => ({ ...s, loading: false, error: true })))
    load()
    const id = setInterval(load, 5 * 60 * 1000)
    return () => {
      alive = false
      clearInterval(id)
    }
  }, [])
  return state
}

/** ARS por USD para valuar lo que tenés (precio al que te los compran). */
export function valuationRate(rates: Rates | null, s: Settings): number {
  const q = rates?.[s.valuation]
  if (q) return q.compra || q.venta
  return s.manualRate ?? 0
}

export type HistPoint = { fecha: string; compra: number; venta: number }

export async function fetchHistory(kind: FxKind): Promise<HistPoint[]> {
  const casa = KIND_TO_CASA[kind] ?? 'blue'
  const key = `gastulis:hist:${casa}`
  const today = new Date().toISOString().slice(0, 10)
  try {
    const raw = localStorage.getItem(key)
    if (raw) {
      const c = JSON.parse(raw) as { day: string; pts: HistPoint[] }
      if (c.day === today) return c.pts
    }
  } catch {
    /* sin cache */
  }
  const res = await fetch(`https://api.argentinadatos.com/v1/cotizaciones/dolares/${casa}`)
  if (!res.ok) throw new Error('Sin histórico')
  const all = (await res.json()) as HistPoint[]
  const pts = all.slice(-800).map(({ fecha, compra, venta }) => ({ fecha, compra, venta }))
  try {
    localStorage.setItem(key, JSON.stringify({ day: today, pts }))
  } catch {
    /* storage lleno: igual devolvemos */
  }
  return pts
}

/** Devuelve el precio de venta vigente a una fecha (último dato ≤ fecha). */
export function rateAtFactory(pts: HistPoint[], fallback: number): (date: string) => number {
  return (date) => {
    let lo = 0
    let hi = pts.length - 1
    let ans = -1
    while (lo <= hi) {
      const mid = (lo + hi) >> 1
      if (pts[mid].fecha <= date) {
        ans = mid
        lo = mid + 1
      } else hi = mid - 1
    }
    return ans >= 0 ? pts[ans].compra || pts[ans].venta : fallback
  }
}

export function useHistory(kind: FxKind) {
  const [pts, setPts] = useState<HistPoint[]>([])
  useEffect(() => {
    let alive = true
    fetchHistory(kind)
      .then((p) => alive && setPts(p))
      .catch(() => alive && setPts([]))
    return () => {
      alive = false
    }
  }, [kind])
  return pts
}
