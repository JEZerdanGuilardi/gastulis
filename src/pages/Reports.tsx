import { useMemo, useState } from 'react'
import { CategoryBars, IncomeExpenseChart, TrendChart } from '../components/charts'
import { Card, Empty, Input, PageHeader, Progress, SectionTitle, Segmented, Stat } from '../components/ui'
import { addMonths, budgetStatus, byCategory, monthTotals, netWorthSeries } from '../lib/calc'
import { useDerived } from '../lib/derive'
import { fmtMoney, fmtMonth, fmtNumber, todayISO } from '../lib/format'
import { rateAtFactory, useHistory, type Rates } from '../lib/rates'
import { useData } from '../lib/store'

type Range = 'mes' | 'mes-ant' | '3m' | 'año' | 'custom'

function lastDay(ym: string) {
  const [y, m] = ym.split('-').map(Number)
  return `${ym}-${String(new Date(y, m, 0).getDate()).padStart(2, '0')}`
}

export function Reports({ rates }: { rates: Rates | null }) {
  const { data } = useData()
  const d = useDerived(data, rates)
  const today = todayISO()
  const month = today.slice(0, 7)
  const [range, setRange] = useState<Range>('mes')
  const [cFrom, setCFrom] = useState(`${month}-01`)
  const [cTo, setCTo] = useState(today)
  const [catType, setCatType] = useState<'expense' | 'income'>('expense')
  const hist = useHistory(data.settings.valuation)

  const [from, to] = (() => {
    switch (range) {
      case 'mes':
        return [`${month}-01`, lastDay(month)]
      case 'mes-ant': {
        const m = addMonths(month, -1)
        return [`${m}-01`, lastDay(m)]
      }
      case '3m':
        return [`${addMonths(month, -2)}-01`, lastDay(month)]
      case 'año':
        return [`${month.slice(0, 4)}-01-01`, `${month.slice(0, 4)}-12-31`]
      default:
        return [cFrom, cTo]
    }
  })()

  const cats = byCategory(data, from, to, catType, d.rate)
  const catTotal = cats.reduce((s, c) => s + c.total, 0)
  const catItems = cats.map((c) => {
    const cat = data.categories.find((x) => x.id === c.categoryId)
    return { name: cat?.name ?? 'Sin categoría', color: cat?.color ?? '#64748b', value: c.total }
  })

  const monthly = useMemo(
    () =>
      Array.from({ length: 12 }, (_, i) => {
        const m = addMonths(month, i - 11)
        const t = monthTotals(data, m, d.rate)
        return { label: fmtMonth(m), month: m, income: t.income, expense: t.expense }
      }),
    [data, month, d.rate],
  )
  const withData = monthly.filter((m) => m.income || m.expense)
  const avgExp = withData.length ? withData.reduce((s, m) => s + m.expense, 0) / withData.length : 0
  const avgInc = withData.length ? withData.reduce((s, m) => s + m.income, 0) / withData.length : 0
  const savingRate = avgInc ? ((avgInc - avgExp) / avgInc) * 100 : 0

  const nw = useMemo(() => netWorthSeries(data, rateAtFactory(hist, d.rate), 12, today), [data, hist, d.rate, today])
  const budgets = budgetStatus(data, month, d.rate)

  return (
    <div className="space-y-5">
      <PageHeader title="Informes" />

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Card>
          <Stat label="Ingreso promedio/mes" value={fmtMoney(avgInc, 'ARS', { decimals: false })} tone="pos" />
        </Card>
        <Card>
          <Stat label="Gasto promedio/mes" value={fmtMoney(avgExp, 'ARS', { decimals: false })} tone="neg" />
        </Card>
        <Card>
          <Stat label="Ahorrás" value={`${fmtNumber(savingRate, 0)}%`} sub="de lo que entra" tone={savingRate >= 0 ? 'pos' : 'neg'} />
        </Card>
        <Card>
          <Stat label="Patrimonio hoy" value={fmtMoney(d.netWorthUsd, 'USD', { decimals: false })} tone="usd" />
        </Card>
      </div>

      <Card>
        <SectionTitle>En qué se va (y de dónde viene) la plata</SectionTitle>
        <div className="mb-3 flex flex-wrap gap-2">
          <Segmented
            value={catType}
            onChange={setCatType}
            options={[
              { value: 'expense', label: 'Gastos' },
              { value: 'income', label: 'Ingresos' },
            ]}
          />
          <Segmented
            value={range}
            onChange={setRange}
            options={[
              { value: 'mes', label: 'Este mes' },
              { value: 'mes-ant', label: 'Mes pasado' },
              { value: '3m', label: '3 meses' },
              { value: 'año', label: 'Año' },
              { value: 'custom', label: 'Elegir' },
            ]}
          />
        </div>
        {range === 'custom' && (
          <div className="mb-3 grid grid-cols-2 gap-2">
            <Input type="date" value={cFrom} onChange={(e) => setCFrom(e.target.value)} />
            <Input type="date" value={cTo} onChange={(e) => setCTo(e.target.value)} />
          </div>
        )}
        {catItems.length ? (
          <>
            <div className="mb-3 text-sm text-mute">
              Total: <span className="font-semibold text-ink">{fmtMoney(catTotal, 'ARS')}</span>
            </div>
            <CategoryBars items={catItems} total={catTotal} />
          </>
        ) : (
          <Empty>No hay {catType === 'expense' ? 'gastos' : 'ingresos'} en este período.</Empty>
        )}
      </Card>

      <Card>
        <SectionTitle>Ingresos vs egresos (12 meses)</SectionTitle>
        {withData.length ? <IncomeExpenseChart data={monthly} /> : <Empty>Sin datos todavía.</Empty>}
      </Card>

      <Card>
        <SectionTitle>Evolución del patrimonio (en US$)</SectionTitle>
        <TrendChart data={nw.map((s) => ({ label: fmtMonth(s.month), value: s.usd }))} currency="USD" />
      </Card>

      <Card>
        <SectionTitle>Presupuesto vs real (este mes)</SectionTitle>
        {budgets.length ? (
          <div className="space-y-3">
            {budgets.map((b) => (
              <div key={b.categoryId}>
                <div className="mb-1 flex justify-between text-sm">
                  <span>{data.categories.find((c) => c.id === b.categoryId)?.name}</span>
                  <span className={b.pct >= 100 ? 'text-neg' : b.pct >= 80 ? 'text-amber-300' : 'text-mute'}>
                    {fmtMoney(b.spent, 'ARS', { decimals: false })} / {fmtMoney(b.budget, 'ARS', { decimals: false })}
                  </span>
                </div>
                <Progress pct={b.pct} tone={b.pct >= 100 ? 'neg' : b.pct >= 80 ? 'warn' : 'pos'} />
              </div>
            ))}
          </div>
        ) : (
          <Empty>Configurá presupuestos por categoría en Ajustes.</Empty>
        )}
      </Card>
    </div>
  )
}
