import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { ArrowDownLeft, ArrowLeftRight, ArrowUpRight, DollarSign, Trash2 } from 'lucide-react'
import { balances, monthTotals, operationStats, usdPosition } from '../lib/calc'
import { fmtMoney, fmtNumber, parseAmount, todayISO } from '../lib/format'
import { valuationRate, type Rates } from '../lib/rates'
import { useData } from '../lib/store'
import { FX_LABEL, type FxKind, type Tx, type TxType } from '../lib/types'
import { celebrate } from './fx'
import { CatIcon } from './icons'
import { Button, Field, Input, Modal, Segmented, Select, cx } from './ui'

export interface SheetInit {
  type?: TxType
  tx?: Tx
  preset?: Partial<Tx>
  onSaved?: (t: Tx) => void
}

const LAST_KEY = 'gastulis:last'
type Last = Partial<Record<string, string>>
const readLast = (): Last => {
  try {
    return JSON.parse(localStorage.getItem(LAST_KEY) ?? '{}')
  } catch {
    return {}
  }
}

const TYPES: { value: TxType; label: ReactNode }[] = [
  { value: 'expense', label: 'Gasto' },
  { value: 'income', label: 'Ingreso' },
  { value: 'transfer', label: 'Transferir' },
  { value: 'fx_buy', label: 'Comprar US$' },
  { value: 'fx_sell', label: 'Vender US$' },
]

const str = (n?: number) => (n === undefined || n === null ? '' : String(n).replace('.', ','))

