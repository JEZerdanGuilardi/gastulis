import { Check, HandCoins, Hourglass, ShieldCheck, Trash2 } from 'lucide-react'
import { useMemo, useState, type ReactNode } from 'react'
import { celebrateSkip, useNow } from '../components/buyHelpers'
import type { SheetInit } from '../components/AddSheet'
import { celebrate } from '../components/fx'
import { CatIcon } from '../components/icons'
import { Button, Card, Empty, Field, Input, PageHeader, Progress, SectionTitle, cx } from '../components/ui'
import { BUY_DEFAULTS, HOLD_MS, buyNumbers, judgePurchase, readyToDecide, type Light, type PurchaseCheck, type PurchaseInput } from '../lib/calc'
import { useDerived } from '../lib/derive'
import { fmtMoney, fmtMonth, fmtNumber, parseAmount, todayISO } from '../lib/format'
import type { Rates } from '../lib/rates'
import { useData } from '../lib/store'
import type { ThinkItem } from '../lib/types'

const $ = (n: number) => fmtMoney(n, 'ARS', { decimals: false })

/** Categoría tal como la muestra ¿Lo compro? (sirve para la compu y para el celular). */
export interface BuyCat {
  id: string
  name: string
  icon?: string
  color?: string
  frequent: boolean
}

/** Lo que se está por comprar. */
export interface BuyWhat {
  amount: number
  categoryId?: string
  note: string
  installments: number
}

/* ---------- Preguntas anti-impulso ---------- */

interface Question {
  id: string
  text: string
  options: [string, string]
  /** Qué te dice si elegís la opción [0] o [1] (vacío = nada que marcar) */
  nudge: [string, string]
}

const Q_FREQUENT: Question[] = [
  { id: 'home', text: '¿Tenés en casa algo que te resuelva lo mismo?', options: ['Sí', 'No'], nudge: ['Tenés algo en casa: eso ya lo pagaste.', ''] },
  { id: 'want', text: '¿Lo querés de verdad, o es aburrimiento / ansiedad?', options: ['De verdad', 'Es antojo'], nudge: ['', 'Si es antojo, esperá 15 minutos y fijate si sigue.'] },
]

const Q_ONE_OFF: Question[] = [
  { id: 'similar', text: '¿Ya tenés algo parecido que cumpla la función?', options: ['Sí', 'No'], nudge: ['Ya tenés algo que hace lo mismo.', ''] },
  { id: 'now', text: '¿Lo necesitás ya, o aguanta una semana?', options: ['Lo necesito ya', 'Puede esperar'], nudge: ['', 'Si puede esperar, no hay apuro: mandalo a Pensándolo.'] },
  { id: 'planned', text: '¿Lo tenías pensado antes de verlo?', options: ['Sí', 'No'], nudge: ['', 'No lo tenías pensado: eso es un impulso.'] },
]

/* ---------- Textos del veredicto ---------- */

const LIGHT: Record<Light, { label: string; emoji: string; ring: string; text: string; bg: string }> = {
  green: { label: 'Entra cómodo', emoji: '🟢', ring: 'border-emerald-500/50', text: 'text-emerald-300', bg: 'bg-emerald-500/10' },
  yellow: { label: 'Al borde', emoji: '🟡', ring: 'border-amber-400/60', text: 'text-amber-300', bg: 'bg-amber-400/10' },
  red: { label: 'No te da', emoji: '🔴', ring: 'border-red-500/60', text: 'text-red-300', bg: 'bg-red-500/10' },
}

function reasonText(c: PurchaseCheck, catName: string): string {
  const per = c.installments > 1 ? ' por mes' : ''
  const cat = c.cat
  if (c.reason === 'cat' && cat?.limit) {
    if (c.light === 'red') return `Te pasás del tope de ${catName}: quedarías en ${$(cat.after)} de ${$(cat.limit)}.`
    return `Te deja al ${fmtNumber(cat.pct ?? 0, 0)}% del tope de ${catName} (${$(cat.after)} de ${$(cat.limit)}).`
  }
  if (c.light === 'red') {
    if (c.free <= 0) return `Este mes ya no te queda plata libre: los fijos que faltan (${$(c.pendingFixed)}) se comen lo disponible.`
    return `No te alcanza: te quedan ${$(c.free)} libres este mes y esto es ${$(c.monthly)}${per}.`
  }
  if (c.light === 'yellow') return `Te come el ${fmtNumber((c.monthly / c.free) * 100, 0)}% de lo libre del mes: quedarías con ${$(c.freeAfter)}.`
  const left = cat?.limit ? ` y ${$(cat.limit - cat.after)} del tope de ${catName}` : ''
  return `Después de esto te quedan ${$(c.freeAfter)} libres este mes${left}.`
}

