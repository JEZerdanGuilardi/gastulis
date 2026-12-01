import { ArrowLeftRight, DollarSign, Repeat } from 'lucide-react'
import type { ReactNode } from 'react'
import { fmtDate, fmtMoney, fmtNumber } from '../lib/format'
import type { UsdPosition } from '../lib/calc'
import { useData } from '../lib/store'
import { FX_LABEL, type Tx } from '../lib/types'
import { CatIcon } from './icons'
import { cx } from './ui'

const WEEKDAYS = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado']

function dayLabel(iso: string) {
  const [y, m, d] = iso.split('-').map(Number)
  const dt = new Date(y, m - 1, d)
  const today = new Date()
  const yest = new Date()
  yest.setDate(today.getDate() - 1)
  const same = (a: Date, b: Date) => a.toDateString() === b.toDateString()
  if (same(dt, today)) return 'Hoy'
  if (same(dt, yest)) return 'Ayer'
  return `${WEEKDAYS[dt.getDay()]} ${fmtDate(iso)}`
}

export function TxRow({ t, onClick, sales }: { t: Tx; onClick?: () => void; sales?: UsdPosition['sales'] }) {
  const { data } = useData()
  const acc = data.accounts.find((a) => a.id === t.accountId)
  const to = t.toAccountId ? data.accounts.find((a) => a.id === t.toAccountId) : undefined
  const cat = t.categoryId ? data.categories.find((c) => c.id === t.categoryId) : undefined
  const cur = acc?.currency ?? 'ARS'

  let icon = <CatIcon name={cat?.icon} color={cat?.color} />
  let title = cat?.name ?? 'Sin categoría'
  let sub = acc?.name ?? ''
  let amount: ReactNode = null

  if (t.type === 'income') amount = <span className="text-pos">+{fmtMoney(t.amount, cur)}</span>
  else if (t.type === 'expense') amount = <span>-{fmtMoney(t.amount, cur)}</span>
  else if (t.type === 'transfer') {
    icon = (
      <span className="inline-flex rounded-xl bg-sky-500/15 p-2 text-sky-400">
        <ArrowLeftRight size={18} />
      </span>
    )
    title = to?.isReserve ? `Apartado a ${to.name}` : acc?.isReserve ? `Retiro de ${acc.name}` : 'Transferencia'
    sub = `${acc?.name ?? '?'} → ${to?.name ?? '?'}`
    amount = <span className="text-mute">{fmtMoney(t.amount, cur)}</span>
  } else {
    const buy = t.type === 'fx_buy'
    const usd = buy ? (t.toAmount ?? 0) : t.amount
    icon = (
      <span className={cx('inline-flex rounded-xl p-2', buy ? 'bg-emerald-500/15 text-emerald-400' : 'bg-amber-500/15 text-amber-400')}>
        <DollarSign size={18} />
      </span>
    )
    title = `${buy ? 'Compra' : 'Venta'} ${fmtMoney(usd, 'USD')}`
    const op = t.operationId ? data.operations.find((o) => o.id === t.operationId) : undefined
    sub = [op && `🔁 ${op.name}`, t.fxKind && FX_LABEL[t.fxKind], t.place, t.rate && `a ${fmtNumber(t.rate)}`].filter(Boolean).join(' · ')
    const profit = !buy && sales?.[t.id]?.profit
    amount = (
      <div className="text-right">
        <div className={buy ? '' : 'text-pos'}>{buy ? '-' : '+'}{fmtMoney(buy ? t.amount + (t.fee ?? 0) : (t.toAmount ?? 0), 'ARS')}</div>
        {typeof profit === 'number' && (
          <div className={cx('text-xs', profit >= 0 ? 'text-pos' : 'text-neg')}>
            {profit >= 0 ? 'Ganancia ' : 'Pérdida '}
            {fmtMoney(Math.abs(profit), 'ARS', { decimals: false })}
          </div>
        )}
      </div>
    )
  }

  if ((t.type === 'income' || t.type === 'expense') && t.place) sub = `${t.place} · ${sub}`

  return (
    <button onClick={onClick} className="flex w-full items-center gap-3 rounded-xl px-2 py-2.5 text-left transition hover:bg-panel2">
      {icon}
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-1 truncate font-medium">
          {title}
          {t.recurringId && <Repeat size={12} className="text-mute" />}
        </div>
        <div className="truncate text-xs text-mute">
          {sub}
          {t.note ? ` · ${t.note}` : ''}
        </div>
      </div>
      <div className="shrink-0 text-right font-semibold">{amount}</div>
    </button>
  )
}

export function TxList({ txs, onEdit, sales, grouped = true }: { txs: Tx[]; onEdit: (t: Tx) => void; sales?: UsdPosition['sales']; grouped?: boolean }) {
  const sorted = [...txs].sort((a, b) => (a.date === b.date ? b.createdAt - a.createdAt : a.date < b.date ? 1 : -1))
  if (!grouped) return <div>{sorted.map((t) => <TxRow key={t.id} t={t} onClick={() => onEdit(t)} sales={sales} />)}</div>
  const groups: { date: string; items: Tx[] }[] = []
  for (const t of sorted) {
    const g = groups[groups.length - 1]
    if (g && g.date === t.date) g.items.push(t)
    else groups.push({ date: t.date, items: [t] })
  }
  return (
    <div className="space-y-3">
      {groups.map((g) => (
        <div key={g.date}>
          <div className="px-2 pb-1 text-xs font-semibold text-mute">{dayLabel(g.date)}</div>
          {g.items.map((t) => (
            <TxRow key={t.id} t={t} onClick={() => onEdit(t)} sales={sales} />
          ))}
        </div>
      ))}
    </div>
  )
}
