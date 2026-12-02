import { Archive, Download, Pencil, Plus, Repeat, Trash2, Upload } from 'lucide-react'
import { useRef, useState } from 'react'
import { CatIcon, ICONS, PALETTE } from '../components/icons'
import { Button, Card, Field, Input, Modal, PageHeader, SectionTitle, Segmented, Select, cx } from '../components/ui'
import { BUY_DEFAULTS } from '../lib/calc'
import { useDerived } from '../lib/derive'
import { downloadFile, exportCSV, exportJSON, importJSON } from '../lib/exportData'
import { fmtMoney, parseAmount, todayISO } from '../lib/format'
import type { Rates } from '../lib/rates'
import { useData } from '../lib/store'
import type { Account, AccountKind, Category, Currency, Recurring, Valuation } from '../lib/types'

const KIND_LABEL: Record<AccountKind, string> = { cash: 'Efectivo', bank: 'Banco', wallet: 'Billetera virtual', other: 'Otra' }
const str = (n?: number) => (n === undefined ? '' : String(n).replace('.', ','))

function ColorPick({ value, onChange }: { value: string; onChange: (c: string) => void }) {
  return (
    <div className="flex flex-wrap gap-2">
      {PALETTE.map((c) => (
        <button key={c} type="button" onClick={() => onChange(c)} className={cx('h-7 w-7 rounded-full border-2', value === c ? 'border-white' : 'border-transparent')} style={{ background: c }} aria-label={c} />
      ))}
    </div>
  )
}

/* ---------- Editor de cuenta (también usado para reservas) ---------- */
export function AccountEditor({ account, onClose }: { account: Partial<Account> | null; onClose: () => void }) {
  const { actions } = useData()
  const [a, setA] = useState<Partial<Account>>({})
  const [bal, setBal] = useState('')
  const [rate, setRate] = useState('')
  const [goal, setGoal] = useState('')
  const [key, setKey] = useState<unknown>(null)
  if (account !== key) {
    setKey(account)
    setA({ currency: 'ARS', kind: 'cash', isReserve: false, color: PALETTE[0], archived: false, initialBalance: 0, ...account })
    setBal(str(account?.initialBalance))
    setRate(str(account?.initialRate))
    setGoal(str(account?.goalAmount))
  }
  const save = () => {
    if (!a.name?.trim()) return alert('Poné un nombre')
    actions.upsertAccount({
      ...(a as Account),
      name: a.name.trim(),
      initialBalance: parseAmount(bal) ?? 0,
      initialRate: a.currency === 'USD' ? (parseAmount(rate) ?? undefined) : undefined,
      goalAmount: a.isReserve ? (parseAmount(goal) ?? undefined) : undefined,
      goalDate: a.isReserve ? a.goalDate || undefined : undefined,
    })
    onClose()
  }
  const remove = () => {
    if (!a.id || !confirm(`¿Eliminar "${a.name}"? Si tiene movimientos se archiva (no se pierde nada).`)) return
    const deleted = actions.deleteAccount(a.id)
    if (!deleted) alert('La cuenta tiene movimientos: quedó archivada.')
    onClose()
  }
  return (
    <Modal open={!!account} onClose={onClose} title={a.id ? 'Editar cuenta' : a.isReserve ? 'Nueva reserva' : 'Nueva cuenta'}>
      <div className="space-y-4">
        <Field label="Nombre">
          <Input autoFocus value={a.name ?? ''} onChange={(e) => setA({ ...a, name: e.target.value })} placeholder={a.isReserve ? 'Ej: Viaje a Brasil' : 'Ej: Banco Nación'} />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Moneda">
            <Segmented
              value={(a.currency ?? 'ARS') as Currency}
              onChange={(c) => setA({ ...a, currency: c })}
              options={[
                { value: 'ARS', label: 'Pesos' },
                { value: 'USD', label: 'Dólares' },
              ]}
            />
          </Field>
          <Field label="Tipo">
            <Select value={a.kind} onChange={(e) => setA({ ...a, kind: e.target.value as AccountKind })}>
              {(Object.keys(KIND_LABEL) as AccountKind[]).map((k) => (
                <option key={k} value={k}>
                  {KIND_LABEL[k]}
                </option>
              ))}
            </Select>
          </Field>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Saldo inicial" hint="Lo que tenía antes de empezar a anotar">
            <Input inputMode="decimal" value={bal} onChange={(e) => setBal(e.target.value)} placeholder="0" />
          </Field>
          {a.currency === 'USD' && (
            <Field label="¿A cuánto los compraste?" hint="Precio promedio de ese saldo">
              <Input inputMode="decimal" value={rate} onChange={(e) => setRate(e.target.value)} placeholder="Ej: 1150" />
            </Field>
          )}
        </div>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={!!a.isReserve} onChange={(e) => setA({ ...a, isReserve: e.target.checked })} className="h-4 w-4 accent-[#22c55e]" />
          Es una reserva (plata apartada, no disponible para gastar)
        </label>
        {a.isReserve && (
          <div className="grid grid-cols-2 gap-3">
            <Field label="Meta (opcional)">
              <Input inputMode="decimal" value={goal} onChange={(e) => setGoal(e.target.value)} placeholder="Ej: 2.000.000" />
            </Field>
            <Field label="Para cuándo">
              <Input type="date" min={todayISO()} value={a.goalDate ?? ''} onChange={(e) => setA({ ...a, goalDate: e.target.value })} />
            </Field>
          </div>
        )}
        <Field label="Color">
          <ColorPick value={a.color ?? PALETTE[0]} onChange={(c) => setA({ ...a, color: c })} />
        </Field>
        {a.id && (
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={!!a.archived} onChange={(e) => setA({ ...a, archived: e.target.checked })} className="h-4 w-4" />
            Archivada (no aparece al cargar)
          </label>
        )}
        <div className="flex gap-2">
          {a.id && (
            <Button variant="danger" onClick={remove}>
              <Trash2 size={18} />
            </Button>
          )}
          <Button className="flex-1" onClick={save}>
            Guardar
          </Button>
        </div>
      </div>
    </Modal>
  )
}

