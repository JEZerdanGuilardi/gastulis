import { beforeEach, describe, expect, it } from 'vitest'
import { exportCSV, importJSON } from './exportData'
import { localRepo, STORAGE_KEY } from './repo'
import { seedData } from './seed'

class MemStorage {
  m = new Map<string, string>()
  getItem(k: string) {
    return this.m.get(k) ?? null
  }
  setItem(k: string, v: string) {
    this.m.set(k, v)
  }
  removeItem(k: string) {
    this.m.delete(k)
  }
}

beforeEach(() => {
  ;(globalThis as unknown as { localStorage: MemStorage }).localStorage = new MemStorage()
})

describe('localRepo', () => {
  it('sin datos arranca con la semilla', () => {
    const d = localRepo.load()
    expect(d.accounts.length).toBeGreaterThan(0)
    expect(d.categories.some((c) => c.type === 'income')).toBe(true)
  })

  it('JSON corrupto arranca con la semilla y guarda copia', () => {
    localStorage.setItem(STORAGE_KEY, '{no es json')
    const d = localRepo.load()
    expect(d.version).toBe(1)
    expect(localStorage.getItem(STORAGE_KEY + ':corrupto')).toBe('{no es json')
  })

  it('guardar y cargar devuelve lo mismo', () => {
    const d = seedData()
    d.txs.push({ id: 'x', date: '2026-01-01', type: 'income', accountId: d.accounts[0].id, amount: 5, createdAt: 1 })
    localRepo.save(d)
    expect(localRepo.load()).toEqual(d)
  })

  it('datos viejos sin "Pensándolo" arrancan con la lista vacía', () => {
    const old: Partial<ReturnType<typeof seedData>> = seedData()
    delete old.thinking
    localStorage.setItem(STORAGE_KEY, JSON.stringify(old))
    expect(localRepo.load().thinking).toEqual([])
  })
})

describe('export / import', () => {
  it('CSV con encabezado y separador ;', () => {
    const d = seedData()
    d.txs.push({ id: 'x', date: '2026-01-02', type: 'expense', accountId: d.accounts[0].id, amount: 1234.5, note: 'café; con amigos', createdAt: 1 })
    const lines = exportCSV(d).split('\n')
    expect(lines[0]).toBe('Fecha;Tipo;Cuenta;Monto;Moneda;Categoría;Destino;Monto destino;Precio;Lugar;Comisión;Nota')
    expect(lines[1]).toContain('02/01/2026;Gasto;')
    expect(lines[1]).toContain('1234,5')
    expect(lines[1]).toContain('"café; con amigos"')
  })

  it('importJSON rechaza archivos que no son de Gastulis', () => {
    expect(() => importJSON('{"hola":1}')).toThrow()
  })

  it('importJSON acepta un respaldo válido', () => {
    const d = seedData()
    expect(importJSON(JSON.stringify(d))).toEqual(d)
  })
})