export function AddSheet({ init, onClose, rates }: { init: SheetInit | null; onClose: () => void; rates: Rates | null }) {
  const { data, actions } = useData()
  const open = !!init
  const editing = init?.tx

  const accounts = data.accounts.filter((a) => !a.archived || a.id === editing?.accountId || a.id === editing?.toAccountId)
  const arsAccs = accounts.filter((a) => a.currency === 'ARS')
  const usdAccs = accounts.filter((a) => a.currency === 'USD')

  const [type, setType] = useState<TxType>('expense')
  const [date, setDate] = useState(todayISO())
  const [amount, setAmount] = useState('')
  const [accountId, setAccountId] = useState('')
  const [toAccountId, setToAccountId] = useState('')
  const [categoryId, setCategoryId] = useState('')
  const [note, setNote] = useState('')
  const [usd, setUsd] = useState('')
  const [rate, setRate] = useState('')
  const [fxKind, setFxKind] = useState<FxKind>('blue')
  const [place, setPlace] = useState('')
  const [fee, setFee] = useState('')
  const [tried, setTried] = useState(false)
  const [operationId, setOperationId] = useState('')

  const defaultRateFor = (t: TxType, k: FxKind) => {
    const q = rates?.[k]
    if (!q) return ''
    return str(t === 'fx_sell' ? q.compra : q.venta)
  }

  // Inicializar al abrir
  useEffect(() => {
    if (!init) return
    const t = init.tx
    const p = { ...init.preset, ...t }
    const ty = t?.type ?? init.type ?? p.type ?? 'expense'
    const last = readLast()
    setTried(false)
    setType(ty)
    setDate(p.date ?? todayISO())
    setNote(p.note ?? '')
    setPlace(p.place ?? '')
    setOperationId(p.operationId ?? '')
    setFee(str(p.fee))
    const k = p.fxKind ?? (last.fxKind as FxKind) ?? 'blue'
    setFxKind(k)
    setCategoryId(p.categoryId ?? '')
    if (ty === 'fx_buy') {
      setAccountId(p.accountId ?? last.fx_buy_from ?? arsAccs[0]?.id ?? '')
      setToAccountId(p.toAccountId ?? last.fx_buy_to ?? usdAccs[0]?.id ?? '')
      setUsd(str(p.toAmount))
      setRate(p.rate ? str(p.rate) : defaultRateFor(ty, k))
      setAmount('')
    } else if (ty === 'fx_sell') {
      setAccountId(p.accountId ?? last.fx_sell_from ?? usdAccs[0]?.id ?? '')
      setToAccountId(p.toAccountId ?? last.fx_sell_to ?? arsAccs[0]?.id ?? '')
      setUsd(str(p.amount))
      setRate(p.rate ? str(p.rate) : defaultRateFor(ty, k))
      setAmount('')
    } else {
      setAccountId(p.accountId ?? last[ty] ?? accounts.find((a) => !a.isReserve)?.id ?? '')
      setToAccountId(p.toAccountId ?? '')
      setAmount(str(p.amount))
      setRate(str(p.rate))
      setUsd('')
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [init])

  const changeType = (t: TxType) => {
    setType(t)
    setTried(false)
    const last = readLast()
    if (t === 'fx_buy') {
      setAccountId(last.fx_buy_from ?? arsAccs[0]?.id ?? '')
      setToAccountId(last.fx_buy_to ?? usdAccs[0]?.id ?? '')
      setRate(defaultRateFor(t, fxKind))
    } else if (t === 'fx_sell') {
      setAccountId(last.fx_sell_from ?? usdAccs[0]?.id ?? '')
      setToAccountId(last.fx_sell_to ?? arsAccs[0]?.id ?? '')
      setRate(defaultRateFor(t, fxKind))
    } else {
      setAccountId(last[t] ?? accounts.find((a) => !a.isReserve)?.id ?? '')
      if (t === 'transfer') setToAccountId('')
      setRate('')
    }
    setCategoryId('')
  }

  const acc = data.accounts.find((a) => a.id === accountId)
  const toAcc = data.accounts.find((a) => a.id === toAccountId)
  const cats = data.categories.filter((c) => !c.archived && c.type === (type === 'income' ? 'income' : 'expense'))

  // Saldos sin contar el movimiento que se está editando
  const balNoEdit = useMemo(() => balances(editing ? { ...data, txs: data.txs.filter((t) => t.id !== editing.id) } : data), [data, editing])

  const openOps = data.operations.filter((o) => !o.closed || o.id === operationId)
  const places = useMemo(() => [...new Set(data.txs.map((t) => t.place).filter(Boolean))] as string[], [data.txs])

  const nAmount = parseAmount(amount)
  const nUsd = parseAmount(usd)
  const nRate = parseAmount(rate)
  const nFee = parseAmount(fee) ?? 0
  const isFx = type === 'fx_buy' || type === 'fx_sell'
  const usdNonFx = !isFx && acc?.currency === 'USD' && (type === 'income' || type === 'expense')
  const valRate = valuationRate(rates, data.settings)

  let error: string | null = null
  if (isFx) {
    if (!nUsd || nUsd <= 0) error = 'Ingresá la cantidad de dólares'
    else if (!nRate || nRate <= 0) error = 'Ingresá el precio'
    else if (!acc || !toAcc) error = 'Elegí las cuentas'
    else if (type === 'fx_sell' && nUsd > (balNoEdit[accountId] ?? 0) + 1e-9)
      error = `No te alcanza: en ${acc.name} tenés ${fmtMoney(balNoEdit[accountId] ?? 0, 'USD')}`
    else if (nFee < 0) error = 'La comisión no puede ser negativa'
  } else {
    if (!nAmount || nAmount <= 0) error = 'Ingresá un monto mayor a 0'
    else if (!acc) error = 'Elegí una cuenta'
    else if (type === 'transfer') {
      if (!toAcc) error = 'Elegí la cuenta destino'
      else if (toAcc.id === acc.id) error = 'Elegí dos cuentas distintas'
      else if (toAcc.currency !== acc.currency) error = 'Para pasar de pesos a dólares usá Comprar/Vender US$'
    }
  }

  const fxTotal = isFx && nUsd && nRate ? nUsd * nRate : 0

  const outflow = type === 'fx_buy' ? fxTotal + nFee : type === 'expense' || type === 'transfer' ? (nAmount ?? 0) : 0
  const warn = !error && acc && outflow > 0 && (balNoEdit[accountId] ?? 0) - outflow < -1e-9 ? `Ojo: ${acc.name} quedaría en ${fmtMoney((balNoEdit[accountId] ?? 0) - outflow, acc.currency, { decimals: false })}` : null

  const save = () => {
    setTried(true)
    if (error || !acc) return
    let t: Omit<Tx, 'id' | 'createdAt'>
    const common = { date, note: note.trim() || undefined }
    if (type === 'fx_buy') {
      t = { ...common, type, accountId, toAccountId, amount: fxTotal, toAmount: nUsd!, rate: nRate!, fxKind, place: place.trim() || undefined, fee: nFee || undefined, operationId: operationId || undefined }
    } else if (type === 'fx_sell') {
      t = { ...common, type, accountId, toAccountId, amount: nUsd!, toAmount: fxTotal - nFee, rate: nRate!, fxKind, place: place.trim() || undefined, fee: nFee || undefined, operationId: operationId || undefined }
    } else if (type === 'transfer') {
      t = { ...common, type, accountId, toAccountId, amount: nAmount! }
    } else {
      t = {
        ...common,
        type,
        accountId,
        amount: nAmount!,
        categoryId: categoryId || cats[cats.length - 1]?.id,
        place: place.trim() || undefined,
        rate: usdNonFx ? (nRate ?? (valRate || undefined)) : undefined,
        recurringId: init?.preset?.recurringId ?? editing?.recurringId,
      }
    }
    const last = readLast()
    if (type === 'fx_buy') Object.assign(last, { fx_buy_from: accountId, fx_buy_to: toAccountId, fxKind })
    else if (type === 'fx_sell') Object.assign(last, { fx_sell_from: accountId, fx_sell_to: toAccountId, fxKind })
    else last[type] = accountId
    localStorage.setItem(LAST_KEY, JSON.stringify(last))

    let saved: Tx
    if (editing) {
      saved = { ...t, id: editing.id, createdAt: editing.createdAt }
      actions.updateTx(saved)
    } else saved = actions.addTx(t)
    init?.onSaved?.(saved)
    onClose()
    if (!editing) celebrateTx(saved)
  }

  const celebrateTx = (s: Tx) => {
    const after = { ...data, txs: [...data.txs.filter((x) => x.id !== s.id), s] }
    const op = s.operationId ? data.operations.find((o) => o.id === s.operationId) : undefined
    if (op && s.type === 'fx_sell') {
      const st = operationStats(after, op.id)
      if (st.profit >= 0) celebrate({ kind: 'win', title: `${op.name}: +${fmtMoney(st.profit, 'ARS', { decimals: false })}`, subtitle: `Ganancia acumulada de la operación (${fmtNumber(st.profitPct, 1)}%)` })
      else celebrate({ kind: 'loss', title: `${op.name}: ${fmtMoney(st.profit, 'ARS', { decimals: false })}`, subtitle: 'La operación va en pérdida' })
    } else if (s.type === 'fx_sell') {
      const p = usdPosition(after).sales[s.id]?.profit ?? 0
      if (p >= 0) celebrate({ kind: 'win', title: `¡Ganaste ${fmtMoney(p, 'ARS', { decimals: false })}!`, subtitle: `Vendiste ${fmtMoney(s.amount, 'USD')} a ${fmtNumber(s.rate ?? 0)}` })
      else celebrate({ kind: 'loss', title: `Perdiste ${fmtMoney(-p, 'ARS', { decimals: false })}`, subtitle: 'Vendiste por debajo de tu precio promedio' })
    } else if (s.type === 'fx_buy') {
      celebrate({ kind: 'income', title: `+${fmtMoney(s.toAmount ?? 0, 'USD')} al colchón`, subtitle: `A ${fmtNumber(s.rate ?? 0)}${s.place ? ` en ${s.place}` : ''}` })
    } else if (s.type === 'income') {
      celebrate({ kind: 'income', title: `¡Entró plata! +${fmtMoney(s.amount, acc?.currency ?? 'ARS', { decimals: false })}` })
    } else if (s.type === 'expense') {
      const m = monthTotals(after, s.date.slice(0, 7), valRate)
      if (m.expense > m.income && m.income > 0) celebrate({ kind: 'loss', title: 'Este mes vas en rojo', subtitle: `Gastaste ${fmtMoney(m.expense - m.income, 'ARS', { decimals: false })} más de lo que entró` })
      else celebrate({ kind: 'expense', title: `Gasto anotado: ${fmtMoney(s.amount, acc?.currency ?? 'ARS', { decimals: false })}` })
    } else celebrate({ kind: 'neutral', title: 'Transferencia anotada' })
  }

  // Ganancia estimada en ventas
  const sellPreview = useMemo(() => {
    if (type !== 'fx_sell' || !nUsd || !nRate) return null
    const fake: Tx = { id: '__preview', createdAt: editing?.createdAt ?? Date.now(), date, type, accountId, toAccountId, amount: nUsd, toAmount: nUsd * nRate - nFee, rate: nRate }
    const others = data.txs.filter((x) => x.id !== editing?.id)
    if (operationId) {
      // Dentro de una operación: diferencia contra el promedio de ESA operación
      const before = operationStats({ ...data, txs: others }, operationId)
      const after = operationStats({ ...data, txs: [...others, { ...fake, operationId }] }, operationId)
      return { profit: after.profit - before.profit, avgCostAtSale: before.openUsd > 0 ? before.openCost / before.openUsd : 0, inOp: true }
    }
    const r = usdPosition({ ...data, txs: [...others, fake] }).sales['__preview']
    return r ? { ...r, inOp: false } : null
  }, [type, nUsd, nRate, nFee, date, accountId, toAccountId, data, editing, operationId])

  const remove = () => {
    if (editing && confirm('¿Borrar este movimiento? No se puede deshacer.')) {
      actions.deleteTx(editing.id)
      onClose()
    }
  }

  const icon = { expense: ArrowUpRight, income: ArrowDownLeft, transfer: ArrowLeftRight, fx_buy: DollarSign, fx_sell: DollarSign }[type]
  const Icon = icon

  return (
    <Modal open={open} onClose={onClose} title={<span className="flex items-center gap-2"><Icon size={18} className="text-accent" />{editing ? 'Editar movimiento' : 'Cargar movimiento'}</span>}>
      <form
        onSubmit={(e) => {
          e.preventDefault()
          save()
        }}
        className="space-y-4"
      >
        <Segmented value={type} onChange={changeType} options={TYPES} />

        {!isFx && (
          <Field label={`Monto ${acc ? `(${acc.currency === 'USD' ? 'US$' : '$'})` : ''}`}>
            <Input autoFocus inputMode="decimal" placeholder="0" value={amount} onChange={(e) => setAmount(e.target.value)} className="text-xl font-semibold md:text-2xl" />
          </Field>
        )}

        {isFx && (
          <>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Cantidad (US$)">
                <Input autoFocus inputMode="decimal" placeholder="100" value={usd} onChange={(e) => setUsd(e.target.value)} className="text-xl font-semibold" />
              </Field>
              <Field label="Precio ($ por US$)" hint={rates?.[fxKind] ? `${FX_LABEL[fxKind]} hoy: ${fmtNumber(rates[fxKind]!.compra, 0)} / ${fmtNumber(rates[fxKind]!.venta, 0)}` : undefined}>
                <Input inputMode="decimal" placeholder="1200" value={rate} onChange={(e) => setRate(e.target.value)} className="text-xl font-semibold" />
              </Field>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Tipo de dólar">
                <Select
                  value={fxKind}
                  onChange={(e) => {
                    const k = e.target.value as FxKind
                    setFxKind(k)
                    const r = defaultRateFor(type, k)
                    if (r) setRate(r)
                  }}
                >
                  {(Object.keys(FX_LABEL) as FxKind[]).map((k) => (
                    <option key={k} value={k}>
                      {FX_LABEL[k]}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Comisión ($)">
                <Input inputMode="decimal" placeholder="0" value={fee} onChange={(e) => setFee(e.target.value)} />
              </Field>
            </div>
            <Field label={type === 'fx_buy' ? '¿Dónde compraste?' : '¿Dónde vendiste?'}>
              <Input list="places" placeholder="Ej: Cueva Florida, Banco Galicia, app del banco…" value={place} onChange={(e) => setPlace(e.target.value)} />
              <datalist id="places">
                {places.map((p) => (
                  <option key={p} value={p} />
                ))}
              </datalist>
            </Field>
            {openOps.length > 0 && (
              <Field label="Operación (rulito)" hint="Opcional: agrupá esta tanda para calcular la diferencia">
                <Select value={operationId} onChange={(e) => setOperationId(e.target.value)}>
                  <option value="">Ninguna (ahorro / suelto)</option>
                  {openOps.map((o) => (
                    <option key={o.id} value={o.id}>
                      {o.name}
                    </option>
                  ))}
                </Select>
              </Field>
            )}
          </>
        )}

        <div className={cx('grid gap-3', (type === 'transfer' || isFx) && 'grid-cols-2')}>
          <Field label={type === 'fx_buy' ? 'Pagás desde ($)' : type === 'fx_sell' ? 'Sacás de (US$)' : type === 'transfer' ? 'Desde' : 'Cuenta'}>
            <Select value={accountId} onChange={(e) => setAccountId(e.target.value)}>
              <option value="">Elegir…</option>
              {(type === 'fx_buy' ? arsAccs : type === 'fx_sell' ? usdAccs : accounts).map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name} · {fmtMoney(balNoEdit[a.id] ?? 0, a.currency, { decimals: false })}
                </option>
              ))}
            </Select>
          </Field>
          {(type === 'transfer' || isFx) && (
            <Field label={type === 'fx_buy' ? 'Guardás en (US$)' : type === 'fx_sell' ? 'Cobrás en ($)' : 'Hacia'}>
              <Select value={toAccountId} onChange={(e) => setToAccountId(e.target.value)}>
                <option value="">Elegir…</option>
                {(type === 'fx_buy' ? usdAccs : type === 'fx_sell' ? arsAccs : accounts.filter((a) => a.id !== accountId && (!acc || a.currency === acc.currency))).map(
                  (a) => (
                    <option key={a.id} value={a.id}>
                      {a.name}
                      {a.isReserve ? ' (reserva)' : ''}
                    </option>
                  ),
                )}
              </Select>
            </Field>
          )}
        </div>

        {isFx && fxTotal > 0 && (
          <div className="rounded-xl bg-bg p-3 text-sm">
            {type === 'fx_buy' ? (
              <div className="flex justify-between">
                <span className="text-mute">Total que pagás</span>
                <span className="font-semibold">{fmtMoney(fxTotal + nFee, 'ARS')}</span>
              </div>
            ) : (
              <div className="flex justify-between">
                <span className="text-mute">Total que cobrás</span>
                <span className="font-semibold">{fmtMoney(fxTotal - nFee, 'ARS')}</span>
              </div>
            )}
            {sellPreview && (
              <div className={cx('mt-1 flex justify-between font-semibold', sellPreview.profit >= 0 ? 'text-pos' : 'text-neg')}>
                <span>{sellPreview.profit >= 0 ? 'Ganancia' : 'Pérdida'} {sellPreview.inOp ? 'en la operación' : 'vs tu promedio'} ({fmtNumber(sellPreview.avgCostAtSale)})</span>
                <span>{fmtMoney(Math.abs(sellPreview.profit), 'ARS', { decimals: false })}</span>
              </div>
            )}
            {nFee > 0 && nUsd ? (
              <div className="mt-1 flex justify-between text-xs text-mute">
                <span>Precio efectivo con comisión</span>
                <span>{fmtNumber((type === 'fx_buy' ? fxTotal + nFee : fxTotal - nFee) / nUsd)}</span>
              </div>
            ) : null}
          </div>
        )}

        {(type === 'income' || type === 'expense') && (
          <div>
            <span className="mb-1 block text-xs font-medium text-mute">Categoría</span>
            <div className="grid grid-cols-4 gap-1.5 md:gap-2">
              {cats.map((c) => (
                <button
                  type="button"
                  key={c.id}
                  onClick={() => setCategoryId(c.id)}
                  className={cx(
                    'flex min-w-0 flex-col items-center gap-1 rounded-xl border p-1.5 text-[11px] transition md:p-2 md:text-xs',
                    categoryId === c.id ? 'border-accent bg-accent/10 text-ink' : 'border-line text-mute hover:text-ink',
                  )}
                >
                  <CatIcon name={c.icon} color={c.color} size={16} />
                  <span className="w-full truncate text-center">{c.name}</span>
                </button>
              ))}
            </div>
          </div>
        )}

        {usdNonFx && (
          <Field label="Cotización para convertir a pesos" hint={`Si lo dejás vacío se usa ${valRate ? fmtNumber(valRate, 0) : 'la de valuación'}`}>
            <Input inputMode="decimal" placeholder={valRate ? str(valRate) : ''} value={rate} onChange={(e) => setRate(e.target.value)} />
          </Field>
        )}

        <div className="grid grid-cols-2 gap-3">
          <Field label="Fecha">
            <Input type="date" value={date} max="2100-12-31" onChange={(e) => setDate(e.target.value || todayISO())} />
          </Field>
          {(type === 'income' || type === 'expense') ? (
            <Field label={type === 'expense' ? '¿Dónde?' : '¿De quién?'}>
              <Input list="places" placeholder="Opcional" value={place} onChange={(e) => setPlace(e.target.value)} />
            </Field>
          ) : (
            <Field label="Nota">
              <Input placeholder="Opcional" value={note} onChange={(e) => setNote(e.target.value)} />
            </Field>
          )}
        </div>
        {(type === 'income' || type === 'expense') && (
          <Field label="Nota">
            <Input placeholder="Opcional" value={note} onChange={(e) => setNote(e.target.value)} />
          </Field>
        )}

        {tried && error && <div className="rounded-xl bg-neg/10 p-3 text-sm text-neg">{error}</div>}
        {warn && <div className="rounded-xl bg-amber-500/10 p-3 text-sm text-amber-300">{warn}</div>}

        <div className="flex gap-2 pt-1">
          {editing && (
            <Button type="button" variant="danger" onClick={remove} aria-label="Borrar">
              <Trash2 size={18} />
            </Button>
          )}
          <Button type="submit" className="flex-1 py-3 text-base">
            {editing ? 'Guardar cambios' : 'Guardar'}
          </Button>
        </div>
      </form>
    </Modal>
  )
}
