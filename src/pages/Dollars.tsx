import { ArrowDownCircle, ArrowUpCircle, MapPin } from 'lucide-react'
import { useMemo, useState } from 'react'
import type { SheetInit } from '../components/AddSheet'
import { C_BUY, C_SELL, DollarHistoryChart } from '../components/charts'
import { CountUp, Glow, Particles } from '../components/fx'
import { TxList } from '../components/TxList'
import { Button, Card, Empty, PageHeader, SectionTitle, Segmented, Stat, cx } from '../components/ui'
import { useDerived } from '../lib/derive'
import { fmtMoney, fmtNumber, fmtPct } from '../lib/format'
import { useHistory, type Rates } from '../lib/rates'
import { useData } from '../lib/store'
import { FX_LABEL, type FxKind } from '../lib/types'

const RANGES = { '3m': 92, '6m': 183, '1a': 365, '2a': 730 } as const

export function Dollars({ rates, openSheet }: { rates: Rates | null; openSheet: (i: SheetInit) => void }) {
  const { data } = useData()
  const d = useDerived(data, rates)
  const [kind, setKind] = useState<FxKind>(data.settings.valuation)
  const [range, setRange] = useState<keyof typeof RANGES>('6m')
  const hist = useHistory(kind)

  const fxTxs = useMemo(() => data.txs.filter((t) => t.type === 'fx_buy' || t.type === 'fx_sell'), [data.txs])
  const buys = fxTxs.filter((t) => t.type === 'fx_buy')
  const sells = fxTxs.filter((t) => t.type === 'fx_sell')
  const boughtUsd = buys.reduce((s, t) => s + (t.toAmount ?? 0), 0)
  const soldUsd = sells.reduce((s, t) => s + t.amount, 0)
  const totalGain = d.pos.realized + d.unrealized
  const pctUnreal = d.pos.invested > 0 ? (d.unrealized / d.pos.invested) * 100 : 0

  const byPlace = useMemo(() => {
    const m = new Map<string, { buyUsd: number; buyArs: number; sellUsd: number; sellArs: number; profit: number }>()
    for (const t of fxTxs) {
      const k = t.place?.trim() || 'Sin lugar'
      const r = m.get(k) ?? { buyUsd: 0, buyArs: 0, sellUsd: 0, sellArs: 0, profit: 0 }
      if (t.type === 'fx_buy') {
        r.buyUsd += t.toAmount ?? 0
        r.buyArs += t.amount + (t.fee ?? 0)
      } else {
        r.sellUsd += t.amount
        r.sellArs += t.toAmount ?? 0
        r.profit += d.pos.sales[t.id]?.profit ?? 0
      }
      m.set(k, r)
    }
    return [...m.entries()].sort((a, b) => b[1].buyUsd + b[1].sellUsd - (a[1].buyUsd + a[1].sellUsd))
  }, [fxTxs, d.pos.sales])

  const cutoff = new Date(Date.now() - RANGES[range] * 864e5).toISOString().slice(0, 10)
  const series = hist.filter((p) => p.fecha >= cutoff)
  const chartBuys = buys.filter((t) => t.date >= cutoff).map((t) => ({ fecha: t.date, precio: t.rate ?? 0 }))
  const chartSells = sells.filter((t) => t.date >= cutoff).map((t) => ({ fecha: t.date, precio: t.rate ?? 0 }))

  const tone = totalGain > 0 ? 'gold' : totalGain < 0 ? 'red' : 'none'

  return (
    <div className="space-y-5">
      <PageHeader
        title="Dólares"
        right={
          <div className="flex gap-2">
            <Button size="sm" onClick={() => openSheet({ type: 'fx_buy' })}>
              <ArrowDownCircle size={16} /> Comprar
            </Button>
            <Button size="sm" variant="soft" onClick={() => openSheet({ type: 'fx_sell' })}>
              <ArrowUpCircle size={16} /> Vender
            </Button>
          </div>
        }
      />

      <Glow tone={tone} className="anim-fade-up">
        <div
          className={cx(
            'relative p-5 md:p-6',
            tone === 'gold' ? 'bg-[radial-gradient(120%_120%_at_100%_0%,#0d3b26_0%,#0f1a15_50%,#0f141b_100%)]' : tone === 'red' ? 'bg-[radial-gradient(120%_120%_at_100%_0%,#3a1212_0%,#170d10_50%,#0f141b_100%)]' : 'bg-panel',
          )}
        >
          {totalGain > 0 && <Particles kind="win" count={12} area="box" />}
          {totalGain < 0 && <Particles kind="loss" count={8} area="box" />}
          <div className="relative grid grid-cols-2 gap-4 md:grid-cols-4">
            <div className="col-span-2">
              <div className="text-sm text-mute">Tenés</div>
              <div className="text-4xl font-extrabold text-usd">
                <CountUp value={d.pos.holding} currency="USD" />
              </div>
              <div className="text-sm text-mute">
                Valen hoy {d.rate ? fmtMoney(d.usdValueNow, 'ARS', { decimals: false }) : '—'} · te costaron {fmtMoney(d.pos.invested, 'ARS', { decimals: false })}
              </div>
            </div>
            <div className="col-span-2 rounded-2xl bg-black/25 p-3">
              <div className="text-sm text-mute">Ganancia total (vendida + sin vender)</div>
              <div className={cx('text-3xl font-extrabold', totalGain > 0 ? 'text-green-shimmer' : totalGain < 0 ? 'text-neg' : '')}>
                {totalGain >= 0 ? '+' : '-'}
                <CountUp value={Math.abs(totalGain)} currency="ARS" decimals={false} />
              </div>
            </div>
          </div>
          <div className="relative mt-4 grid grid-cols-2 gap-4 border-t border-white/10 pt-4 md:grid-cols-4">
            <Stat label="Tu precio promedio" value={d.pos.avgCost ? fmtNumber(d.pos.avgCost) : '—'} sub={d.rate ? `Hoy ${FX_LABEL[data.settings.valuation]}: ${fmtNumber(d.rate)}` : undefined} />
            <Stat
              label="Sin vender (si vendés hoy)"
              value={`${d.unrealized >= 0 ? '+' : ''}${fmtMoney(d.unrealized, 'ARS', { decimals: false })}`}
              sub={d.pos.invested ? fmtPct(pctUnreal) : undefined}
              tone={d.unrealized > 0 ? 'pos' : d.unrealized < 0 ? 'neg' : undefined}
            />
            <Stat label="Ya ganado en ventas" value={`${d.pos.realized >= 0 ? '+' : ''}${fmtMoney(d.pos.realized, 'ARS', { decimals: false })}`} tone={d.pos.realized > 0 ? 'pos' : d.pos.realized < 0 ? 'neg' : undefined} />
            <Stat label="Compraste / vendiste" value={`${fmtNumber(boughtUsd, 0)} / ${fmtNumber(soldUsd, 0)}`} sub="US$ en total" />
          </div>
        </div>
      </Glow>

      <Card>
        <SectionTitle>Cómo se mueve el dólar</SectionTitle>
        <div className="mb-3 flex flex-wrap gap-2">
          <Segmented value={kind} onChange={setKind} options={(['blue', 'mep', 'oficial', 'ccl'] as FxKind[]).map((k) => ({ value: k, label: FX_LABEL[k] }))} />
          <Segmented value={range} onChange={setRange} options={(Object.keys(RANGES) as (keyof typeof RANGES)[]).map((k) => ({ value: k, label: k }))} />
        </div>
        {series.length ? (
          <DollarHistoryChart series={series} buys={chartBuys} sells={chartSells} avg={d.pos.avgCost} />
        ) : (
          <Empty>Cargando histórico… (necesita internet)</Empty>
        )}
        <div className="mt-2 flex flex-wrap gap-3 text-xs text-mute">
          <span className="flex items-center gap-1">
            <span className="h-2.5 w-2.5 rounded-full" style={{ background: C_BUY }} /> tus compras
          </span>
          <span className="flex items-center gap-1">
            <span className="h-2.5 w-2.5 rotate-45" style={{ background: C_SELL }} /> tus ventas
          </span>
          <span>– – tu promedio</span>
        </div>
      </Card>

      <div className="grid gap-5 lg:grid-cols-2">
        <Card>
          <SectionTitle>Dónde compraste y vendiste</SectionTitle>
          {byPlace.length ? (
            <div className="space-y-2">
              {byPlace.map(([place, r]) => (
                <div key={place} className="rounded-xl bg-bg p-3">
                  <div className="flex items-center justify-between">
                    <span className="flex items-center gap-1.5 font-medium">
                      <MapPin size={14} className="text-mute" /> {place}
                    </span>
                    {r.sellUsd > 0 && <span className={cx('text-sm font-semibold', r.profit >= 0 ? 'text-pos' : 'text-neg')}>{fmtMoney(r.profit, 'ARS', { decimals: false })}</span>}
                  </div>
                  <div className="mt-1 grid grid-cols-2 gap-2 text-xs text-mute">
                    <span>{r.buyUsd > 0 ? `Compraste ${fmtMoney(r.buyUsd, 'USD', { decimals: false })} a ${fmtNumber(r.buyArs / r.buyUsd)} prom.` : '—'}</span>
                    <span>{r.sellUsd > 0 ? `Vendiste ${fmtMoney(r.sellUsd, 'USD', { decimals: false })} a ${fmtNumber(r.sellArs / r.sellUsd)} prom.` : '—'}</span>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <Empty>Cuando compres o vendas, acá vas a ver en qué lugar te conviene más.</Empty>
          )}
        </Card>
        <Card>
          <SectionTitle>Historial de compras y ventas</SectionTitle>
          {fxTxs.length ? <TxList txs={fxTxs} onEdit={(t) => openSheet({ tx: t })} sales={d.pos.sales} /> : <Empty>Todavía no anotaste compras de dólares.</Empty>}
        </Card>
      </div>
    </div>
  )
}
