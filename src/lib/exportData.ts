import { fmtDate } from './format'
import { isData, normalize } from './repo'
import { TX_LABEL, type Data } from './types'

const num = (n: number | undefined) => (n === undefined ? '' : String(n).replace('.', ','))

function cell(v: string): string {
  return /[;"\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v
}

export function exportCSV(d: Data): string {
  const acc = Object.fromEntries(d.accounts.map((a) => [a.id, a]))
  const cat = Object.fromEntries(d.categories.map((c) => [c.id, c.name]))
  const head = 'Fecha;Tipo;Cuenta;Monto;Moneda;Categoría;Destino;Monto destino;Precio;Lugar;Comisión;Nota'
  const rows = [...d.txs]
    .sort((a, b) => (a.date === b.date ? a.createdAt - b.createdAt : a.date < b.date ? -1 : 1))
    .map((t) =>
      [
        fmtDate(t.date),
        TX_LABEL[t.type],
        acc[t.accountId]?.name ?? '',
        num(t.amount),
        acc[t.accountId]?.currency ?? '',
        t.categoryId ? (cat[t.categoryId] ?? '') : '',
        t.toAccountId ? (acc[t.toAccountId]?.name ?? '') : '',
        num(t.toAmount),
        num(t.rate),
        t.place ?? '',
        num(t.fee),
        t.note ?? '',
      ]
        .map(cell)
        .join(';'),
    )
  return [head, ...rows].join('\n')
}

export function exportJSON(d: Data): string {
  return JSON.stringify(d, null, 2)
}

export function importJSON(text: string): Data {
  const d = JSON.parse(text)
  if (!isData(d)) throw new Error('El archivo no es un respaldo de Gastulis')
  return normalize(d)
}

export function downloadFile(name: string, content: string, mime: string) {
  const blob = new Blob(['﻿' + content], { type: mime })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
