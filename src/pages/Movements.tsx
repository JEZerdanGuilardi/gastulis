import { Download, Search } from 'lucide-react'
import { useMemo, useState } from 'react'
import type { SheetInit } from '../components/AddSheet'
import { TxList } from '../components/TxList'
import { Button, Card, Empty, Input, PageHeader, Select } from '../components/ui'
import { toArs } from '../lib/calc'
import { useDerived } from '../lib/derive'
import { downloadFile, exportCSV } from '../lib/exportData'
import { fmtMoney } from '../lib/format'
import type { Rates } from '../lib/rates'
import { useData } from '../lib/store'
import { TX_LABEL, type TxType } from '../lib/types'

export function Movements({ rates, openSheet }: { rates: Rates | null; openSheet: (i: SheetInit) => void }) {
  const { data } = useData()
  const d = useDerived(data, rates)
  const [q, setQ] = useState('')
  const [type, setType] = useState<'' | TxType>('')
  const [acc, setAcc] = useState('')
  const [cat, setCat] = useState('')
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')

  const filtered = useMemo(() => {
    const s = q.trim().toLowerCase()
    return data.txs.filter((t) => {
      if (type && t.type !== type) return false
      if (acc && t.accountId !== acc && t.toAccountId !== acc) return false
      if (cat && t.categoryId !== cat) return false
      if (from && t.date < from) return false
      if (to && t.date > to) return false
      if (s) {
        const c = data.categories.find((x) => x.id === t.categoryId)?.name ?? ''
        const a = data.accounts.find((x) => x.id === t.accountId)?.name ?? ''
        const hay = [t.note, t.place, c, a, TX_LABEL[t.type], String(t.amount)].join(' ').toLowerCase()
        if (!hay.includes(s)) return false
      }
      return true
    })
  }, [data, q, type, acc, cat, from, to])

  const totals = useMemo(() => {
    let inc = 0
    let exp = 0
    for (const t of filtered) {
      if (t.type === 'income') inc += toArs(data, t, d.rate)
      if (t.type === 'expense') exp += toArs(data, t, d.rate)
    }
    return { inc, exp }
  }, [filtered, data, d.rate])

  const exportFiltered = () => downloadFile(`gastulis-movimientos.csv`, exportCSV({ ...data, txs: filtered }), 'text/csv;charset=utf-8')
  const clear = () => {
    setQ('')
    setType('')
    setAcc('')
    setCat('')
    setFrom('')
    setTo('')
  }
  const active = q || type || acc || cat || from || to

  return (
    <div className="space-y-4">
      <PageHeader
        title="Movimientos"
        right={
          <Button variant="soft" size="sm" onClick={exportFiltered} disabled={!filtered.length}>
            <Download size={16} /> CSV
          </Button>
        }
      />
      <Card className="space-y-3">
        <div className="relative">
          <Search size={18} className="absolute top-3 left-3 text-mute" />
          <Input placeholder="Buscar por nota, lugar, categoría…" value={q} onChange={(e) => setQ(e.target.value)} className="pl-10" />
        </div>
        <div className="grid grid-cols-2 gap-2 md:grid-cols-5">
          <Select value={type} onChange={(e) => setType(e.target.value as TxType | '')}>
            <option value="">Todos los tipos</option>
            {(Object.keys(TX_LABEL) as TxType[]).map((k) => (
              <option key={k} value={k}>
                {TX_LABEL[k]}
              </option>
            ))}
          </Select>
          <Select value={acc} onChange={(e) => setAcc(e.target.value)}>
            <option value="">Todas las cuentas</option>
            {data.accounts.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
              </option>
            ))}
          </Select>
          <Select value={cat} onChange={(e) => setCat(e.target.value)}>
            <option value="">Todas las categorías</option>
            {data.categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </Select>
          <Input type="date" value={from} onChange={(e) => setFrom(e.target.value)} title="Desde" />
          <Input type="date" value={to} onChange={(e) => setTo(e.target.value)} title="Hasta" />
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
          <span className="text-mute">
            {filtered.length} movimientos · <span className="text-pos">+{fmtMoney(totals.inc, 'ARS', { decimals: false })}</span> ·{' '}
            <span className="text-neg">-{fmtMoney(totals.exp, 'ARS', { decimals: false })}</span> · neto{' '}
            <span className={totals.inc - totals.exp >= 0 ? 'text-pos' : 'text-neg'}>{fmtMoney(totals.inc - totals.exp, 'ARS', { decimals: false })}</span>
          </span>
          {active && (
            <button className="text-accent" onClick={clear}>
              Limpiar filtros
            </button>
          )}
        </div>
      </Card>
      <Card>{filtered.length ? <TxList txs={filtered} onEdit={(t) => openSheet({ tx: t })} sales={d.pos.sales} /> : <Empty>No hay movimientos con esos filtros.</Empty>}</Card>
    </div>
  )
}