function CategoryEditor({ cat, onClose }: { cat: Partial<Category> | null; onClose: () => void }) {
  const { actions } = useData()
  const [c, setC] = useState<Partial<Category>>({})
  const [key, setKey] = useState<unknown>(null)
  if (cat !== key) {
    setKey(cat)
    setC({ type: 'expense', icon: 'circle', color: PALETTE[12], archived: false, ...cat })
  }
  const save = () => {
    if (!c.name?.trim()) return alert('Poné un nombre')
    actions.upsertCategory({ ...(c as Category), name: c.name.trim() })
    onClose()
  }
  return (
    <Modal open={!!cat} onClose={onClose} title={c.id ? 'Editar categoría' : 'Nueva categoría'}>
      <div className="space-y-4">
        <Field label="Nombre">
          <Input autoFocus value={c.name ?? ''} onChange={(e) => setC({ ...c, name: e.target.value })} />
        </Field>
        <Segmented
          value={c.type ?? 'expense'}
          onChange={(t) => setC({ ...c, type: t })}
          options={[
            { value: 'expense', label: 'Gasto' },
            { value: 'income', label: 'Ingreso' },
          ]}
        />
        <Field label="Ícono">
          <div className="grid grid-cols-7 gap-2">
            {Object.keys(ICONS).map((k) => (
              <button key={k} type="button" onClick={() => setC({ ...c, icon: k })} className={cx('rounded-xl border p-1', c.icon === k ? 'border-accent' : 'border-transparent')}>
                <CatIcon name={k} color={c.color} size={16} />
              </button>
            ))}
          </div>
        </Field>
        <Field label="Color">
          <ColorPick value={c.color ?? PALETTE[0]} onChange={(col) => setC({ ...c, color: col })} />
        </Field>
        <div className="flex gap-2">
          {c.id && (
            <Button
              variant="danger"
              onClick={() => {
                if (confirm('¿Eliminar categoría? Si está en uso se archiva.')) {
                  actions.deleteCategory(c.id!)
                  onClose()
                }
              }}
            >
              <Trash2 size={18} />
            </Button>
          )}
          <Button className="flex-1" onClick={save}>
            Guardar
          </Button>
        </div>
      </div>
    </Modal>
  )
}