function hoursLeft(item: ThinkItem, now: number) {
  const mins = Math.max(1, Math.ceil((item.createdAt + HOLD_MS - now) / 60_000))
  const h = Math.floor(mins / 60)
  const m = mins % 60
  return h > 0 ? `${h} h ${m} min` : `${m} min`
}

/* ---------- Flujo: entrada → preguntas → veredicto o freno ---------- */

type Step = 'form' | 'questions' | 'result' | 'held'

export function BuyFlow({
  cats,
  judge,
  holdAmount,
  deciding,
  onDone,
  onBuy,
  onSkip,
  onThink,
  extra,
}: {
  cats: BuyCat[]
  judge: (input: PurchaseInput) => PurchaseCheck
  holdAmount: number
  /** Compra de "Pensándolo" que se está decidiendo (ya pasaron las 24 h) */
  deciding: ThinkItem | null
  /** Se terminó (compró, no compró, la mandó a pensar o canceló) */
  onDone: () => void
  /** Abrir el alta del gasto; `saved` se llama cuando se guardó, con el id del gasto */
  onBuy: (what: BuyWhat, deciding: ThinkItem | null, saved: (txId: string) => void) => void
  onSkip: (what: BuyWhat, deciding: ThinkItem | null) => void
  onThink: (what: BuyWhat) => void
  /** Algo para mostrar arriba del veredicto (ej: aviso de resumen viejo) */
  extra?: ReactNode
}) {
  const [step, setStep] = useState<Step>('form')
  const [amount, setAmount] = useState('')
  const [categoryId, setCategoryId] = useState('')
  const [note, setNote] = useState('')
  const [installments, setInstallments] = useState('1')
  const [answers, setAnswers] = useState<Record<string, number>>({})
  const [tried, setTried] = useState(false)

  // Al decidir algo de Pensándolo se va directo al veredicto
  const shown: Step = deciding ? 'result' : step

  const catById = (id?: string) => cats.find((c) => c.id === id)
  const nAmount = parseAmount(amount)
  const nInst = Math.max(1, Math.floor(parseAmount(installments) ?? 1))
  const frequent = !!catById(categoryId)?.frequent
  const questions = frequent ? Q_FREQUENT : Q_ONE_OFF

  const what: BuyWhat = deciding
    ? { amount: deciding.amount, categoryId: deciding.categoryId, note: deciding.note, installments: deciding.installments }
    : { amount: nAmount ?? 0, categoryId: categoryId || undefined, note: note.trim(), installments: nInst }
  const check = useMemo(
    () => judge({ amount: what.amount, categoryId: what.categoryId, installments: what.installments }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [judge, what.amount, what.categoryId, what.installments],
  )
  const catName = catById(what.categoryId)?.name ?? ''
  const label = what.note || catName || 'Compra'

  const reset = () => {
    setStep('form')
    setAmount('')
    setCategoryId('')
    setNote('')
    setInstallments('1')
    setAnswers({})
    setTried(false)
    onDone()
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  const goQuestions = () => {
    setTried(true)
    if (!nAmount || nAmount <= 0) return
    setAnswers({})
    setStep('questions')
  }

  const allAnswered = questions.every((q) => q.id in answers)
  const nudges = <Nudges questions={questions} answers={answers} />

  return (
    <>
      {shown === 'form' && (
        <Card className="space-y-4">
          <Field label="¿Cuánto sale?" error={tried && (!nAmount || nAmount <= 0) ? 'Poné el monto' : null}>
            <Input autoFocus inputMode="decimal" placeholder="$ 0" value={amount} onChange={(e) => setAmount(e.target.value)} className="text-2xl font-bold" />
          </Field>
          <div>
            <span className="mb-1 block text-xs font-medium text-mute">¿De qué es?</span>
            <div className="grid grid-cols-3 gap-1.5 sm:grid-cols-4 md:grid-cols-6">
              {cats.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => setCategoryId(categoryId === c.id ? '' : c.id)}
                  className={cx('flex min-w-0 flex-col items-center gap-1 rounded-xl border p-2 text-[11px] transition', categoryId === c.id ? 'border-accent bg-accent/10 text-ink' : 'border-line text-mute hover:text-ink')}
                >
                  <CatIcon name={c.icon} color={c.color} size={16} />
                  <span className="w-full truncate text-center">{c.name}</span>
                </button>
              ))}
            </div>
          </div>
          <div className="grid gap-3 sm:grid-cols-[1fr_auto]">
            <Field label="¿Qué es? (opcional)">
              <Input placeholder="Ej: cargador portátil, delivery" value={note} onChange={(e) => setNote(e.target.value)} />
            </Field>
            <Field label="Cuotas sin interés">
              <div className="flex gap-1">
                {['1', '3', '6', '12'].map((n) => (
                  <button
                    key={n}
                    type="button"
                    onClick={() => setInstallments(n)}
                    className={cx('h-11 w-11 rounded-xl border text-sm transition', installments === n ? 'border-accent bg-accent/15 font-semibold text-ink' : 'border-line text-mute hover:text-ink')}
                  >
                    {n}
                  </button>
                ))}
              </div>
            </Field>
          </div>
          <Button className="w-full" onClick={goQuestions}>
            <HandCoins size={18} /> ¿Lo compro?
          </Button>
        </Card>
      )}

      {shown === 'questions' && (
        <Card className="space-y-4">
          <SectionTitle>Antes de ver los números</SectionTitle>
          {questions.map((q) => (
            <div key={q.id} className="space-y-2">
              <div className="font-medium">{q.text}</div>
              <div className="grid grid-cols-2 gap-2">
                {q.options.map((o, i) => (
                  <button
                    key={o}
                    type="button"
                    onClick={() => setAnswers({ ...answers, [q.id]: i })}
                    className={cx('rounded-xl border px-3 py-2.5 text-sm transition', answers[q.id] === i ? 'border-accent bg-accent/15 font-semibold' : 'border-line text-mute hover:text-ink')}
                  >
                    {o}
                  </button>
                ))}
              </div>
            </div>
          ))}
          <div className="flex gap-2">
            <Button variant="ghost" onClick={() => setStep('form')}>
              Volver
            </Button>
            <Button className="flex-1" disabled={!allAnswered} onClick={() => setStep(check.hold ? 'held' : 'result')}>
              Ver el veredicto
            </Button>
          </div>
        </Card>
      )}

      {shown === 'held' && (
        <Card className="space-y-3 border-amber-400/60">
          <div className="flex items-center gap-3">
            <Hourglass className="shrink-0 text-amber-300" size={28} />
            <div>
              <div className="text-lg font-bold">Pará: es una compra de {$(holdAmount)} o más</div>
              <div className="text-sm text-mute">
                Las compras grandes esperan 24 h en <b>Pensándolo</b>. Mañana te muestro el semáforo y decidís con la cabeza fría.
              </div>
            </div>
          </div>
          {nudges}
          <div className="rounded-xl bg-bg p-3 text-sm">
            <b>{label}</b> · {$(check.amount)}
            {check.installments > 1 && ` en ${check.installments} cuotas`}
          </div>
          <div className="flex flex-col gap-2 sm:flex-row">
            <Button
              className="flex-1"
              onClick={() => {
                onThink(what)
                reset()
              }}
            >
              <Hourglass size={18} /> Mandar a Pensándolo
            </Button>
            <Button
              variant="soft"
              className="flex-1"
              onClick={() => {
                onSkip(what, null)
                reset()
              }}
            >
              <ShieldCheck size={18} /> Ya fue, no lo compro
            </Button>
          </div>
          <Button variant="ghost" size="sm" onClick={reset}>
            Cancelar
          </Button>
        </Card>
      )}

      {shown === 'result' && (
        <Verdict
          check={check}
          title={label}
          catName={catName}
          frequent={!!catById(what.categoryId)?.frequent}
          extra={extra}
          nudges={deciding ? null : nudges}
          onBuy={() => onBuy(what, deciding, () => reset())}
          onSkip={() => {
            onSkip(what, deciding)
            reset()
          }}
          onThink={
            deciding || check.hold
              ? undefined
              : () => {
                  onThink(what)
                  reset()
                }
          }
          onCancel={reset}
        />
      )}
    </>
  )
}

