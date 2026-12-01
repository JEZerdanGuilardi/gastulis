import { ChevronDown, Lock, LockOpen, Minus, Pencil, Plus, Trash2, Trophy } from 'lucide-react'
import { useMemo, useState } from 'react'
import type { SheetInit } from '../components/AddSheet'
import { CountUp, Glow, Particles, celebrate } from '../components/fx'
import { TxList } from '../components/TxList'
import { Button, Card, Empty, Field, Input, Modal, PageHeader, SectionTitle, cx } from '../components/ui'
import { operationStats, type OperationStats } from '../lib/calc'
import { fmtDate, fmtMoney, fmtNumber, todayISO } from '../lib/format'
import { useData } from '../lib/store'
import type { Operation } from '../lib/types'

function OpEditor({ op, onClose }: { op: Partial<Operation> | null; onClose: () => void }) {
  const { actions } = useData()
  const [name, setName] = useState('')
  const [note, setNote] = useState('')
  const [key, setKey] = useState<unknown>(null)
  if (op !== key) {
    setKey(op)
    setName(op?.name ?? `Rulito ${fmtDate(todayISO()).slice(0, 5)}`)
    setNote(op?.note ?? '')
  }
  const save = () => {
    if (!name.trim()) return
    actions.upsertOperation({ id: op?.id, createdAt: op?.createdAt, closed: op?.closed ?? false, closedAt: op?.closedAt, name: name.trim(), note: note.trim() || undefined })
    onClose()
  }
  return (
    <Modal open={!!op} onClose={onClose} title={op?.id ? 'Editar operación' : 'Nueva operación'}>
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault()
          save()
        }}
      >
        <Field label="Nombre">
          <Input autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder="Ej: Rulito diciembre" />
        </Field>
        <Field label="Nota (opcional)">
          <Input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Ej: compro en la cueva, vendo MEP" />
        </Field>
        <Button type="submit" className="w-full">
          Guardar
        </Button>
      </form>
    </Modal>
  )
}

function Metric({ label, value, sub, className }: { label: string; value: string; sub?: string; className?: string }) {
  return (
    <div className="rounded-xl bg-bg/70 p-2.5">
      <div className="text-[11px] text-mute">{label}</div>
      <div className={cx('text-sm font-semibold', className)}>{value}</div>
      {sub && <div className="text-[11px] text-mute">{sub}</div>}
    </div>
  )
}

