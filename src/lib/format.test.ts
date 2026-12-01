import { describe, expect, it } from 'vitest'
import { fmtDate, fmtMoney, parseAmount } from './format'

describe('fmtMoney', () => {
  it('formatea pesos', () => expect(fmtMoney(1234567.891, 'ARS')).toBe('$ 1.234.567,89'))
  it('formatea dólares', () => expect(fmtMoney(1234, 'USD')).toBe('US$ 1.234,00'))
  it('formatea negativos', () => expect(fmtMoney(-50, 'ARS')).toBe('-$ 50,00'))
})

describe('parseAmount', () => {
  it('miles con punto y decimal con coma', () => expect(parseAmount('1.234,5')).toBe(1234.5))
  it('decimal con punto', () => expect(parseAmount('1234.5')).toBe(1234.5))
  it('decimal con coma', () => expect(parseAmount('1,5')).toBe(1.5))
  it('miles con punto sin decimales', () => expect(parseAmount('1.234.567')).toBe(1234567))
  it('con signo pesos y espacios', () => expect(parseAmount(' $ 2.500 ')).toBe(2500))
  it('texto inválido', () => expect(parseAmount('abc')).toBeNull())
  it('vacío', () => expect(parseAmount('')).toBeNull())
})

describe('fmtDate', () => {
  it('dd/mm/aaaa', () => expect(fmtDate('2026-12-01')).toBe('01/12/2026'))
})