function Nudges({ questions, answers }: { questions: Question[]; answers: Record<string, number> }) {
  const lines = questions.map((q) => (q.id in answers ? q.nudge[answers[q.id]] : '')).filter(Boolean)
  if (!lines.length) return null
  return (
    <ul className="space-y-1 text-sm text-amber-200/90">
      {lines.map((l) => (
        <li key={l}>⚠️ {l}</li>
      ))}
    </ul>
  )
}

function Verdict({
  check: c,
  title,
  catName,
  frequent,
  extra,
  nudges,
  onBuy,
  onSkip,
  onThink,
  onCancel,
}: {
  check: PurchaseCheck
  title: string
  catName: string
  frequent: boolean
  extra?: ReactNode
  nudges: ReactNode
  onBuy: () => void
  onSkip: () => void
  onThink?: () => void
  onCancel: () => void
}) {
  const L = LIGHT[c.light]
  const cat = c.cat
  return (
    <Card className={cx('space-y-4 border-2', L.ring)}>
      {extra}
      <div className={cx('rounded-xl p-4', L.bg)}>
        <div className="text-xs text-mute">
          {title} · {$(c.amount)}
          {c.installments > 1 && ` en ${c.installments} cuotas de ${$(c.monthly)}`}
        </div>
        <div className={cx('mt-1 text-2xl font-extrabold', L.text)}>
          {L.emoji} {L.label}
        </div>
        <div className="mt-1 text-sm">{reasonText(c, catName)}</div>
      </div>

      {cat && (frequent || cat.limit) && (
        <div className="space-y-1.5 text-sm">
          <div>
            Este mes ya llevás <b>{$(cat.spent)}</b> en {catName}
            {cat.count > 0 && ` (${cat.count} ${cat.count === 1 ? 'vez' : 'veces'})`}; con esto quedás en <b>{$(cat.after)}</b>
            {cat.limit ? ` de ${$(cat.limit)}` : ''}.
          </div>
          {cat.limit ? (
            <Progress pct={cat.pct ?? 0} tone={cat.light === 'red' ? 'neg' : cat.light === 'yellow' ? 'warn' : 'pos'} />
          ) : (
            <div className="text-xs text-mute">Poné un tope mensual para {catName} en Ajustes → Categorías (en la compu) y el semáforo te frena antes.</div>
          )}
        </div>
      )}

      <div className="grid grid-cols-3 gap-2 rounded-xl bg-bg p-3 text-center text-xs">
        <div>
          <div className="text-mute">Disponible</div>
          <div className="font-semibold">{$(c.available)}</div>
        </div>
        <div>
          <div className="text-mute">Fijos que faltan</div>
          <div className="font-semibold">−{$(c.pendingFixed)}</div>
        </div>
        <div>
          <div className="text-mute">Libre del mes</div>
          <div className={cx('font-semibold', c.free < 0 && 'text-neg')}>{$(c.free)}</div>
        </div>
      </div>
      <div className="-mt-2 text-[11px] text-mute">Las reservas y los dólares no cuentan como plata para gastar.</div>

      {c.schedule.length > 0 && (
        <div>
          <div className="mb-1 text-xs font-medium text-mute">Cómo te pega en los próximos meses</div>
          <div className="overflow-hidden rounded-xl border border-line text-sm">
            <div className="grid grid-cols-4 bg-panel2 px-3 py-1.5 text-xs text-mute">
              <span>Mes</span>
              <span className="text-right">Fijos</span>
              <span className="text-right">Cuota</span>
              <span className="text-right">Total</span>
            </div>
            {c.schedule.map((m) => (
              <div key={m.month} className="grid grid-cols-4 border-t border-line px-3 py-1.5">
                <span>{fmtMonth(m.month)}</span>
                <span className="text-right text-mute">{$(m.fixed)}</span>
                <span className="text-right">{$(m.installment)}</span>
                <span className={cx('text-right font-semibold', m.income > 0 && m.fixed + m.installment > m.income && 'text-neg')}>{$(m.fixed + m.installment)}</span>
              </div>
            ))}
          </div>
          {c.schedule[0].income > 0 && <div className="mt-1 text-[11px] text-mute">Ingresos fijos por mes: {$(c.schedule[0].income)}</div>}
        </div>
      )}

      {nudges}

      <div className="flex flex-col gap-2 sm:flex-row">
        <Button variant="soft" className="flex-1" onClick={onSkip}>
          <ShieldCheck size={18} /> No lo compro
        </Button>
        {onThink && (
          <Button variant="soft" className="flex-1" onClick={onThink}>
            <Hourglass size={18} /> Pensarlo 24 h
          </Button>
        )}
        <Button variant={c.light === 'green' ? 'primary' : 'ghost'} className="flex-1" onClick={onBuy}>
          Lo compro → cargar gasto
        </Button>
      </div>
      <Button variant="ghost" size="sm" onClick={onCancel}>
        Cancelar
      </Button>
    </Card>
  )
}