function OpCard({ op, st, openSheet, onEdit }: { op: Operation; st: OperationStats; openSheet: (i: SheetInit) => void; onEdit: () => void }) {
  const { data, actions } = useData()
  const [open, setOpen] = useState(!op.closed)
  const txs = data.txs.filter((t) => t.operationId === op.id)
  const win = st.profit > 0
  const lose = st.profit < 0

  const close = () => {
    if (st.openUsd > 0 && !confirm(`Te quedan ${fmtMoney(st.openUsd, 'USD')} sin vender en esta operación. ¿Cerrarla igual?`)) return
    actions.upsertOperation({ ...op, closed: true, closedAt: todayISO() })
    if (win) celebrate({ kind: 'win', title: `¡${op.name} cerrada con +${fmtMoney(st.profit, 'ARS', { decimals: false })}!`, subtitle: `${fmtNumber(st.profitPct, 1)}% de ganancia` })
    else if (lose) celebrate({ kind: 'loss', title: `${op.name} cerrada en pérdida`, subtitle: fmtMoney(st.profit, 'ARS', { decimals: false }) })
    else celebrate({ kind: 'neutral', title: `${op.name} cerrada` })
  }
  const remove = () => {
    if (!txs.length) return actions.deleteOperation(op.id, false)
    const all = confirm(`¿Borrar "${op.name}" Y sus ${txs.length} compras/ventas?\n\nAceptar = borrar todo · Cancelar = elegir otra opción`)
    if (all) return actions.deleteOperation(op.id, true)
    if (confirm('¿Borrar solo la operación y dejar las compras/ventas como movimientos sueltos?')) actions.deleteOperation(op.id, false)
  }

  const usdAcc = data.accounts.find((a) => a.currency === 'USD' && !a.archived)

  return (
    <Glow tone={win && op.closed ? 'gold' : lose && op.closed ? 'red' : 'none'} className="anim-fade-up">
      <div className={cx('relative rounded-3xl border bg-panel p-4', win ? 'border-emerald-500/40' : lose ? 'border-red-500/40' : 'border-line')}>
        <div className="flex items-start justify-between gap-2">
          <button className="min-w-0 flex-1 text-left" onClick={() => setOpen(!open)}>
            <div className="flex items-center gap-1.5 font-semibold">
              {op.closed ? <Lock size={14} className="text-mute" /> : <LockOpen size={14} className="text-accent" />}
              <span className="truncate">{op.name}</span>
              <ChevronDown size={16} className={cx('shrink-0 text-mute transition', open && 'rotate-180')} />
            </div>
            <div className="text-xs text-mute">
              {st.firstDate ? `${fmtDate(st.firstDate)}${st.lastDate && st.lastDate !== st.firstDate ? ` → ${fmtDate(st.lastDate)}` : ''}` : 'Sin movimientos'}
              {op.note ? ` · ${op.note}` : ''}
            </div>
          </button>
          <div className="text-right">
            <div className={cx('text-xl font-extrabold', win ? 'text-pos' : lose ? 'text-neg' : 'text-mute')}>
              {st.profit > 0 ? '+' : ''}
              {fmtMoney(st.profit, 'ARS', { decimals: false })}
            </div>
            {st.sellUsd > 0 && <div className={cx('text-xs', win ? 'text-pos' : lose ? 'text-neg' : 'text-mute')}>{fmtNumber(st.profitPct, 1)}%</div>}
          </div>
        </div>

        {open && (
          <div className="mt-3 space-y-3">
            <div className="grid grid-cols-2 gap-2">
              <Metric label="Compraste" value={fmtMoney(st.buyUsd, 'USD')} sub={st.buyUsd ? `a ${fmtNumber(st.avgBuy)} prom.` : undefined} />
              <Metric label="Vendiste" value={fmtMoney(st.sellUsd, 'USD')} sub={st.sellUsd ? `a ${fmtNumber(st.avgSell)} prom.` : undefined} />
              <Metric label="Pagaste" value={fmtMoney(st.buyArs, 'ARS', { decimals: false })} />
              <Metric label="Cobraste" value={fmtMoney(st.sellArs, 'ARS', { decimals: false })} />
            </div>
            {st.openUsd > 0 && (
              <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-2.5 text-xs text-amber-200">
                Te quedan <b>{fmtMoney(st.openUsd, 'USD')}</b> sin vender (te costaron {fmtMoney(st.openCost, 'ARS', { decimals: false })}). Para no perder, vendelos a más de{' '}
                <b>{fmtNumber(st.openCost / st.openUsd)}</b>.
              </div>
            )}
            {!op.closed && (
              <div className="grid grid-cols-3 gap-2">
                <Button size="sm" onClick={() => openSheet({ type: 'fx_buy', preset: { type: 'fx_buy', operationId: op.id } })}>
                  <Plus size={16} /> Compré
                </Button>
                <Button
                  size="sm"
                  variant="soft"
                  onClick={() => openSheet({ type: 'fx_sell', preset: { type: 'fx_sell', operationId: op.id, amount: st.openUsd > 0 ? Math.round(st.openUsd * 100) / 100 : undefined, accountId: usdAcc?.id } })}
                >
                  <Minus size={16} /> Vendí
                </Button>
                <Button size="sm" variant="soft" onClick={close} disabled={!txs.length}>
                  <Lock size={14} /> Cerrar
                </Button>
              </div>
            )}
            {txs.length > 0 && <TxList txs={txs} onEdit={(t) => openSheet({ tx: t })} grouped={false} />}
            <div className="flex justify-end gap-1">
              {op.closed && (
                <Button size="sm" variant="ghost" onClick={() => actions.upsertOperation({ ...op, closed: false, closedAt: undefined })}>
                  <LockOpen size={14} /> Reabrir
                </Button>
              )}
              <Button size="sm" variant="ghost" onClick={onEdit}>
                <Pencil size={14} /> Editar
              </Button>
              <Button size="sm" variant="ghost" onClick={remove}>
                <Trash2 size={14} /> Borrar
              </Button>
            </div>
          </div>
        )}
      </div>
    </Glow>
  )
}

