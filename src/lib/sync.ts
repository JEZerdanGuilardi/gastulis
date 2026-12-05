import { BUY_DEFAULTS, balances, buyNumbers, operationStats, usdPosition, type BuyNumbers, type CatMonth } from './calc'
import { todayISO } from './format'
import { uid } from './seed'
import type { Account, Currency, Data, FxKind, ThinkItem, Tx } from './types'

/* ================= Tipos ================= */

export type PhoneKind = 'expense' | 'income' | 'fx_buy' | 'fx_sell' | 'transfer'

/** Movimiento anotado en el celular (claves cortas para que entre en el QR). */
export interface PhoneEntry {
  id: string
  /** creado (ms) */
  t: number
  /** fecha YYYY-MM-DD */
  d: string
  k: PhoneKind
  /** monto: en gasto/ingreso en la moneda `c`; en compra/venta = cantidad de US$ */
  a: number
  c?: Currency
  /** precio ARS por US$ (compra/venta) o cotización para gasto en US$ */
  r?: number
  x?: FxKind
  /** comisión ARS */
  f?: number
  /** lugar */
  p?: string
  /** nota */
  n?: string
  /** cuenta (gasto/ingreso) o cuenta en pesos (compra: origen, venta: destino) */
  ac?: string
  acn?: string
  /** cuenta en dólares (compra/venta) */
  ua?: string
  uan?: string
  /** cuenta destino (transferencia; `ac` es el origen) */
  ta?: string
  tan?: string
  ca?: string
  can?: string
  op?: string
  opn?: string
}

/** Lo que la compu le manda al celular. */
export interface Snapshot {
  v: 1
  at: number
  accounts: { i: string; n: string; c: Currency; r?: 1; b?: number }[]
  cats: { i: string; n: string; t: 'income' | 'expense' }[]
  ops: { i: string; n: string }[]
  s: {
    nwArs: number
    nwUsd: number
    avail: number
    availUsd: number
    res: number
    usd: number
    avg: number
    rate: number
    ops: { n: string; p: number; o: number }[]
  }
  /** Números para ¿Lo compro? (resúmenes viejos no lo traen) */
  b?: SnapBuy
}

/** ¿Lo compro? en el resumen: los números del mes y la lista Pensándolo de la compu. */
export interface SnapBuy {
  /** mes YYYY-MM */
  m: string
  /** disponible ARS sin reservas */
  av: number
  /** fijos que faltan este mes */
  pf: number
  /** fijos (gastos / ingresos) por mes */
  fo: number
  fi: number
  /** freno de 24 h y % del amarillo */
  h: number
  y: number
  /** categorías con algo que decir: gastado, cantidad, tope, frecuente */
  c: { i: string; s: number; k: number; l?: number; f?: 1 }[]
  /** Pensándolo de la compu (esperando + decididos hace poco) */
  th: ThinkItem[]
}

/** Compra pensada en el celular. `cn` = nombre de la categoría, `u` = cambió y falta pasarla a la compu. */
export type PhoneThink = ThinkItem & { cn?: string; u?: 1 }

export interface PhoneBatch {
  v: 1
  kind: 'entries'
  e: PhoneEntry[]
  /** Compras pensadas en el celular */
  th?: PhoneThink[]
}

export interface SnapshotMsg {
  v: 1
  kind: 'snapshot'
  snap: Snapshot
}

const norm = (s?: string) => (s ?? '').trim().toLowerCase()

/* ================= Codificar ================= */

function toB64Url(bytes: Uint8Array): string {
  let bin = ''
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i])
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

function fromB64Url(s: string): Uint8Array {
  const b = s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4)
  const bin = atob(b)
  const out = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i)
  return out
}

async function pipe(bytes: Uint8Array, stream: CompressionStream | DecompressionStream): Promise<Uint8Array> {
  const res = new Response(new Blob([bytes as BlobPart]).stream().pipeThrough(stream))
  return new Uint8Array(await res.arrayBuffer())
}

export async function encodePayload(obj: unknown): Promise<string> {
  const raw = new TextEncoder().encode(JSON.stringify(obj))
  return 'G1' + toB64Url(await pipe(raw, new CompressionStream('deflate-raw')))
}

export async function decodePayload(s: string): Promise<unknown> {
  const t = s.trim()
  if (!t.startsWith('G1')) throw new Error('Ese código no es de Gastulis')
  try {
    const bytes = await pipe(fromB64Url(t.slice(2)), new DecompressionStream('deflate-raw'))
    return JSON.parse(new TextDecoder().decode(bytes))
  } catch {
    throw new Error('El código está incompleto o dañado')
  }
}

