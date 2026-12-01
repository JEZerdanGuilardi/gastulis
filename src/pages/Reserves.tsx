import { ArrowDownToLine, ArrowUpFromLine, Plus, Target } from 'lucide-react'
import type { SheetInit } from '../components/AddSheet'
import { CountUp } from '../components/fx'
import { Button, Card, Empty, PageHeader, Progress, cx } from '../components/ui'
import { useDerived } from '../lib/derive'
import { fmtDate, fmtMoney, fmtNumber, todayISO } from '../lib/format'
import type { Rates } from '../lib/rates'
import { useData } from '../lib/store'

export function Reserves({ rates, openSheet, onNewReserve }: { rates: Rates | null; openSheet: (i: SheetInit) => void; onNewReserve: () => void }) {
  const { data } = useData()
  const d = useDerived(data, rates)
  const reserves = data.accounts.filter((a) => a.isReserve && !a.archived)
  const today = todayISO()

  return (
    <div className="space-y-5">
      <PageHeader
        title="Reservas"
        right={
          <Button size="sm" onClick={onNewReserve}>
            <Plus size={16} /> Nueva reserva
          </Button>
        }
      />
      <Card className="bg-[radial-gradient(120%_120%_at_0%_0%,#3b2a07_0%,#121821_60%)]">
        <div className="text-sm text-mute">Total apartado</div>
        <div className="text-2xl font-extrabold text-amber-300 md:text-3xl">
          <CountUp value={d.reservesArs} currency="ARS" decimals={false} />
        </div>
        {d.reservesUsd > 0 && <div className="font-semibold text-usd">+ {fmtMoney(d.reservesUsd, 'USD')}</div>}
        <div className="mt-1 text-xs text-mute">Esta plata no cuenta como "disponible" para gastar.</div>
      </Card>

      {reserves.length === 0 && <Empty>Creá una reserva (fondo de emergencia, viaje, auto…) y apartá plata para ella.</Empty>}

      <div className="grid gap-4 md:grid-cols-2">
        {reserves.map((r) => {
          const bal = d.bal[r.id] ?? 0
          const pct = r.goalAmount ? (bal / r.goalAmount) * 100 : 0
          const done = !!r.goalAmount && bal >= r.goalAmount
          let monthly: number | null = null
          if (r.goalAmount && r.goalDate && !done && r.goalDate > today) {
            const months = Math.max(1, (new Date(r.goalDate).getTime() - Date.now()) / (30.44 * 864e5))
            monthly = (r.goalAmount - bal) / months
          }
          const source = data.accounts.find((a) => !a.isReserve && !a.archived && a.currency === r.currency)
          return (
            <Card key={r.id} className={cx('anim-fade-up relative overflow-hidden', done && 'glow-gold')}>
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="flex items-center gap-2 font-semibold">
                    <span className="h-3 w-3 rounded-full" style={{ background: r.color }} />
                    {r.name} {done && '🏆'}
                  </div>
                  <div className="mt-1 text-xl font-bold md:text-2xl">{fmtMoney(bal, r.currency, { decimals: false })}</div>
                </div>
                {r.goalAmount ? (
                  <div className="text-right text-sm">
                    <div className="flex items-center justify-end gap-1 text-mute">
                      <Target size={14} /> Meta
                    </div>
                    <div className="font-semibold">{fmtMoney(r.goalAmount, r.currency, { decimals: false })}</div>
                    {r.goalDate && <div className="text-xs text-mute">para el {fmtDate(r.goalDate)}</div>}
                  </div>
                ) : null}
              </div>
              {r.goalAmount ? (
                <div className="mt-3">
                  <Progress pct={pct} tone={done ? 'pos' : undefined} />
                  <div className="mt-1 flex justify-between text-xs text-mute">
                    <span>{fmtNumber(Math.min(pct, 999), 0)}%</span>
                    {done ? <span className="text-pos">¡Meta cumplida!</span> : monthly ? <span>Apartá {fmtMoney(monthly, r.currency, { decimals: false })}/mes</span> : <span>Faltan {fmtMoney(r.goalAmount - bal, r.currency, { decimals: false })}</span>}
                  </div>
                </div>
              ) : null}
              <div className="mt-4 flex gap-2">
                <Button size="sm" className="flex-1" onClick={() => openSheet({ type: 'transfer', preset: { type: 'transfer', accountId: source?.id, toAccountId: r.id } })}>
                  <ArrowDownToLine size={16} /> Apartar
                </Button>
                <Button size="sm" variant="soft" className="flex-1" onClick={() => openSheet({ type: 'transfer', preset: { type: 'transfer', accountId: r.id, toAccountId: source?.id } })}>
                  <ArrowUpFromLine size={16} /> Retirar
                </Button>
              </div>
            </Card>
          )
        })}
      </div>
    </div>
  )
}