export function Operations({ openSheet }: { openSheet: (i: SheetInit) => void }) {
  const { data } = useData()
  const [edit, setEdit] = useState<Partial<Operation> | null>(null)

  const rows = useMemo(
    () => [...data.operations].sort((a, b) => b.createdAt - a.createdAt).map((op) => ({ op, st: operationStats(data, op.id) })),
    [data],
  )
  const openOps = rows.filter((r) => !r.op.closed)
  const closedOps = rows.filter((r) => r.op.closed)
  const total = rows.reduce((s, r) => s + r.st.profit, 0)
  const wins = closedOps.filter((r) => r.st.profit > 0).length
  const best = rows.reduce<(typeof rows)[number] | null>((b, r) => (!b || r.st.profit > b.st.profit ? r : b), null)
  const volume = rows.reduce((s, r) => s + r.st.buyUsd, 0)

  return (
    <div className="space-y-4">
      <PageHeader
        title="Operaciones"
        right={
          <Button size="sm" onClick={() => setEdit({})}>
            <Plus size={16} /> Nueva
          </Button>
        }
      />

      <Glow tone={total > 0 ? 'gold' : total < 0 ? 'red' : 'none'}>
        <div
          className={cx(
            'relative p-4 md:p-6',
            total > 0 ? 'bg-[radial-gradient(120%_120%_at_0%_0%,#3d2f0a_0%,#14110a_50%,#0f141b_100%)]' : total < 0 ? 'bg-[radial-gradient(120%_120%_at_0%_0%,#3a1212_0%,#170d10_50%,#0f141b_100%)]' : 'bg-panel',
          )}
        >
          {total > 0 && <Particles kind="win" count={10} area="box" />}
          <div className="relative">
            <div className="text-xs text-mute">Ganado con tus operaciones</div>
            <div className={cx('text-3xl font-extrabold md:text-4xl', total > 0 ? 'text-gold-shimmer' : total < 0 ? 'text-neg' : '')}>
              {total < 0 ? '-' : total > 0 ? '+' : ''}
              <CountUp value={Math.abs(total)} currency="ARS" decimals={false} />
            </div>
            <div className="mt-3 grid grid-cols-3 gap-2 text-center">
              <Metric label="Operaciones" value={String(rows.length)} sub={`${openOps.length} abiertas`} />
              <Metric label="Ganadas" value={closedOps.length ? `${wins}/${closedOps.length}` : '—'} sub={closedOps.length ? `${fmtNumber((wins / closedOps.length) * 100, 0)}%` : undefined} />
              <Metric label="Volumen" value={fmtMoney(volume, 'USD', { decimals: false })} />
            </div>
            {best && best.st.profit > 0 && (
              <div className="mt-3 flex items-center gap-1.5 text-xs text-amber-200">
                <Trophy size={14} /> Mejor: {best.op.name} (+{fmtMoney(best.st.profit, 'ARS', { decimals: false })})
              </div>
            )}
          </div>
        </div>
      </Glow>

      {rows.length === 0 && (
        <Empty>
          Creá una operación (ej. <b>"Rulito diciembre"</b>), anotá cada tanda que comprás y vendés, y te calculo sola la diferencia.
        </Empty>
      )}

      {openOps.length > 0 && (
        <div className="space-y-3">
          <SectionTitle>Abiertas</SectionTitle>
          {openOps.map(({ op, st }) => (
            <OpCard key={op.id} op={op} st={st} openSheet={openSheet} onEdit={() => setEdit(op)} />
          ))}
        </div>
      )}
      {closedOps.length > 0 && (
        <div className="space-y-3">
          <SectionTitle>Cerradas</SectionTitle>
          {closedOps.map(({ op, st }) => (
            <OpCard key={op.id} op={op} st={st} openSheet={openSheet} onEdit={() => setEdit(op)} />
          ))}
        </div>
      )}

      <Card className="text-xs text-mute">
        Cada operación calcula su ganancia solo con sus propias compras y ventas (precio promedio de la operación). Las compras y ventas también mueven tus cuentas, así los saldos siempre cierran.
      </Card>

      <OpEditor op={edit} onClose={() => setEdit(null)} />
    </div>
  )
}