/* ---------- Listas: Pensándolo y lo que decidiste ---------- */

export function ThinkLists({
  items,
  cats,
  holdAmount,
  onDecide,
  onSkip,
  onDelete,
}: {
  items: ThinkItem[]
  cats: BuyCat[]
  holdAmount: number
  onDecide: (item: ThinkItem) => void
  onSkip: (item: ThinkItem) => void
  onDelete: (id: string) => void
}) {
  const now = useNow()
  const catById = (id?: string) => cats.find((c) => c.id === id)
  const waiting = items.filter((t) => t.status === 'waiting').sort((a, b) => a.createdAt - b.createdAt)
  const decided = items.filter((t) => t.status !== 'waiting').sort((a, b) => (b.decidedAt ?? 0) - (a.decidedAt ?? 0))
  const skipped = decided.filter((t) => t.status === 'skipped')
  const saved = skipped.reduce((s, t) => s + t.amount, 0)

  return (
    <>
      <Card>
        <SectionTitle right={<span className="text-xs text-mute">{waiting.length} esperando</span>}>Pensándolo</SectionTitle>
        {waiting.length === 0 ? (
          <Empty>Nada en espera. Las compras de {$(holdAmount)} o más pasan por acá 24 h.</Empty>
        ) : (
          <div className="space-y-2">
            {waiting.map((t) => {
              const ready = readyToDecide(t, now)
              const c = catById(t.categoryId)
              const pct = Math.min(100, ((now - t.createdAt) / HOLD_MS) * 100)
              return (
                <div key={t.id} className={cx('rounded-xl bg-bg p-3', ready && 'ring-1 ring-amber-400/60')}>
                  <div className="flex items-center gap-3">
                    <CatIcon name={c?.icon} color={c?.color} />
                    <div className="min-w-0 flex-1">
                      <div className="truncate font-medium">{t.note || c?.name || 'Compra'}</div>
                      <div className="text-xs text-mute">
                        {$(t.amount)}
                        {t.installments > 1 && ` · ${t.installments} cuotas`} · {ready ? 'ya pasaron 24 h' : `faltan ${hoursLeft(t, now)}`}
                      </div>
                    </div>
                    {ready ? (
                      <Button size="sm" onClick={() => onDecide(t)}>
                        Decidir
                      </Button>
                    ) : (
                      <Button size="sm" variant="soft" onClick={() => onSkip(t)}>
                        Lo dejo pasar
                      </Button>
                    )}
                  </div>
                  {!ready && (
                    <div className="mt-2">
                      <Progress pct={pct} tone="warn" />
                    </div>
                  )}
                </div>
              )
            })}
          </div>
        )}
      </Card>

      {decided.length > 0 && (
        <Card>
          <SectionTitle>Lo que decidiste</SectionTitle>
          {skipped.length > 0 && (
            <div className="mb-3 rounded-xl bg-emerald-500/10 p-3 text-sm text-emerald-300">
              <b>{skipped.length}</b> {skipped.length === 1 ? 'cosa que no compraste' : 'cosas que no compraste'}: <b>{$(saved)}</b> que siguen en tu bolsillo.
            </div>
          )}
          <div className="space-y-1">
            {decided.slice(0, 15).map((t) => (
              <div key={t.id} className="flex items-center gap-2 text-sm">
                {t.status === 'skipped' ? <ShieldCheck size={16} className="shrink-0 text-pos" /> : <Check size={16} className="shrink-0 text-mute" />}
                <span className="min-w-0 flex-1 truncate">{t.note || catById(t.categoryId)?.name || 'Compra'}</span>
                <span className="hidden text-mute sm:inline">{t.status === 'skipped' ? 'no la compraste' : 'la compraste'}</span>
                <span className="w-24 text-right font-medium">{$(t.amount)}</span>
                <button onClick={() => onDelete(t.id)} className="p-1 text-mute hover:text-neg" aria-label="Borrar del historial">
                  <Trash2 size={14} />
                </button>
              </div>
            ))}
          </div>
        </Card>
      )}
    </>
  )
}

