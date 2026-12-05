import { Banknote, Landmark, PiggyBank, Smartphone } from 'lucide-react'
import { useMemo, useState } from 'react'
import { accountLedger, type UsdPosition } from '../lib/calc'
import { fmtDate, fmtMoney } from '../lib/format'
import { useData } from '../lib/store'
import type { AccountKind, Tx } from '../lib/types'
import { TxRow } from './TxList'
import { Card, Empty, SectionTitle, cx } from './ui'

const KEY = 'gastulis.homeAccount'
const SHOW = 15

const KIND_ICON: Record<AccountKind, typeof Banknote> = { cash: Banknote, bank: Landmark, wallet: Smartphone, other: PiggyBank }

function loadSel(): string | null {
  try {
    return localStorage.getItem(KEY)
  } catch {
    return null
  }
}
function saveSel(id: string) {
  try {
    localStorage.setItem(KEY, id)
  } catch {
    /* sin almacenamiento: queda solo en memoria */
  }
}

/** Saldo y detalle de una cuenta (Efectivo, Uala, etc.) en la pantalla principal. */
export function AccountsPanel({ bal, month, onEdit, sales }: { bal: Record<string, number>; month: string; onEdit: (t: Tx) => void; sales?: UsdPosition['sales'] }) {
  const { data } = useData()
  const [all, setAll] = useState(false)

  const accounts = useMemo(() => {
    const used = new Set(data.txs.flatMap((t) => [t.accountId, t.toAccountId]))
    return data.accounts
      .filter((a) => !a.archived && (Math.abs(bal[a.id] ?? 0) > 0.004 || used.has(a.id)))
      .sort((a, b) => Math.abs(bal[b.id] ?? 0) - Math.abs(bal[a.id] ?? 0))
  }, [data.accounts, data.txs, bal])

  const [selRaw, setSelRaw] = useState<string | null>(loadSel)
  const sel = accounts.find((a) => a.id === selRaw) ?? accounts[0]
  const select = (id: string) => {
    setSelRaw(id)
    setAll(false)
    saveSel(id)
  }

  const ledger = useMemo(() => (sel ? accountLedger(data, sel.id, month) : null), [data, sel, month])

  if (!sel || !ledger) return null
  const cur = sel.currency
  const rows = all ? ledger.rows : ledger.rows.slice(0, SHOW)

  return (
    <Card>
      <SectionTitle>Tus cuentas</SectionTitle>

      <div className="scroll-thin -mx-1 flex gap-2 overflow-x-auto px-1 pb-2">
        {accounts.map((a) => {
          const Icon = KIND_ICON[a.kind] ?? Smartphone
          const v = bal[a.id] ?? 0
          const on = a.id === sel.id
          return (
            <button
              key={a.id}
              onClick={() => select(a.id)}
              className={cx('min-w-[120px] shrink-0 rounded-xl border px-3 py-2 text-left transition', on ? 'border-accent/70 bg-accent/10' : 'border-line bg-bg hover:border-accent/40')}
            >
              <div className="flex items-center gap-1.5 text-xs text-mute">
                <span className="inline-block h-2 w-2 rounded-full" style={{ background: a.color }} />
                <Icon size={13} /> {a.name}
              </div>
              <div className={cx('text-sm font-bold', v < 0 && 'text-neg', a.currency === 'USD' && v >= 0 && 'text-usd')}>{fmtMoney(v, a.currency, { decimals: false })}</div>
            </button>
          )
        })}
      </div>

      <div className="rounded-xl bg-bg p-3">
        <div className="text-xs text-mute">Saldo en {sel.name}</div>
        <div className={cx('text-2xl font-extrabold md:text-3xl', ledger.balance < 0 && 'text-neg')}>{fmtMoney(ledger.balance, cur)}</div>
        <div className="mt-1 text-xs text-mute">
          Este mes: <span className="text-pos">entró +{fmtMoney(ledger.monthIn, cur, { decimals: false })}</span> · <span className="text-neg">salió -{fmtMoney(ledger.monthOut, cur, { decimals: false })}</span>
        </div>
        {ledger.balance < 0 && <div className="mt-1 text-xs text-amber-300">⚠ Saldo negativo: falta cargar algún ingreso o hay un gasto en la cuenta equivocada.</div>}
      </div>

      <div className="mt-3">
        {rows.length === 0 && <Empty>Esta cuenta no tiene movimientos.</Empty>}
        {rows.map((r, i) => {
          const prevDate = i > 0 ? rows[i - 1].tx.date : null
          return (
            <div key={r.tx.id}>
              {r.tx.date !== prevDate && <div className="px-2 pt-2 pb-1 text-xs font-semibold text-mute">{fmtDate(r.tx.date)}</div>}
              <TxRow t={r.tx} onClick={() => onEdit(r.tx)} sales={sales} />
              <div className="-mt-1 flex justify-end gap-3 px-2 pb-1 text-[11px]">
                <span className={r.delta >= 0 ? 'text-pos' : 'text-neg'}>
                  {r.delta >= 0 ? '+' : '-'}
                  {fmtMoney(Math.abs(r.delta), cur)} en {sel.name}
                </span>
                <span className="text-mute">quedó {fmtMoney(r.after, cur)}</span>
              </div>
            </div>
          )
        })}
        {(all || ledger.rows.length <= SHOW) && rows.length > 0 && (
          <div className="flex justify-between px-2 pt-2 text-[11px] text-mute">
            <span>Saldo inicial de la cuenta</span>
            <span>{fmtMoney(ledger.initial, cur)}</span>
          </div>
        )}
        {ledger.rows.length > SHOW && (
          <button className="mt-2 w-full text-center text-xs text-accent" onClick={() => setAll(!all)}>
            {all ? 'Ver menos' : `Ver los ${ledger.rows.length} movimientos de ${sel.name}`}
          </button>
        )}
      </div>
    </Card>
  )
}