function RecurringEditor({ rec, onClose }: { rec: Partial<Recurring> | null; onClose: () => void }) {
  const { data, actions } = useData()
  const [r, setR] = useState<Partial<Recurring>>({})
  const [amt, setAmt] = useState('')
  const [key, setKey] = useState<unknown>(null)
  if (rec !== key) {
    setKey(rec)
    setR({ type: 'expense', dayOfMonth: 1, active: true, note: '', accountId: data.accounts.find((a) => !a.archived && !a.isReserve)?.id, ...rec })
    setAmt(str(rec?.amount))
  }
  const cats = data.categories.filter((c) => !c.archived && c.type === r.type)
  const save = () => {
    const amount = parseAmount(amt)
    if (!amount || amount <= 0) return alert('Poné un monto')
    if (!r.accountId) return alert('Elegí una cuenta')
    const categoryId = r.categoryId && cats.some((c) => c.id === r.categoryId) ? r.categoryId : cats[0]?.id
    if (!categoryId) return alert('Elegí una categoría')
    // Si el día ya pasó este mes y es nuevo, no marcar como pendiente de este mes salvo que se quiera
    actions.upsertRecurring({ ...(r as Recurring), amount, categoryId, dayOfMonth: Math.min(31, Math.max(1, r.dayOfMonth ?? 1)) })
    onClose()
  }
  return (
    <Modal open={!!rec} onClose={onClose} title={r.id ? 'Editar fijo' : 'Nuevo gasto/ingreso fijo'}>
      <div className="space-y-4">
        <Segmented
          value={r.type ?? 'expense'}
          onChange={(t) => setR({ ...r, type: t, categoryId: undefined })}
          options={[
            { value: 'expense', label: 'Gasto fijo' },
            { value: 'income', label: 'Ingreso fijo' },
          ]}
        />
        <Field label="Descripción">
          <Input value={r.note ?? ''} onChange={(e) => setR({ ...r, note: e.target.value })} placeholder="Ej: Alquiler, Netflix, Sueldo" />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Monto">
            <Input inputMode="decimal" value={amt} onChange={(e) => setAmt(e.target.value)} />
          </Field>
          <Field label="Día del mes">
            <Input type="number" min={1} max={31} value={r.dayOfMonth ?? 1} onChange={(e) => setR({ ...r, dayOfMonth: Number(e.target.value) })} />
          </Field>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Cuenta">
            <Select value={r.accountId} onChange={(e) => setR({ ...r, accountId: e.target.value })}>
              {data.accounts
                .filter((a) => !a.archived)
                .map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name} ({a.currency})
                  </option>
                ))}
            </Select>
          </Field>
          <Field label="Categoría">
            <Select value={r.categoryId ?? ''} onChange={(e) => setR({ ...r, categoryId: e.target.value })}>
              {cats.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </Select>
          </Field>
        </div>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={!!r.active} onChange={(e) => setR({ ...r, active: e.target.checked })} className="h-4 w-4" />
          Activo
        </label>
        <div className="flex gap-2">
          {r.id && (
            <Button
              variant="danger"
              onClick={() => {
                if (confirm('¿Eliminar este fijo? Los movimientos ya cargados quedan.')) {
                  actions.deleteRecurring(r.id!)
                  onClose()
                }
              }}
            >
              <Trash2 size={18} />
            </Button>
          )}
          <Button className="flex-1" onClick={save}>
            Guardar
          </Button>
        </div>
      </div>
    </Modal>
  )
}