/* ================= Varios QR ================= */

/** Parte el código en pedazos `GQ|lote|i|n|datos` si no entra en un solo QR. */
export function splitChunks(payload: string, size = 900): string[] {
  if (payload.length <= size) return [payload]
  const batch = Math.random().toString(36).slice(2, 6)
  const n = Math.ceil(payload.length / size)
  return Array.from({ length: n }, (_, i) => `GQ|${batch}|${i + 1}|${n}|${payload.slice(i * size, (i + 1) * size)}`)
}

export class ChunkCollector {
  private batch: string | null = null
  private parts = new Map<number, string>()
  private total = 0

  add(text: string): { done: boolean; have: number; total: number; payload?: string; error?: string } {
    const t = text.trim()
    if (t.startsWith('G1')) return { done: true, have: 1, total: 1, payload: t }
    if (!t.startsWith('GQ|')) return { done: false, have: this.parts.size, total: this.total, error: 'Ese QR no es de Gastulis' }
    const [, batch, i, n, ...rest] = t.split('|')
    const data = rest.join('|')
    if (batch !== this.batch) {
      this.batch = batch
      this.parts.clear()
      this.total = Number(n)
    }
    this.parts.set(Number(i), data)
    if (this.parts.size < this.total) return { done: false, have: this.parts.size, total: this.total }
    const payload = Array.from({ length: this.total }, (_, k) => this.parts.get(k + 1) ?? '').join('')
    return { done: true, have: this.total, total: this.total, payload }
  }
}

/* ================= Compu → celular ================= */

export function buildSnapshot(d: Data, rate: number, today = todayISO()): Snapshot {
  const bal = balances(d)
  const pos = usdPosition(d)
  const active = d.accounts.filter((a) => !a.archived)
  let avail = 0
  let availUsd = 0
  let res = 0
  let totalArs = 0
  let totalUsd = 0
  for (const a of d.accounts) {
    const v = bal[a.id] ?? 0
    if (a.currency === 'USD') totalUsd += v
    else totalArs += v
    if (a.archived) continue
    if (a.isReserve) res += a.currency === 'USD' ? v * rate : v
    else if (a.currency === 'USD') availUsd += v
    else avail += v
  }
  const nwArs = totalArs + totalUsd * rate
  const openOps = d.operations.filter((o) => !o.closed)
  return {
    v: 1,
    at: Date.now(),
    accounts: active.map((a) => ({ i: a.id, n: a.name, c: a.currency, ...(a.isReserve ? { r: 1 as const } : {}), b: Math.round((bal[a.id] ?? 0) * 100) / 100 })),
    cats: d.categories.filter((c) => !c.archived).map((c) => ({ i: c.id, n: c.name, t: c.type })),
    ops: openOps.map((o) => ({ i: o.id, n: o.name })),
    s: {
      nwArs: Math.round(nwArs),
      nwUsd: rate ? Math.round((nwArs / rate) * 100) / 100 : 0,
      avail: Math.round(avail),
      availUsd: Math.round(availUsd * 100) / 100,
      res: Math.round(res),
      usd: Math.round(pos.holding * 100) / 100,
      avg: Math.round(pos.avgCost * 100) / 100,
      rate,
      ops: openOps.map((o) => {
        const st = operationStats(d, o.id)
        return { n: o.name, p: Math.round(st.profit), o: Math.round(st.openUsd * 100) / 100 }
      }),
    },
    b: snapBuy(d, rate, today),
  }
}

const MONTH_MS = 30 * 24 * 3_600_000

function snapBuy(d: Data, rate: number, today: string): SnapBuy {
  const n = buyNumbers(d, today, rate)
  const archived = new Set(d.categories.filter((c) => c.archived).map((c) => c.id))
  const now = Date.now()
  return {
    m: n.month,
    av: Math.round(n.available),
    pf: Math.round(n.pendingFixed),
    fo: Math.round(n.fixedOut),
    fi: Math.round(n.fixedIn),
    h: d.settings.buyHoldAmount ?? BUY_DEFAULTS.holdAmount,
    y: d.settings.buyYellowPct ?? BUY_DEFAULTS.yellowPct,
    c: n.cats
      .filter((c) => !archived.has(c.categoryId) && (c.spent > 0 || c.limit || c.frequent))
      .map((c) => ({ i: c.categoryId, s: Math.round(c.spent), k: c.count, ...(c.limit ? { l: c.limit } : {}), ...(c.frequent ? { f: 1 as const } : {}) })),
    th: d.thinking.filter((t) => t.status === 'waiting' || now - (t.decidedAt ?? 0) < MONTH_MS),
  }
}

