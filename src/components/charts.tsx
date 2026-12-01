import { Area, AreaChart, Bar, BarChart, CartesianGrid, ComposedChart, Legend, Line, ResponsiveContainer, Scatter, Tooltip, XAxis, YAxis } from 'recharts'
import { fmtMoney, fmtNumber } from '../lib/format'
import type { Currency } from '../lib/types'

// Colores validados para fondo oscuro (CVD-safe)
export const C_INCOME = '#3987e5'
export const C_EXPENSE = '#d95926'
export const C_LINE = '#3987e5'
export const C_BUY = '#199e70'
export const C_SELL = '#c98500'

const axis = { stroke: '#8a99ad', fontSize: 11, tickLine: false, axisLine: false }
const grid = <CartesianGrid stroke="#233041" strokeDasharray="0" vertical={false} />

function short(n: number) {
  const a = Math.abs(n)
  if (a >= 1e9) return `${fmtNumber(n / 1e9, 1)}B`
  if (a >= 1e6) return `${fmtNumber(n / 1e6, 1)}M`
  if (a >= 1e3) return `${fmtNumber(n / 1e3, 0)}k`
  return fmtNumber(n, 0)
}

const tipStyle = {
  contentStyle: { background: '#18202b', border: '1px solid #233041', borderRadius: 12, color: '#e8eef6', fontSize: 12 },
  labelStyle: { color: '#8a99ad', marginBottom: 4 },
  itemStyle: { color: '#e8eef6', padding: 0 },
  cursor: { stroke: '#8a99ad', strokeWidth: 1, fill: '#ffffff0a' },
}

export function TrendChart({ data, currency, height = 180 }: { data: { label: string; value: number }[]; currency: Currency; height?: number }) {
  return (
    <ResponsiveContainer width="100%" height={height}>
      <AreaChart data={data} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
        <defs>
          <linearGradient id="gTrend" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={C_LINE} stopOpacity={0.35} />
            <stop offset="100%" stopColor={C_LINE} stopOpacity={0} />
          </linearGradient>
        </defs>
        {grid}
        <XAxis dataKey="label" {...axis} />
        <YAxis {...axis} width={48} tickFormatter={short} />
        <Tooltip {...tipStyle} formatter={(v) => [fmtMoney(Number(v), currency), 'Patrimonio']} />
        <Area type="monotone" dataKey="value" stroke={C_LINE} strokeWidth={2} fill="url(#gTrend)" activeDot={{ r: 5, stroke: '#121821', strokeWidth: 2 }} />
      </AreaChart>
    </ResponsiveContainer>
  )
}

export function IncomeExpenseChart({ data, height = 220 }: { data: { label: string; income: number; expense: number }[]; height?: number }) {
  return (
    <ResponsiveContainer width="100%" height={height}>
      <BarChart data={data} margin={{ top: 8, right: 8, left: 0, bottom: 0 }} barGap={2}>
        {grid}
        <XAxis dataKey="label" {...axis} />
        <YAxis {...axis} width={48} tickFormatter={short} />
        <Tooltip {...tipStyle} formatter={(v, n) => [fmtMoney(Number(v), 'ARS'), n === 'income' ? 'Ingresos' : 'Egresos']} />
        <Legend formatter={(v) => <span style={{ color: '#8a99ad', fontSize: 12 }}>{v === 'income' ? 'Ingresos' : 'Egresos'}</span>} iconType="circle" iconSize={8} />
        <Bar dataKey="income" fill={C_INCOME} radius={[4, 4, 0, 0]} maxBarSize={22} />
        <Bar dataKey="expense" fill={C_EXPENSE} radius={[4, 4, 0, 0]} maxBarSize={22} />
      </BarChart>
    </ResponsiveContainer>
  )
}

/** Barras horizontales en HTML: nombre + monto siempre visibles, el color solo acompaña. */
export function CategoryBars({ items, total }: { items: { name: string; color: string; value: number }[]; total: number }) {
  const max = Math.max(...items.map((i) => i.value), 1)
  return (
    <div className="space-y-2.5">
      {items.map((i) => (
        <div key={i.name} title={`${i.name}: ${fmtMoney(i.value, 'ARS')}`}>
          <div className="mb-1 flex justify-between text-sm">
            <span className="flex items-center gap-2">
              <span className="h-2.5 w-2.5 rounded-full" style={{ background: i.color }} />
              {i.name}
            </span>
            <span className="text-mute">
              <span className="font-medium text-ink">{fmtMoney(i.value, 'ARS', { decimals: false })}</span> · {total ? fmtNumber((i.value / total) * 100, 0) : 0}%
            </span>
          </div>
          <div className="h-2 overflow-hidden rounded-full bg-bg">
            <div className="h-full rounded-full" style={{ width: `${(i.value / max) * 100}%`, background: i.color }} />
          </div>
        </div>
      ))}
    </div>
  )
}

export function DollarHistoryChart({
  series,
  buys,
  sells,
  avg,
  height = 240,
}: {
  series: { fecha: string; venta: number }[]
  buys: { fecha: string; precio: number }[]
  sells: { fecha: string; precio: number }[]
  avg: number
  height?: number
}) {
  const map = new Map<string, { fecha: string; venta?: number; compra_tuya?: number; venta_tuya?: number; ppp?: number }>()
  for (const p of series) map.set(p.fecha, { fecha: p.fecha, venta: p.venta })
  for (const b of buys) map.set(b.fecha, { ...(map.get(b.fecha) ?? { fecha: b.fecha }), compra_tuya: b.precio })
  for (const s of sells) map.set(s.fecha, { ...(map.get(s.fecha) ?? { fecha: s.fecha }), venta_tuya: s.precio })
  const rows = [...map.values()].sort((a, b) => (a.fecha < b.fecha ? -1 : 1)).map((r) => ({ ...r, ppp: avg || undefined }))
  const names: Record<string, string> = { venta: 'Cotización', compra_tuya: 'Tus compras', venta_tuya: 'Tus ventas', ppp: 'Tu promedio' }
  return (
    <ResponsiveContainer width="100%" height={height}>
      <ComposedChart data={rows} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
        {grid}
        <XAxis dataKey="fecha" {...axis} tickFormatter={(f: string) => `${f.slice(8, 10)}/${f.slice(5, 7)}/${f.slice(2, 4)}`} minTickGap={40} />
        <YAxis {...axis} width={48} domain={['auto', 'auto']} tickFormatter={short} />
        <Tooltip
          {...tipStyle}
          labelFormatter={(f) => String(f).split('-').reverse().join('/')}
          formatter={(v, n) => [fmtNumber(Number(v)), names[String(n)] ?? String(n)]}
        />
        <Legend formatter={(v) => <span style={{ color: '#8a99ad', fontSize: 12 }}>{names[v] ?? v}</span>} iconType="circle" iconSize={8} />
        <Line type="monotone" dataKey="venta" stroke={C_LINE} strokeWidth={2} dot={false} connectNulls />
        {avg > 0 && <Line dataKey="ppp" stroke="#8a99ad" strokeDasharray="5 4" strokeWidth={1.5} dot={false} />}
        <Scatter dataKey="compra_tuya" fill={C_BUY} stroke="#121821" strokeWidth={2} shape="circle" />
        <Scatter dataKey="venta_tuya" fill={C_SELL} stroke="#121821" strokeWidth={2} shape="diamond" />
      </ComposedChart>
    </ResponsiveContainer>
  )
}
