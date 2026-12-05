import { AlertTriangle, ArrowDownLeft, ArrowUpRight, Check, DollarSign, HandCoins, Hourglass, PiggyBank, RefreshCw, TrendingDown, TrendingUp, Wallet } from 'lucide-react'
import { useMemo } from 'react'
import { TrendChart } from '../components/charts'
import { CountUp, FloatingCoins, Glow, Particles, levelFor } from '../components/fx'
import { AccountsPanel } from '../components/AccountsPanel'
import { TxList } from '../components/TxList'
import { Button, Card, Empty, Progress, SectionTitle, cx } from '../components/ui'
import type { SheetInit } from '../components/AddSheet'
import { budgetStatus, dueRecurring, monthTotals, netWorthSeries, readyToDecide } from '../lib/calc'
import { useDerived } from '../lib/derive'
import { fmtMoney, fmtMonth, fmtNumber, todayISO } from '../lib/format'
import { rateAtFactory, useHistory, type Rates } from '../lib/rates'
import { useData } from '../lib/store'
import { FX_LABEL, type FxKind } from '../lib/types'

export type Page = 'home' | 'buy' | 'movs' | 'usd' | 'ops' | 'reserves' | 'reports' | 'sync' | 'settings'

export function Home({ rates, ratesUpdated, openSheet, go }: { rates: Rates | null; ratesUpdated: string | null; openSheet: (i: SheetInit) => void; go: (p: Page) => void }) {
  const { data, actions } = useData()
  const d = useDerived(data, rates)
  const today = todayISO()
  const month = today.slice(0, 7)
  const hist = useHistory(data.settings.valuation)

  const series = useMemo(() => netWorthSeries(data, rateAtFactory(hist, d.rate), 12, today), [data, hist, d.rate, today])
  const prev = series[series.length - 2]
  const change = prev ? d.netWorthArs - prev.ars : 0
  const changePct = prev && prev.ars ? (change / Math.abs(prev.ars)) * 100 : 0
  const mt = monthTotals(data, month, d.rate)
  const monthNet = mt.income - mt.expense
  const hasData = data.txs.length > 0

  const mood: 'up' | 'down' | 'flat' = !hasData ? 'flat' : change > 0 && monthNet >= 0 ? 'up' : change < 0 || monthNet < 0 ? 'down' : 'flat'
  const lvl = levelFor(d.netWorthUsd)
  const due = dueRecurring(data, today)
  const budgets = budgetStatus(data, month, d.rate).filter((b) => b.pct >= 80)
  const catName = (id: string) => data.categories.find((c) => c.id === id)?.name ?? '?'
  const thinkNow = Date.now()
  const thinking = data.thinking.filter((t) => t.status === 'waiting')
  const readyBuys = thinking.filter((t) => readyToDecide(t, thinkNow))

  const confirmRecurring = (id: string) => {
    const r = data.recurring.find((x) => x.id === id)
    if (!r) return
    actions.addTx({ date: today, type: r.type, accountId: r.accountId, amount: r.amount, categoryId: r.categoryId, note: r.note || undefined, recurringId: r.id })
    actions.markRecurringDone(r.id, month)
  }

  return (
    <div className="space-y-4 md:space-y-5">
      {/* HERO */}
      <Glow tone={mood === 'up' ? 'gold' : mood === 'down' ? 'red' : 'none'} className="anim-fade-up">
        <div
          className={cx(
            'relative p-4 md:p-7',
            mood === 'up' && 'bg-[radial-gradient(120%_120%_at_0%_0%,#3d2f0a_0%,#14110a_45%,#0f141b_100%)]',
            mood === 'down' && 'bg-[radial-gradient(120%_120%_at_0%_0%,#3a1212_0%,#170d10_45%,#0f141b_100%)]',
            mood === 'flat' && 'bg-[radial-gradient(120%_120%_at_0%_0%,#0f3a26_0%,#0e1a17_45%,#0f141b_100%)]',
          )}
        >
          {mood === 'up' && <FloatingCoins n={7} />}
          {mood === 'up' && <Particles kind="win" count={16} area="box" />}
          {mood === 'down' && <Particles kind="loss" count={10} area="box" />}

          <div className="relative flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
            <div className="min-w-0">
              <div className="text-sm text-mute">Tu patrimonio</div>
              <div className={cx('mt-0.5 text-[2rem] leading-tight font-extrabold tracking-tight md:text-5xl', mood === 'up' ? 'text-gold-shimmer' : mood === 'down' ? 'text-red-200' : 'text-ink')}>
                <CountUp value={d.netWorthArs} currency="ARS" decimals={false} />
              </div>
              <div className="text-base font-semibold text-usd md:text-lg">
                ≈ <CountUp value={d.netWorthUsd} currency="USD" />
              </div>
            </div>
            <div className="rounded-2xl border border-white/10 bg-black/30 px-3 py-2 backdrop-blur sm:text-right">
              <div className="hidden text-xs text-mute sm:block">Nivel</div>
              <div className="text-sm font-bold md:text-base">
                <span className="mr-1 inline-block anim-float">{lvl.emoji}</span>
                {lvl.name}
              </div>
              {lvl.next && (
                <div className="mt-1 w-full sm:w-36">
                  <Progress pct={lvl.pct} />
                  <div className="mt-0.5 text-[10px] text-mute">
                    {fmtMoney(lvl.next.min - d.netWorthUsd, 'USD', { decimals: false })} para {lvl.next.emoji} {lvl.next.name}
                  </div>
                </div>
              )}
            </div>
          </div>

          <div className="relative mt-3 flex flex-wrap items-center gap-2 text-xs md:text-sm">
            {mood === 'up' && (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-400/15 px-2.5 py-1 font-semibold text-amber-300">
                <TrendingUp size={16} /> ¡Vas para arriba! +{fmtMoney(change, 'ARS', { decimals: false })}{prev && prev.ars > 0 ? ` (${fmtNumber(changePct, 1)}%)` : ''} este mes
              </span>
            )}
            {mood === 'down' && (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-red-500/15 px-2.5 py-1 font-semibold text-red-300">
                <TrendingDown size={16} />
                {change < 0 ? `Bajaste ${fmtMoney(-change, 'ARS', { decimals: false })} este mes` : `Este mes gastaste ${fmtMoney(-monthNet, 'ARS', { decimals: false })} más de lo que entró`}
              </span>
            )}
            {mood === 'flat' && !hasData && <span className="text-mute">Cargá tu primer movimiento con el botón + 👇</span>}
            {hasData && (
              <span className="text-mute">
                Mes: <span className="text-pos">+{fmtMoney(mt.income, 'ARS', { decimals: false })}</span> / <span className="text-neg">-{fmtMoney(mt.expense, 'ARS', { decimals: false })}</span>
              </span>
            )}
          </div>
        </div>
      </Glow>

      {/* COTIZACIONES */}
      <div className="scroll-thin -mx-1 flex gap-2 overflow-x-auto px-1 pb-1">
        {(['blue', 'mep', 'oficial', 'ccl', 'tarjeta'] as FxKind[]).map((k) => {
          const q = rates?.[k]
          return (
            <div key={k} className={cx('min-w-[104px] shrink-0 rounded-xl border bg-panel px-2.5 py-1.5', k === data.settings.valuation ? 'border-accent/60' : 'border-line')}>
              <div className="text-[11px] font-semibold text-mute">{FX_LABEL[k]}</div>
              {q ? (
                <div className="text-xs md:text-sm">
                  <span className="text-mute">C</span> <span className="font-semibold">{fmtNumber(q.compra, 0)}</span> <span className="text-mute">V</span>{' '}
                  <span className="font-semibold">{fmtNumber(q.venta, 0)}</span>
                </div>
              ) : (
                <div className="text-sm text-mute">—</div>
              )}
            </div>
          )
        })}
        <div className="flex shrink-0 items-center px-2 text-[11px] text-mute">
          <RefreshCw size={12} className="mr-1" />
          {ratesUpdated ? new Date(ratesUpdated).toLocaleString('es-AR', { hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit' }) : 'sin datos'}
        </div>
      </div>

      {/* TARJETAS */}
      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 md:gap-3">
        <Card onClick={() => go('movs')} className="anim-fade-up">
          <div className="flex items-center gap-2 text-sm text-mute">
            <Wallet size={16} /> Disponible
          </div>
          <div className="mt-0.5 text-lg font-bold md:text-2xl">
            <CountUp value={d.availableArs} currency="ARS" decimals={false} />
          </div>
          {d.availableUsd !== 0 && <div className="text-sm text-usd">+ {fmtMoney(d.availableUsd, 'USD')}</div>}
        </Card>
        <Card onClick={() => go('reserves')} className="anim-fade-up">
          <div className="flex items-center gap-2 text-sm text-mute">
            <PiggyBank size={16} /> Reservas
          </div>
          <div className="mt-0.5 text-lg font-bold md:text-2xl">
            <CountUp value={d.reservesArs} currency="ARS" decimals={false} />
          </div>
          {d.reservesUsd !== 0 && <div className="text-sm text-usd">+ {fmtMoney(d.reservesUsd, 'USD')}</div>}
        </Card>
        <Card onClick={() => go('usd')} className={cx('anim-fade-up col-span-2 sm:col-span-1', d.unrealized > 0 && 'border-emerald-500/40', d.unrealized < 0 && 'border-red-500/40')}>
          <div className="flex items-center gap-2 text-sm text-mute">
            <DollarSign size={16} /> Tus dólares
          </div>
          <div className="mt-0.5 text-lg font-bold text-usd md:text-2xl">
            <CountUp value={d.pos.holding} currency="USD" />
          </div>
          {d.pos.holding > 0 && d.rate > 0 && (
            <div className={cx('text-sm font-semibold', d.unrealized >= 0 ? 'text-pos' : 'text-neg')}>
              {d.unrealized >= 0 ? '▲ Ganando ' : '▼ Perdiendo '}
              {fmtMoney(Math.abs(d.unrealized), 'ARS', { decimals: false })}
            </div>
          )}
        </Card>
      </div>

      {/* CUENTAS */}
      {hasData && <AccountsPanel bal={d.bal} month={month} onEdit={(t) => openSheet({ tx: t })} sales={d.pos.sales} />}

      {/* ¿LO COMPRO? */}
      <Card onClick={() => go('buy')} className={cx('flex items-center gap-3', readyBuys.length > 0 && 'border-amber-400/60')}>
        {readyBuys.length > 0 ? <Hourglass className="shrink-0 text-amber-300" size={22} /> : <HandCoins className="shrink-0 text-accent" size={22} />}
        <div className="min-w-0 flex-1">
          <div className="truncate font-semibold">
            {readyBuys.length === 0
              ? '¿Tenés ganas de comprar algo?'
              : readyBuys.length === 1
                ? `${readyBuys[0].note || 'Una compra'} ya cumplió las 24 h`
                : `${readyBuys.length} compras ya cumplieron las 24 h`}
          </div>
          <div className="text-xs text-mute">
            {readyBuys.length > 0 ? 'Entrá y decidí con la cabeza fría' : thinking.length > 0 ? `${thinking.length} en Pensándolo · fijate antes si te da` : 'Fijate antes si te da'}
          </div>
        </div>
        <Button size="sm" variant={readyBuys.length > 0 ? 'primary' : 'soft'}>
          {readyBuys.length > 0 ? 'Decidir' : '¿Lo compro?'}
        </Button>
      </Card>

      {/* PENDIENTES */}
      {due.length > 0 && (
        <Card className="border-amber-500/40">
          <SectionTitle>Gastos/ingresos fijos para confirmar</SectionTitle>
          <div className="space-y-2">
            {due.map((r) => {
              const a = data.accounts.find((x) => x.id === r.accountId)
              return (
                <div key={r.id} className="flex items-center gap-3 rounded-xl bg-bg p-3">
                  {r.type === 'income' ? <ArrowDownLeft className="text-pos" size={18} /> : <ArrowUpRight className="text-neg" size={18} />}
                  <div className="min-w-0 flex-1">
                    <div className="truncate font-medium">{r.note || catName(r.categoryId)}</div>
                    <div className="text-xs text-mute">
                      Día {r.dayOfMonth} · {a?.name} · {fmtMoney(r.amount, a?.currency ?? 'ARS')}
                    </div>
                  </div>
                  <Button size="sm" variant="soft" onClick={() => openSheet({ type: r.type, preset: { type: r.type, accountId: r.accountId, categoryId: r.categoryId, amount: r.amount, note: r.note, recurringId: r.id }, onSaved: () => actions.markRecurringDone(r.id, month) })}>
                    Editar
                  </Button>
                  <Button size="sm" onClick={() => confirmRecurring(r.id)}>
                    <Check size={16} />
                  </Button>
                </div>
              )
            })}
          </div>
        </Card>
      )}

      {/* PRESUPUESTO */}
      {budgets.length > 0 && (
        <Card className="border-red-500/30">
          <SectionTitle>
            <span className="flex items-center gap-1.5">
              <AlertTriangle size={14} className="text-amber-400" /> Presupuesto del mes
            </span>
          </SectionTitle>
          <div className="space-y-3">
            {budgets.map((b) => (
              <div key={b.categoryId}>
                <div className="mb-1 flex justify-between text-sm">
                  <span>{catName(b.categoryId)}</span>
                  <span className={b.pct >= 100 ? 'font-semibold text-neg' : 'text-amber-300'}>
                    {fmtMoney(b.spent, 'ARS', { decimals: false })} / {fmtMoney(b.budget, 'ARS', { decimals: false })} ({fmtNumber(b.pct, 0)}%)
                  </span>
                </div>
                <Progress pct={b.pct} tone={b.pct >= 100 ? 'neg' : 'warn'} />
              </div>
            ))}
          </div>
        </Card>
      )}

      {/* EVOLUCIÓN */}
      {hasData && (
        <Card>
          <SectionTitle right={<span className="text-xs text-mute">valuado a dólar {FX_LABEL[data.settings.valuation]}</span>}>Cómo viene tu patrimonio</SectionTitle>
          <TrendChart data={series.map((s) => ({ label: fmtMonth(s.month), value: s.ars }))} currency="ARS" />
        </Card>
      )}

      {/* ÚLTIMOS */}
      <Card>
        <SectionTitle
          right={
            hasData && (
              <button className="text-xs text-accent" onClick={() => go('movs')}>
                Ver todos
              </button>
            )
          }
        >
          Últimos movimientos
        </SectionTitle>
        {hasData ? (
          <TxList txs={[...data.txs].sort((a, b) => (a.date === b.date ? b.createdAt - a.createdAt : a.date < b.date ? 1 : -1)).slice(0, 8)} onEdit={(t) => openSheet({ tx: t })} sales={d.pos.sales} />
        ) : (
          <Empty>
            Todavía no cargaste nada. Tocá <b>+</b> para anotar tu primer ingreso, gasto o compra de dólares.
          </Empty>
        )}
      </Card>
    </div>
  )
}