/* ================= ¿Lo compro? en el celular ================= */

/**
 * Los números del mes según el último resumen, corregidos con lo que anotaste en el
 * celular y todavía no pasaste. Si el resumen es de otro mes, lo gastado arranca de cero
 * y todos los fijos cuentan como pendientes. `null` si el resumen no trae ¿Lo compro?.
 */
export function phoneBuyNumbers(snap: Snapshot | undefined, pending: PhoneEntry[], today: string): (BuyNumbers & { stale: boolean }) | null {
  const b = snap?.b
  if (!snap || !b) return null
  const month = today.slice(0, 7)
  const stale = b.m !== month
  const reserve = new Set(snap.accounts.filter((a) => a.r).map((a) => a.i))
  const catByName = new Map(snap.cats.map((c) => [norm(c.n), c.i]))

  const cats = new Map<string, CatMonth>()
  for (const c of snap.cats.filter((x) => x.t === 'expense')) cats.set(c.i, { categoryId: c.i, spent: 0, count: 0, frequent: false })
  for (const c of b.c) {
    const x = cats.get(c.i) ?? { categoryId: c.i, spent: 0, count: 0, frequent: false }
    cats.set(c.i, { ...x, spent: stale ? 0 : c.s, count: stale ? 0 : c.k, limit: c.l, frequent: !!c.f })
  }

  let available = b.av
  for (const e of pending) {
    const arsAcc = e.ac && reserve.has(e.ac) ? null : e.ac
    if (e.k === 'transfer') {
      if ((e.c ?? 'ARS') === 'ARS') {
        const fromRes = !!e.ac && reserve.has(e.ac)
        const toRes = !!e.ta && reserve.has(e.ta)
        if (fromRes && !toRes) available += e.a
        else if (!fromRes && toRes) available -= e.a
      }
    } else if (e.k === 'expense' || e.k === 'income') {
      const ars = (e.c ?? 'ARS') === 'ARS'
      if (ars && arsAcc !== null) available += e.k === 'income' ? e.a : -e.a
      if (e.k === 'expense' && e.d.startsWith(month)) {
        const id = (e.ca && cats.has(e.ca) ? e.ca : undefined) ?? (e.can ? catByName.get(norm(e.can)) : undefined)
        const c = id ? cats.get(id) : undefined
        if (c) {
          c.spent += ars ? e.a : e.a * (e.r ?? snap.s.rate)
          c.count++
        }
      }
    } else if (arsAcc !== null) {
      const ars = e.a * (e.r ?? 0)
      available += e.k === 'fx_buy' ? -(ars + (e.f ?? 0)) : ars - (e.f ?? 0)
    }
  }

  return { month, available, pendingFixed: stale ? b.fo : b.pf, fixedOut: b.fo, fixedIn: b.fi, cats: [...cats.values()], stale }
}

/** Al recibir un resumen: suma lo que la compu manda a pensar y toma las decisiones que se tomaron allá. */
export function mergeThinkFromPc(mine: PhoneThink[], pc: ThinkItem[], now = Date.now()): PhoneThink[] {
  const out = mine.map((t) => ({ ...t }))
  for (const p of pc) {
    const i = out.findIndex((t) => t.id === p.id)
    if (i < 0) out.push({ ...p })
    else if (out[i].status === 'waiting' && p.status !== 'waiting') out[i] = { ...out[i], status: p.status, decidedAt: p.decidedAt, txId: p.txId, u: undefined }
  }
  // Lo decidido hace más de un mes y ya pasado a la compu no hace falta guardarlo
  return out.filter((t) => t.status === 'waiting' || t.u || now - (t.decidedAt ?? 0) < MONTH_MS)
}

/* ================= Celular → compu ================= */


/** Sólo la cuenta pedida (por id o por nombre), sin elegir una por defecto. */
function findAccount(accounts: Account[], id: string | undefined, name: string | undefined): Account | undefined {
  return (id ? accounts.find((a) => a.id === id) : undefined) ?? (name ? accounts.find((a) => norm(a.name) === norm(name) && !a.archived) : undefined)
}