export function Settings({ rates, editAccount }: { rates: Rates | null; editAccount: (a: Partial<Account>) => void }) {
  const { data, actions } = useData()
  const d = useDerived(data, rates)
  const [cat, setCat] = useState<Partial<Category> | null>(null)
  const [rec, setRec] = useState<Partial<Recurring> | null>(null)
  const [showArchived, setShowArchived] = useState(false)
  const [catTab, setCatTab] = useState<'expense' | 'income'>('expense')
  const fileRef = useRef<HTMLInputElement>(null)

  const onImport = async (f: File) => {
    try {
      const nd = importJSON(await f.text())
      if (confirm(`Esto reemplaza TODOS tus datos actuales por el respaldo (${nd.txs.length} movimientos). ¿Seguir?`)) actions.importData(nd)
    } catch (e) {
      alert((e as Error).message)
    }
  }

  const accounts = data.accounts.filter((a) => showArchived || !a.archived)
  const budgetOf = (id: string) => data.budgets.find((b) => b.categoryId === id)?.monthly

  return (
    <div className="space-y-5">
      <PageHeader title="Ajustes" />

      <Card>
        <SectionTitle
          right={
            <Button size="sm" variant="soft" onClick={() => editAccount({})}>
              <Plus size={16} /> Cuenta
            </Button>
          }
        >
          Cuentas
        </SectionTitle>
        <div className="divide-y divide-line">
          {accounts.map((a) => (
            <button key={a.id} onClick={() => editAccount(a)} className="flex w-full items-center gap-3 py-2.5 text-left hover:opacity-80">
              <span className="h-3 w-3 rounded-full" style={{ background: a.color }} />
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5 font-medium">
                  {a.name}
                  {a.isReserve && <span className="rounded bg-amber-500/15 px-1.5 text-[10px] text-amber-300">RESERVA</span>}
                  {a.archived && <Archive size={12} className="text-mute" />}
                </div>
                <div className="text-xs text-mute">
                  {KIND_LABEL[a.kind]} · {a.currency}
                </div>
              </div>
              <div className={cx('font-semibold', a.currency === 'USD' && 'text-usd')}>{fmtMoney(d.bal[a.id] ?? 0, a.currency)}</div>
              <Pencil size={14} className="text-mute" />
            </button>
          ))}
        </div>
        {data.accounts.some((a) => a.archived) && (
          <button className="mt-2 text-xs text-accent" onClick={() => setShowArchived(!showArchived)}>
            {showArchived ? 'Ocultar archivadas' : 'Ver archivadas'}
          </button>
        )}
      </Card>

      <Card>
        <SectionTitle
          right={
            <Button size="sm" variant="soft" onClick={() => setCat({ type: catTab })}>
              <Plus size={16} /> Categoría
            </Button>
          }
        >
          Categorías y presupuesto mensual
        </SectionTitle>
        <Segmented
          className="mb-3"
          value={catTab}
          onChange={setCatTab}
          options={[
            { value: 'expense', label: 'Gastos' },
            { value: 'income', label: 'Ingresos' },
          ]}
        />
        <div className="space-y-1">
          {data.categories
            .filter((c) => c.type === catTab && !c.archived)
            .map((c) => (
              <div key={c.id} className="flex items-center gap-3 rounded-xl px-1 py-1.5">
                <button onClick={() => setCat(c)} className="flex flex-1 items-center gap-3 text-left">
                  <CatIcon name={c.icon} color={c.color} size={16} />
                  <span className="flex-1">{c.name}</span>
                </button>
                {catTab === 'expense' && (
                  <Input
                    key={`${c.id}-${budgetOf(c.id) ?? ''}`}
                    inputMode="decimal"
                    placeholder="Presupuesto/mes"
                    defaultValue={str(budgetOf(c.id))}
                    onBlur={(e) => actions.setBudget({ categoryId: c.id, monthly: parseAmount(e.target.value) ?? 0 })}
                    className="max-w-[150px] py-1.5 text-right text-sm"
                  />
                )}
              </div>
            ))}
        </div>
      </Card>

      <Card>
        <SectionTitle
          right={
            <Button size="sm" variant="soft" onClick={() => setRec({})}>
              <Plus size={16} /> Fijo
            </Button>
          }
        >
          Gastos e ingresos fijos (mensuales)
        </SectionTitle>
        {data.recurring.length ? (
          <div className="divide-y divide-line">
            {data.recurring.map((r) => {
              const a = data.accounts.find((x) => x.id === r.accountId)
              return (
                <button key={r.id} onClick={() => setRec(r)} className={cx('flex w-full items-center gap-3 py-2.5 text-left', !r.active && 'opacity-50')}>
                  <Repeat size={16} className={r.type === 'income' ? 'text-pos' : 'text-neg'} />
                  <div className="flex-1">
                    <div className="font-medium">{r.note || data.categories.find((c) => c.id === r.categoryId)?.name}</div>
                    <div className="text-xs text-mute">
                      Todos los días {r.dayOfMonth} · {a?.name}
                    </div>
                  </div>
                  <div className="font-semibold">{fmtMoney(r.amount, a?.currency ?? 'ARS', { decimals: false })}</div>
                </button>
              )
            })}
          </div>
        ) : (
          <div className="text-sm text-mute">Ej: alquiler, expensas, Netflix, sueldo. Te avisamos cada mes para confirmarlos con un toque.</div>
        )}
      </Card>

      <Card className="space-y-3">
        <SectionTitle>Cotización para valuar</SectionTitle>
        <Segmented
          value={data.settings.valuation}
          onChange={(v: Valuation) => actions.setSettings({ valuation: v })}
          options={[
            { value: 'mep', label: 'MEP' },
            { value: 'blue', label: 'Blue' },
            { value: 'oficial', label: 'Oficial' },
          ]}
        />
        <Field label="Cotización manual de respaldo" hint="Se usa solo si no hay internet para traer la del día">
          <Input
            inputMode="decimal"
            defaultValue={str(data.settings.manualRate)}
            onBlur={(e) => actions.setSettings({ manualRate: parseAmount(e.target.value) ?? undefined })}
            placeholder="Ej: 1200"
          />
        </Field>
      </Card>

      <Card className="space-y-3">
        <SectionTitle>¿Lo compro?</SectionTitle>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Freno de 24 h desde" hint={`Compras de este monto o más esperan 24 h en Pensándolo (hoy: ${fmtMoney(data.settings.buyHoldAmount ?? BUY_DEFAULTS.holdAmount, 'ARS', { decimals: false })})`}>
            <Input
              inputMode="decimal"
              defaultValue={str(data.settings.buyHoldAmount ?? BUY_DEFAULTS.holdAmount)}
              onBlur={(e) => {
                const n = parseAmount(e.target.value)
                actions.setSettings({ buyHoldAmount: n && n > 0 ? n : undefined })
              }}
              placeholder={String(BUY_DEFAULTS.holdAmount)}
            />
          </Field>
          <Field label="Amarillo desde (%)" hint="Si la compra se come este % de lo libre del mes o del tope de la categoría">
            <Input
              inputMode="numeric"
              defaultValue={str(data.settings.buyYellowPct ?? BUY_DEFAULTS.yellowPct)}
              onBlur={(e) => {
                const n = parseAmount(e.target.value)
                actions.setSettings({ buyYellowPct: n && n > 0 && n <= 100 ? n : undefined })
              }}
              placeholder={String(BUY_DEFAULTS.yellowPct)}
            />
          </Field>
        </div>
      </Card>

      <Card className="space-y-3">
        <SectionTitle>Respaldo</SectionTitle>
        <div className="rounded-xl bg-amber-500/10 p-3 text-sm text-amber-200">
          Modo de prueba: los datos se guardan <b>solo en este navegador</b>. Descargá un respaldo de vez en cuando. Cuando conectemos la nube se sincronizan solos.
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="soft" onClick={() => downloadFile(`gastulis-respaldo-${todayISO()}.json`, exportJSON(data), 'application/json')}>
            <Download size={16} /> Descargar respaldo
          </Button>
          <Button variant="soft" onClick={() => fileRef.current?.click()}>
            <Upload size={16} /> Restaurar respaldo
          </Button>
          <Button variant="soft" onClick={() => downloadFile(`gastulis-movimientos-${todayISO()}.csv`, exportCSV(data), 'text/csv;charset=utf-8')}>
            <Download size={16} /> Excel (CSV)
          </Button>
          <input ref={fileRef} type="file" accept="application/json,.json" hidden onChange={(e) => e.target.files?.[0] && onImport(e.target.files[0])} />
        </div>
        <Button
          variant="danger"
          size="sm"
          onClick={() => {
            if (confirm('¿Borrar TODOS los datos y empezar de cero? Esto no se puede deshacer. (Descargá un respaldo antes)')) actions.resetAll()
          }}
        >
          <Trash2 size={14} /> Borrar todo
        </Button>
      </Card>

      <CategoryEditor cat={cat} onClose={() => setCat(null)} />
      <RecurringEditor rec={rec} onClose={() => setRec(null)} />
    </div>
  )
}
