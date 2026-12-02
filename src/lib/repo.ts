import { seedData } from './seed'
import type { Data } from './types'

export const STORAGE_KEY = 'gastulis:v1'

/** Dónde viven los datos. Hoy: el navegador. Más adelante: Supabase, con la misma interfaz. */
export interface Repo {
  load(): Data
  save(d: Data): void
}

export function isData(x: unknown): x is Data {
  const d = x as Data
  return (
    !!d &&
    d.version === 1 &&
    Array.isArray(d.accounts) &&
    Array.isArray(d.categories) &&
    Array.isArray(d.txs) &&
    Array.isArray(d.recurring) &&
    Array.isArray(d.budgets) &&
    typeof d.settings === 'object'
  )
}

/** Completa campos agregados en versiones nuevas (datos viejos siguen funcionando). */
export function normalize(d: Data): Data {
  return { ...d, operations: d.operations ?? [], thinking: d.thinking ?? [] }
}

export const localRepo: Repo = {
  load() {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return seedData()
    try {
      const d = JSON.parse(raw)
      if (isData(d)) return normalize(d)
      throw new Error('formato desconocido')
    } catch {
      localStorage.setItem(STORAGE_KEY + ':corrupto', raw)
      return seedData()
    }
  },
  save(d) {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(d))
  },
}