function resolveAccount(accounts: Account[], id: string | undefined, name: string | undefined, currency: Currency): Account | undefined {
  const byId = id ? accounts.find((a) => a.id === id) : undefined
  if (byId) return byId
  const byName = name ? accounts.find((a) => norm(a.name) === norm(name) && !a.archived) : undefined
  if (byName) return byName
  return (
    accounts.find((a) => a.currency === currency && !a.archived && !a.isReserve) ?? accounts.find((a) => a.currency === currency && !a.archived)
  )
}

export function applyPhoneEntries(d: Data, entries: PhoneEntry[], think: PhoneThink[] = []): { data: Data; added: number; skipped: number; thought: number } {
  const txs = [...d.txs]
  const thinking = [...d.thinking]
  let thought = 0
  const operations = [...d.operations]
  const existing = new Set(txs.map((t) => t.id))
  let added = 0
  let skipped = 0

  const resolveCat = (id: string | undefined, name: string | undefined, type: 'income' | 'expense') => {
    const cats = d.categories.filter((c) => c.type === type)
    return (
      (id && cats.find((c) => c.id === id)) ||
      (name && cats.find((c) => norm(c.name) === norm(name))) ||
      cats.find((c) => norm(c.name) === (type === 'expense' ? 'otros gastos' : 'otros ingresos')) ||
      cats[cats.length - 1]
    )
  }
  const resolveOp = (id?: string, name?: string): string | undefined => {
    if (id && operations.some((o) => o.id === id)) return id
    if (!name?.trim()) return undefined
    const found = operations.find((o) => norm(o.name) === norm(name))
    if (found) return found.id
    const op = { id: uid(), name: name.trim(), createdAt: Date.now(), closed: false }
    operations.push(op)
    return op.id
  }

  for (const e of entries) {
    const txId = `ph_${e.id}`
    if (existing.has(txId)) {
      skipped++
      continue
    }
    let tx: Tx | null = null
    const common = { id: txId, createdAt: e.t, date: e.d, note: e.n || undefined, place: e.p || undefined }
    if (e.k === 'transfer') {
      const from = findAccount(d.accounts, e.ac, e.acn)
      const to = findAccount(d.accounts, e.ta, e.tan)
      if (from && to && from.id !== to.id && from.currency === to.currency) {
        tx = { ...common, type: 'transfer', accountId: from.id, toAccountId: to.id, amount: e.a }
      }
    } else if (e.k === 'expense' || e.k === 'income') {
      const a = resolveAccount(d.accounts, e.ac, e.acn, e.c ?? 'ARS')
      if (a) {
        tx = {
          ...common,
          type: e.k,
          accountId: a.id,
          amount: e.a,
          categoryId: resolveCat(e.ca, e.can, e.k)?.id,
          rate: a.currency === 'USD' ? e.r : undefined,
        }
      }
    } else {
      const ars = resolveAccount(d.accounts, e.ac, e.acn, 'ARS')
      const usd = resolveAccount(d.accounts, e.ua, e.uan, 'USD')
      const rate = e.r ?? 0
      const fee = e.f || undefined
      if (ars && usd && rate > 0) {
        const operationId = resolveOp(e.op, e.opn)
        tx =
          e.k === 'fx_buy'
            ? { ...common, type: 'fx_buy', accountId: ars.id, toAccountId: usd.id, amount: e.a * rate, toAmount: e.a, rate, fee, fxKind: e.x, operationId }
            : { ...common, type: 'fx_sell', accountId: usd.id, toAccountId: ars.id, amount: e.a, toAmount: e.a * rate - (e.f ?? 0), rate, fee, fxKind: e.x, operationId }
      }
    }
    if (tx) {
      txs.push(tx)
      existing.add(txId)
      added++
    } else skipped++
  }
  for (const p of think) {
    const { cn, u: _u, ...item } = p
    const categoryId = item.categoryId || cn ? resolveCat(item.categoryId, cn, 'expense')?.id : undefined
    const i = thinking.findIndex((t) => t.id === item.id)
    if (i < 0) {
      thinking.push({ ...item, categoryId })
      thought++
    } else if (thinking[i].status === 'waiting' && item.status !== 'waiting') {
      thinking[i] = { ...thinking[i], status: item.status, decidedAt: item.decidedAt, txId: item.txId }
      thought++
    }
  }
  return { data: { ...d, txs, operations, thinking }, added, skipped, thought }
}