/* ---------- Página de la compu ---------- */

export function Buy({ rates, openSheet }: { rates: Rates | null; openSheet: (i: SheetInit) => void }) {
  const { data, actions } = useData()
  const d = useDerived(data, rates)
  const today = todayISO()
  const holdAmount = data.settings.buyHoldAmount ?? BUY_DEFAULTS.holdAmount
  const yellowPct = data.settings.buyYellowPct ?? BUY_DEFAULTS.yellowPct
  const [deciding, setDeciding] = useState<ThinkItem | null>(null)

  const numbers = useMemo(() => buyNumbers(data, today, d.rate), [data, today, d.rate])
  const judge = useMemo(() => (input: PurchaseInput) => judgePurchase(numbers, input, { yellowPct, holdAmount }), [numbers, yellowPct, holdAmount])
  const cats: BuyCat[] = useMemo(
    () =>
      data.categories
        .filter((c) => c.type === 'expense' && (!c.archived || data.thinking.some((t) => t.categoryId === c.id)))
        .map((c) => ({ id: c.id, name: c.name, icon: c.icon, color: c.color, frequent: !!numbers.cats.find((x) => x.categoryId === c.id)?.frequent })),
    [data.categories, data.thinking, numbers],
  )

  return (
    <div className="space-y-4">
      <PageHeader title="¿Lo compro?" />
      <BuyFlow
        cats={cats.filter((c) => !data.categories.find((x) => x.id === c.id)?.archived)}
        judge={judge}
        holdAmount={holdAmount}
        deciding={deciding}
        onDone={() => setDeciding(null)}
        onBuy={(what, item, saved) => {
          const note = [what.note, what.installments > 1 ? `(${what.installments} cuotas)` : ''].filter(Boolean).join(' ') || undefined
          openSheet({
            type: 'expense',
            preset: { type: 'expense', amount: what.amount, categoryId: what.categoryId, note },
            onSaved: (t) => {
              if (item) actions.decideThink(item.id, 'bought', t.id)
              else actions.addThink({ ...what, status: 'bought', decidedAt: Date.now(), txId: t.id })
              saved(t.id)
            },
          })
        }}
        onSkip={(what, item) => {
          if (item) actions.decideThink(item.id, 'skipped')
          else actions.addThink({ ...what, status: 'skipped', decidedAt: Date.now() })
          celebrateSkip(what.amount)
        }}
        onThink={(what) => {
          actions.addThink({ ...what, status: 'waiting' })
          celebrate({ kind: 'neutral', title: 'Mandado a Pensándolo', subtitle: 'En 24 h te dejo decidir' })
        }}
      />
      <ThinkLists
        items={data.thinking}
        cats={cats}
        holdAmount={holdAmount}
        onDecide={(t) => {
          setDeciding(t)
          window.scrollTo({ top: 0, behavior: 'smooth' })
        }}
        onSkip={(t) => {
          actions.decideThink(t.id, 'skipped')
          celebrateSkip(t.amount)
        }}
        onDelete={actions.deleteThink}
      />
    </div>
  )
}
