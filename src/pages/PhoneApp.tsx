import { ArrowDownCircle, ArrowDownLeft, ArrowLeft, ArrowLeftRight, ArrowUpCircle, ArrowUpRight, Check, HandCoins, Hourglass, Laptop, QrCode, RefreshCw, ScanLine, Trash2 } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { CountUp, Glow, celebrate } from '../components/fx'
import { CatIcon } from '../components/icons'
import { QrShow, Receiver } from '../components/qr'
import { Button, Card, Empty, Field, Input, Modal, SectionTitle, Segmented, Select, cx } from '../components/ui'
import { fmtDate, fmtMoney, fmtNumber, parseAmount, todayISO } from '../lib/format'
import { usePhone } from '../lib/phone'
import { useRates, type Rates } from '../lib/rates'
import { seedData, uid } from '../lib/seed'
import { BUY_DEFAULTS, judgePurchase, readyToDecide, type PurchaseInput } from '../lib/calc'
import { encodePayload, phoneBuyNumbers, type PhoneBatch, type PhoneEntry, type PhoneKind, type Snapshot, type SnapshotMsg } from '../lib/sync'
import type { ThinkItem } from '../lib/types'
import { celebrateSkip, useNow } from '../components/buyHelpers'
import { BuyFlow, ThinkLists, type BuyCat, type BuyWhat } from './Buy'
import { FX_LABEL, type Currency, type FxKind } from '../lib/types'

const KIND_LABEL: Record<PhoneKind, string> = { expense: 'Gasto', income: 'Ingreso', fx_buy: 'Compré US$', fx_sell: 'Vendí US$', transfer: 'Pasar plata' }
const DEFAULT_CATS = seedData().categories.map((c) => ({ i: c.id, n: c.name, t: c.type, icon: c.icon, color: c.color }))
const ICON_BY_NAME = Object.fromEntries(DEFAULT_CATS.map((c) => [c.n, { icon: c.icon, color: c.color }]))
const str = (n?: number) => (n === undefined ? '' : String(n).replace('.', ','))

function ago(ms: number) {
  const m = Math.round((Date.now() - ms) / 60000)
  if (m < 60) return `hace ${m} min`
  const h = Math.round(m / 60)
  if (h < 48) return `hace ${h} h`
  return `hace ${Math.round(h / 24)} días`
}

/* ---------- Formulario rápido ---------- */
/** Datos precargados al anotar un gasto desde ¿Lo compro? */
interface FormPreset {
  a: number
  cat?: string
  n?: string
  done: (e: PhoneEntry) => void
}

function PhoneForm({
  kind,
  preset,
  snap,
  rates,
  onClose,
  onSave,
}: {
  kind: PhoneKind | null
  preset?: FormPreset | null
  snap?: Snapshot
  rates: Rates | null
  onClose: () => void
  onSave: (e: PhoneEntry) => void
}) {
  const [amount, setAmount] = useState('')
  const [currency, setCurrency] = useState<Currency>('ARS')
  const [rate, setRate] = useState('')
  const [fx, setFx] = useState<FxKind>('blue')
  const [fee, setFee] = useState('')
  const [place, setPlace] = useState('')
  const [note, setNote] = useState('')
  const [date, setDate] = useState(todayISO())
  const [cat, setCat] = useState('')
  const [acc, setAcc] = useState('')
  const [usdAcc, setUsdAcc] = useState('')
  const [toAcc, setToAcc] = useState('')
  const [op, setOp] = useState('')
  const [newOp, setNewOp] = useState('')
  const [err, setErr] = useState<string | null>(null)

  const isFx = kind === 'fx_buy' || kind === 'fx_sell'
  const isTr = kind === 'transfer'
  const rateFor = (k: FxKind) => {
    const q = rates?.[k]
    return q ? str(kind === 'fx_sell' ? q.compra : q.venta) : ''
  }

  useEffect(() => {
    if (!kind) return
    setAmount('')
    setCurrency('ARS')
    setFee('')
    setPlace('')
    setNote('')
    setDate(todayISO())
    setCat('')
    setAcc('')
    setUsdAcc('')
    setToAcc('')
    if (kind === 'transfer') {
      // Lo más común: sacar plata de la billetera virtual a efectivo
      const ars = (snap?.accounts ?? []).filter((a) => a.c === 'ARS' && !a.r)
      const cash = ars.find((a) => /efectivo/i.test(a.n))
      const from = ars.filter((a) => a.i !== cash?.i).sort((a, b) => (b.b ?? 0) - (a.b ?? 0))[0]
      setAcc(from?.i ?? '')
      setToAcc(cash?.i ?? '')
    }
    setOp('')
    setNewOp('')
    setErr(null)
    setFx('blue')
    setRate(kind === 'fx_buy' || kind === 'fx_sell' ? (rates?.blue ? str(kind === 'fx_sell' ? rates.blue.compra : rates.blue.venta) : '') : '')
    if (preset) {
      setAmount(str(preset.a))
      setCat(preset.cat ?? '')
      setNote(preset.n ?? '')
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [kind, preset])

  if (!kind) return null
  const cats = (snap?.cats ?? DEFAULT_CATS).filter((c) => c.t === (kind === 'income' ? 'income' : 'expense'))
  const accounts = snap?.accounts ?? []
  const nA = parseAmount(amount)
  const nR = parseAmount(rate)
  const nF = parseAmount(fee) ?? 0

  const save = () => {
    if (!nA || nA <= 0) return setErr(isFx ? 'Poné cuántos dólares' : 'Poné el monto')
    if (isTr) {
      const from = accounts.find((a) => a.i === acc)
      const to = accounts.find((a) => a.i === toAcc)
      if (!from || !to) return setErr('Elegí de qué cuenta sale y a cuál entra')
      if (from.i === to.i) return setErr('Tienen que ser dos cuentas distintas')
      if (from.c !== to.c) return setErr('Las dos cuentas tienen que ser de la misma moneda (para dólares usá Compré/Vendí US$)')
      onSave({ id: uid(), t: Date.now(), d: date, k: 'transfer', a: nA, c: from.c, ac: from.i, acn: from.n, ta: to.i, tan: to.n, p: place.trim() || undefined, n: note.trim() || undefined })
      onClose()
      return
    }
    if (isFx && (!nR || nR <= 0)) return setErr('Poné el precio')
    const accObj = accounts.find((a) => a.i === acc)
    const usdObj = accounts.find((a) => a.i === usdAcc)
    const catObj = cats.find((c) => c.i === cat)
    const opObj = snap?.ops.find((o) => o.i === op)
    const e: PhoneEntry = {
      id: uid(),
      t: Date.now(),
      d: date,
      k: kind,
      a: nA,
      ...(isFx ? { r: nR!, x: fx, f: nF || undefined } : { c: currency, ...(currency === 'USD' && nR ? { r: nR } : {}) }),
      p: place.trim() || undefined,
      n: note.trim() || undefined,
      ...(accObj ? { ac: accObj.i, acn: accObj.n } : {}),
      ...(usdObj ? { ua: usdObj.i, uan: usdObj.n } : {}),
      ...(!isFx && catObj ? { ca: snap ? catObj.i : undefined, can: catObj.n } : {}),
      ...(isFx && op === '__new' && newOp.trim() ? { opn: newOp.trim() } : {}),
      ...(isFx && opObj ? { op: opObj.i, opn: opObj.n } : {}),
    }
    onSave(e)
    onClose()
  }

  const total = isFx && nA && nR ? nA * nR : 0

  return (
    <Modal open onClose={onClose} title={KIND_LABEL[kind]}>
      <form
        className="space-y-3"
        onSubmit={(e) => {
          e.preventDefault()
          save()
        }}
      >
        {isTr ? (
          <>
            {accounts.length === 0 ? (
              <div className="rounded-xl bg-amber-400/10 p-2.5 text-sm text-amber-200">Primero escaneá el resumen de la compu para tener tus cuentas.</div>
            ) : (
              <>
                <Input autoFocus inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="Monto" className="text-xl font-semibold" />
                <div className="grid grid-cols-[1fr_auto_1fr] items-end gap-1.5">
                  <Field label="Sale de">
                    <Select value={acc} onChange={(e) => setAcc(e.target.value)}>
                      <option value="">Elegí…</option>
                      {accounts.map((a) => (
                        <option key={a.i} value={a.i}>
                          {a.n}
                          {a.b !== undefined ? ` (${fmtMoney(a.b, a.c, { decimals: false })})` : ''}
                        </option>
                      ))}
                    </Select>
                  </Field>
                  <button
                    type="button"
                    onClick={() => {
                      setAcc(toAcc)
                      setToAcc(acc)
                    }}
                    className="mb-1 rounded-lg p-2 text-mute hover:text-ink"
                    aria-label="Invertir"
                  >
                    <ArrowLeftRight size={18} />
                  </button>
                  <Field label="Entra a">
                    <Select value={toAcc} onChange={(e) => setToAcc(e.target.value)}>
                      <option value="">Elegí…</option>
                      {accounts
                        .filter((a) => a.i !== acc && (!acc || a.c === accounts.find((x) => x.i === acc)?.c))
                        .map((a) => (
                          <option key={a.i} value={a.i}>
                            {a.n}
                            {a.b !== undefined ? ` (${fmtMoney(a.b, a.c, { decimals: false })})` : ''}
                          </option>
                        ))}
                    </Select>
                  </Field>
                </div>
                <div className="text-xs text-mute">Ej: sacaste del cajero, te cambiaron plata o pasaste a una reserva. No cuenta como gasto ni ingreso.</div>
              </>
            )}
          </>
        ) : isFx ? (
          <>
            <div className="grid grid-cols-2 gap-2">
              <Field label="Cantidad (US$)">
                <Input autoFocus inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="100" className="text-xl font-semibold" />
              </Field>
              <Field label="Precio">
                <Input inputMode="decimal" value={rate} onChange={(e) => setRate(e.target.value)} placeholder="1200" className="text-xl font-semibold" />
              </Field>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <Field label="Dólar">
                <Select
                  value={fx}
                  onChange={(e) => {
                    const k = e.target.value as FxKind
                    setFx(k)
                    const r = rateFor(k)
                    if (r) setRate(r)
                  }}
                >
                  {(Object.keys(FX_LABEL) as FxKind[]).map((k) => (
                    <option key={k} value={k}>
                      {FX_LABEL[k]}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Comisión ($)">
                <Input inputMode="decimal" value={fee} onChange={(e) => setFee(e.target.value)} placeholder="0" />
              </Field>
            </div>
            {total > 0 && (
              <div className="flex justify-between rounded-xl bg-bg p-2.5 text-sm">
                <span className="text-mute">{kind === 'fx_buy' ? 'Pagás' : 'Cobrás'}</span>
                <span className="font-semibold">{fmtMoney(kind === 'fx_buy' ? total + nF : total - nF, 'ARS', { decimals: false })}</span>
              </div>
            )}
            <Field label="Rulito (opcional)">
              <Select value={op} onChange={(e) => setOp(e.target.value)}>
                <option value="">Ninguno</option>
                {snap?.ops.map((o) => (
                  <option key={o.i} value={o.i}>
                    {o.n}
                  </option>
                ))}
                <option value="__new">+ Nuevo rulito…</option>
              </Select>
            </Field>
            {op === '__new' && <Input value={newOp} onChange={(e) => setNewOp(e.target.value)} placeholder={`Rulito ${fmtDate(todayISO()).slice(0, 5)}`} />}
          </>
        ) : (
          <>
            <div className="flex gap-2">
              <Input autoFocus inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="Monto" className="flex-1 text-xl font-semibold" />
              <Segmented
                value={currency}
                onChange={(c) => {
                  setCurrency(c)
                  setAcc('')
                }}
                options={[
                  { value: 'ARS', label: '$' },
                  { value: 'USD', label: 'US$' },
                ]}
              />
            </div>
            <div className="grid grid-cols-4 gap-1.5">
              {cats.map((c) => {
                const look = ICON_BY_NAME[c.n] ?? { icon: 'circle', color: '#64748b' }
                return (
                  <button
                    type="button"
                    key={c.i}
                    onClick={() => setCat(c.i)}
                    className={cx('flex min-w-0 flex-col items-center gap-1 rounded-xl border p-1.5 text-[11px]', cat === c.i ? 'border-accent bg-accent/10 text-ink' : 'border-line text-mute')}
                  >
                    <CatIcon name={look.icon} color={look.color} size={15} />
                    <span className="w-full truncate text-center">{c.n}</span>
                  </button>
                )
              })}
            </div>
          </>
        )}

        {accounts.length > 0 && !isTr && (
          <div className={cx('grid gap-2', isFx && 'grid-cols-2')}>
            <Field label={isFx ? (kind === 'fx_buy' ? 'Pagás desde' : 'Cobrás en') : 'Cuenta'}>
              <Select value={acc} onChange={(e) => setAcc(e.target.value)}>
                <option value="">La de siempre</option>
                {accounts
                  .filter((a) => a.c === (isFx ? 'ARS' : currency))
                  .map((a) => (
                    <option key={a.i} value={a.i}>
                      {a.n}
                    </option>
                  ))}
              </Select>
            </Field>
            {isFx && (
              <Field label={kind === 'fx_buy' ? 'Guardás en' : 'Sacás de'}>
                <Select value={usdAcc} onChange={(e) => setUsdAcc(e.target.value)}>
                  <option value="">La de siempre</option>
                  {accounts
                    .filter((a) => a.c === 'USD')
                    .map((a) => (
                      <option key={a.i} value={a.i}>
                        {a.n}
                      </option>
                    ))}
                </Select>
              </Field>
            )}
          </div>
        )}

        <div className="grid grid-cols-2 gap-2">
          <Input value={place} onChange={(e) => setPlace(e.target.value)} placeholder={isFx ? '¿Dónde? (cueva…)' : isTr ? '¿Dónde? (cajero…)' : '¿Dónde?'} />
          <Input type="date" value={date} onChange={(e) => setDate(e.target.value || todayISO())} />
        </div>
        <Input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Nota (opcional)" />
        {err && <div className="rounded-xl bg-neg/10 p-2 text-sm text-neg">{err}</div>}
        <Button type="submit" className="w-full py-3 text-base">
          Anotar
        </Button>
      </form>
    </Modal>
  )
}

/** Saldo de cada cuenta: lo que mandó la compu más lo anotado acá y todavía no pasado. */
function accountBalances(snap: Snapshot | undefined, pending: PhoneEntry[]) {
  const accs = (snap?.accounts ?? []).filter((a) => a.b !== undefined)
  const bal = new Map(accs.map((a) => [a.i, a.b ?? 0]))
  const def = (c: Currency) => accs.find((a) => a.c === c && !a.r)?.i
  const add = (id: string | undefined, v: number) => {
    if (id && bal.has(id)) bal.set(id, (bal.get(id) ?? 0) + v)
  }
  for (const e of pending) {
    if (e.k === 'transfer') {
      add(e.ac, -e.a)
      add(e.ta, e.a)
    } else if (e.k === 'expense' || e.k === 'income') {
      add(e.ac ?? def(e.c ?? 'ARS'), e.k === 'income' ? e.a : -e.a)
    } else {
      const ars = e.a * (e.r ?? 0)
      add(e.ac ?? def('ARS'), e.k === 'fx_buy' ? -(ars + (e.f ?? 0)) : ars - (e.f ?? 0))
      add(e.ua ?? def('USD'), e.k === 'fx_buy' ? e.a : -e.a)
    }
  }
  return accs.map((a) => ({ ...a, b: bal.get(a.i) ?? 0 })).filter((a) => Math.abs(a.b) > 0.004)
}

/* ---------- Pantalla del celular ---------- */
export function PhoneApp({ onFullMode }: { onFullMode: () => void }) {
  const { rates } = useRates()
  const phone = usePhone()
  const { snap, pending } = phone.state
  const [form, setForm] = useState<PhoneKind | null>(null)
  const [preset, setPreset] = useState<FormPreset | null>(null)
  const [view, setView] = useState<'home' | 'buy'>('home')
  const [sendOpen, setSendOpen] = useState(false)
  const [recvOpen, setRecvOpen] = useState(false)
  const [payload, setPayload] = useState('')

  const think = phone.state.think
  const thinkToSend = useMemo(() => think.filter((t) => t.u), [think])
  const toSend = pending.length + thinkToSend.length
  const batch = useMemo<PhoneBatch>(() => ({ v: 1, kind: 'entries', e: pending, ...(thinkToSend.length ? { th: thinkToSend } : {}) }), [pending, thinkToSend])
  const now = useNow()
  const readyBuys = think.filter((t) => readyToDecide(t, now))
  const waitingBuys = think.filter((t) => t.status === 'waiting')
  useEffect(() => {
    if (sendOpen) encodePayload(batch).then(setPayload)
  }, [sendOpen, batch])

  const onSave = (e: PhoneEntry) => {
    phone.add(e)
    if (e.k === 'income') celebrate({ kind: 'income', title: `+${fmtMoney(e.a, e.c ?? 'ARS', { decimals: false })} anotado` })
    else if (e.k === 'fx_buy') celebrate({ kind: 'income', title: `+${fmtMoney(e.a, 'USD')} a ${fmtNumber(e.r ?? 0, 0)}` })
    else if (e.k === 'transfer') celebrate({ kind: 'neutral', title: `${fmtMoney(e.a, e.c ?? 'ARS', { decimals: false })}: ${e.acn} → ${e.tan}` })
    else if (e.k === 'fx_sell') celebrate({ kind: 'win', title: `Vendiste ${fmtMoney(e.a, 'USD')} a ${fmtNumber(e.r ?? 0, 0)}`, subtitle: 'La ganancia la calcula la compu al pasarlo' })
    else celebrate({ kind: 'expense', title: `Gasto anotado: ${fmtMoney(e.a, e.c ?? 'ARS', { decimals: false })}` })
  }

  const onReceive = (obj: unknown) => {
    const m = obj as SnapshotMsg
    if (m?.kind !== 'snapshot') return alert('Ese QR no es un resumen de la compu')
    phone.setSnap(m.snap)
    setRecvOpen(false)
    celebrate({ kind: 'neutral', title: 'Resumen actualizado', subtitle: 'Ya tenés tus cuentas, categorías, rulitos y ¿Lo compro?' })
  }

  const s = snap?.s
  const accBal = useMemo(() => accountBalances(snap, pending), [snap, pending])
  const unreal = s && s.rate ? s.usd * ((rates?.mep?.compra ?? s.rate) - s.avg) : 0

  return (
    <div className="mx-auto min-h-full max-w-md px-3 pt-3 pb-28">
      <div className="mb-3 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <img src={`${import.meta.env.BASE_URL}icon.svg`} className="h-7 w-7" alt="" />
          <span className="font-extrabold">Gastulis</span>
          <span className="rounded-full bg-panel2 px-2 py-0.5 text-[10px] text-mute">celular</span>
        </div>
        <button onClick={onFullMode} className="flex items-center gap-1 text-xs text-mute hover:text-ink">
          <Laptop size={14} /> App completa
        </button>
      </div>

      {view === 'buy' ? (
        <PhoneBuy
          phone={phone}
          onBack={() => setView('home')}
          onScan={() => setRecvOpen(true)}
          openExpense={(p) => {
            setPreset(p)
            setForm('expense')
          }}
        />
      ) : (
        <>
          {/* Resumen */}
          {s ? (
            <Glow tone={s.nwArs > 0 ? 'gold' : 'none'} className="mb-3">
              <div className="bg-[radial-gradient(120%_120%_at_0%_0%,#3d2f0a_0%,#14110a_45%,#0f141b_100%)] p-4">
                <div className="flex items-center justify-between text-xs text-mute">
                  <span>Tu patrimonio</span>
                  <span>según la compu · {ago(snap!.at)}</span>
                </div>
                <div className="text-gold-shimmer text-[1.9rem] leading-tight font-extrabold">
                  <CountUp value={s.nwArs} currency="ARS" decimals={false} />
                </div>
                <div className="text-sm font-semibold text-usd">≈ {fmtMoney(s.nwUsd, 'USD')}</div>
                <div className="mt-3 grid grid-cols-3 gap-2 text-xs">
                  <div className="rounded-xl bg-black/30 p-2">
                    <div className="text-mute">Disponible</div>
                    <div className="font-semibold">{fmtMoney(s.avail, 'ARS', { decimals: false })}</div>
                  </div>
                  <div className="rounded-xl bg-black/30 p-2">
                    <div className="text-mute">Reservas</div>
                    <div className="font-semibold">{fmtMoney(s.res, 'ARS', { decimals: false })}</div>
                  </div>
                  <div className="rounded-xl bg-black/30 p-2">
                    <div className="text-mute">Dólares</div>
                    <div className="font-semibold text-usd">{fmtMoney(s.usd, 'USD', { decimals: false })}</div>
                    {s.avg > 0 && <div className={cx('text-[10px]', unreal >= 0 ? 'text-pos' : 'text-neg')}>prom. {fmtNumber(s.avg, 0)}</div>}
                  </div>
                </div>
              </div>
            </Glow>
          ) : (
            <Card className="mb-3 border-accent/40 text-sm">
              <div className="font-semibold">Conectá con tu compu</div>
              <p className="mt-1 text-mute">En la compu andá a <b>Celular → Mandar resumen</b> y escaneá el QR. Así ves tus números y anotás con tus mismas cuentas y rulitos.</p>
              <Button size="sm" className="mt-3" onClick={() => setRecvOpen(true)}>
                <ScanLine size={16} /> Escanear resumen
              </Button>
            </Card>
          )}

          {/* Cuentas */}
          {accBal.length > 0 && (
            <div className="scroll-thin -mx-1 mb-3 flex gap-2 overflow-x-auto px-1 pb-1">
              {accBal.map((a) => (
                <div key={a.i} className={cx('min-w-[96px] shrink-0 rounded-xl border bg-panel px-2.5 py-1.5', a.r ? 'border-amber-500/30' : 'border-line')}>
                  <div className="truncate text-[10px] font-semibold text-mute">{a.n}</div>
                  <div className={cx('text-sm font-bold', a.b < 0 && 'text-neg', a.c === 'USD' && a.b >= 0 && 'text-usd')}>{fmtMoney(a.b, a.c, { decimals: false })}</div>
                </div>
              ))}
            </div>
          )}

          {/* Cotizaciones */}
          <div className="mb-3 grid grid-cols-3 gap-2">
            {(['blue', 'mep', 'oficial'] as FxKind[]).map((k) => (
              <div key={k} className="rounded-xl border border-line bg-panel px-2 py-1.5">
                <div className="text-[10px] font-semibold text-mute">{FX_LABEL[k]}</div>
                <div className="text-xs">
                  {rates?.[k] ? (
                    <>
                      <span className="text-mute">C</span> <b>{fmtNumber(rates[k]!.compra, 0)}</b> <span className="text-mute">V</span> <b>{fmtNumber(rates[k]!.venta, 0)}</b>
                    </>
                  ) : (
                    '—'
                  )}
                </div>
              </div>
            ))}
          </div>

          {/* ¿Lo compro? */}
          <button
            onClick={() => {
              setView('buy')
              window.scrollTo({ top: 0 })
            }}
            className={cx(
              'mb-2.5 flex w-full items-center gap-3 rounded-2xl border p-3.5 text-left transition active:scale-[0.98]',
              readyBuys.length ? 'border-amber-400/60 bg-amber-400/10' : 'border-accent/40 bg-accent/10',
            )}
          >
            {readyBuys.length ? <Hourglass className="shrink-0 text-amber-300" size={26} /> : <HandCoins className="shrink-0 text-accent" size={26} />}
            <span className="min-w-0 flex-1">
              <span className="block font-bold">
                {readyBuys.length ? `${readyBuys[0].note || 'Una compra'}${readyBuys.length > 1 ? ` y ${readyBuys.length - 1} más` : ''}: ya pasaron 24 h` : '¿Lo compro?'}
              </span>
              <span className="block text-xs text-mute">
                {readyBuys.length ? 'Tocá para decidir con la cabeza fría' : waitingBuys.length ? `${waitingBuys.length} en Pensándolo · fijate antes si te da` : 'Antes de comprar, fijate si te da'}
              </span>
            </span>
          </button>

          {/* Botones grandes */}
          <div className="mb-4 grid grid-cols-2 gap-2.5">
            {(
              [
                ['expense', ArrowUpRight, 'bg-red-500/15 text-red-300 border-red-500/30'],
                ['income', ArrowDownLeft, 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'],
                ['fx_buy', ArrowDownCircle, 'bg-sky-500/15 text-sky-300 border-sky-500/30'],
                ['fx_sell', ArrowUpCircle, 'bg-amber-500/15 text-amber-300 border-amber-500/30'],
                ['transfer', ArrowLeftRight, 'bg-violet-500/15 text-violet-300 border-violet-500/30'],
              ] as const
            ).map(([k, Icon, cls]) => (
              <button key={k} onClick={() => setForm(k)} className={cx('flex items-center rounded-2xl border font-semibold transition active:scale-95', k === 'transfer' ? 'col-span-2 justify-center gap-2 py-3' : 'flex-col gap-1 py-4', cls)}>
                <Icon size={26} />
                {KIND_LABEL[k]}
              </button>
            ))}
          </div>

          {/* Rulitos */}
          {s && s.ops.length > 0 && (
            <Card className="mb-3">
              <SectionTitle>Rulitos abiertos</SectionTitle>
              <div className="space-y-1.5">
                {s.ops.map((o) => (
                  <div key={o.n} className="flex items-center justify-between text-sm">
                    <span>🔁 {o.n}</span>
                    <span className="text-right">
                      <span className={cx('font-semibold', o.p > 0 ? 'text-pos' : o.p < 0 ? 'text-neg' : 'text-mute')}>{fmtMoney(o.p, 'ARS', { decimals: false })}</span>
                      {o.o > 0 && <span className="ml-1 text-xs text-mute">· quedan {fmtMoney(o.o, 'USD', { decimals: false })}</span>}
                    </span>
                  </div>
                ))}
              </div>
            </Card>
          )}

          {/* Pendientes */}
          <Card>
            <SectionTitle right={pending.length > 0 && <span className="rounded-full bg-accent/15 px-2 text-xs font-bold text-accent">{pending.length}</span>}>Para pasar a la compu</SectionTitle>
            {pending.length === 0 ? (
              <Empty>Todo pasado ✅ Lo que anotes aparece acá hasta que lo pases.</Empty>
            ) : (
              <div className="divide-y divide-line">
                {[...pending].reverse().map((e) => (
                  <div key={e.id} className="flex items-center gap-2 py-2 text-sm">
                    <div className="min-w-0 flex-1">
                      <div className="truncate font-medium">
                        {KIND_LABEL[e.k]} {e.k === 'fx_buy' || e.k === 'fx_sell' ? `${fmtMoney(e.a, 'USD', { decimals: false })} a ${fmtNumber(e.r ?? 0, 0)}` : fmtMoney(e.a, e.c ?? 'ARS', { decimals: false })}
                        {e.k === 'transfer' && <span className="font-normal text-mute"> · {e.acn} → {e.tan}</span>}
                      </div>
                      <div className="truncate text-xs text-mute">{[fmtDate(e.d), e.can, e.opn && `🔁 ${e.opn}`, e.p, e.n].filter(Boolean).join(' · ')}</div>
                    </div>
                    <button onClick={() => confirm('¿Borrar este pendiente?') && phone.remove(e.id)} className="p-2 text-mute hover:text-neg" aria-label="Borrar">
                      <Trash2 size={16} />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </Card>

          {snap && (
            <button onClick={() => setRecvOpen(true)} className="mx-auto mt-3 flex items-center gap-1 text-xs text-mute">
              <RefreshCw size={12} /> Actualizar resumen de la compu
            </button>
          )}
        </>
      )}

      {/* Barra inferior */}
      <div className="pb-safe fixed inset-x-0 bottom-0 z-40 border-t border-line bg-panel/95 p-3 backdrop-blur">
        <div className="mx-auto max-w-md">
          <Button className="w-full py-3 text-base" disabled={!toSend} onClick={() => setSendOpen(true)}>
            <QrCode size={20} /> Pasar a la compu {toSend > 0 && `(${toSend})`}
          </Button>
        </div>
      </div>

      <PhoneForm
        kind={form}
        preset={preset}
        snap={snap}
        rates={rates}
        onClose={() => {
          setForm(null)
          setPreset(null)
        }}
        onSave={(e) => {
          onSave(e)
          preset?.done(e)
        }}
      />

      <Modal open={sendOpen} onClose={() => setSendOpen(false)} title="Pasar a la compu">
        {payload ? (
          <div className="space-y-4">
            <QrShow payload={payload} caption={`En la compu: Celular → Recibir del celular, y mostrale este QR a la cámara. (${pending.length} movimientos${thinkToSend.length ? `, ${thinkToSend.length} de ¿Lo compro?` : ''})`} />
            <Button
              className="w-full"
              onClick={() => {
                if (!confirm('¿La compu ya mostró que recibió los movimientos?')) return
                phone.clear()
                setSendOpen(false)
                celebrate({ kind: 'win', title: '¡Pasado a la compu!', subtitle: 'Pendientes vacíos' })
              }}
            >
              <Check size={18} /> Listo, ya lo pasé
            </Button>
          </div>
        ) : (
          <div className="py-10 text-center text-mute">Armando el código…</div>
        )}
      </Modal>

      <Modal open={recvOpen} onClose={() => setRecvOpen(false)} title="Escanear resumen de la compu">
        {recvOpen && <Receiver onPayload={onReceive} />}
      </Modal>
    </div>
  )
}

/* ---------- ¿Lo compro? en el celular ---------- */
function PhoneBuy({
  phone,
  onBack,
  onScan,
  openExpense,
}: {
  phone: ReturnType<typeof usePhone>
  onBack: () => void
  onScan: () => void
  openExpense: (p: FormPreset) => void
}) {
  const { snap, pending, think } = phone.state
  const today = todayISO()
  const [deciding, setDeciding] = useState<ThinkItem | null>(null)
  const numbers = useMemo(() => phoneBuyNumbers(snap, pending, today), [snap, pending, today])
  const b = snap?.b
  const holdAmount = b?.h ?? BUY_DEFAULTS.holdAmount
  const judge = useMemo(() => (input: PurchaseInput) => judgePurchase(numbers!, input, { yellowPct: b?.y, holdAmount }), [numbers, b?.y, holdAmount])
  const cats: BuyCat[] = useMemo(
    () =>
      (snap?.cats ?? [])
        .filter((c) => c.t === 'expense')
        .map((c) => ({ id: c.i, name: c.n, ...ICON_BY_NAME[c.n], frequent: !!numbers?.cats.find((x) => x.categoryId === c.i)?.frequent })),
    [snap, numbers],
  )
  const catName = (id?: string) => cats.find((c) => c.id === id)?.name
  const newItem = (what: BuyWhat, status: ThinkItem['status'], txId?: string) => ({
    id: uid(),
    createdAt: Date.now(),
    ...what,
    cn: catName(what.categoryId),
    status,
    ...(status === 'waiting' ? {} : { decidedAt: Date.now() }),
    ...(txId ? { txId } : {}),
  })

  return (
    <div className="space-y-3">
      <div className="flex items-center gap-2">
        <button onClick={onBack} className="rounded-lg p-1.5 text-mute hover:bg-panel2 hover:text-ink" aria-label="Volver">
          <ArrowLeft size={20} />
        </button>
        <h1 className="text-xl font-bold">¿Lo compro?</h1>
      </div>

      {!numbers ? (
        <Card className="border-accent/40 text-sm">
          <div className="font-semibold">Falta el resumen de la compu</div>
          <p className="mt-1 text-mute">
            Para saber si te da, el celular necesita tus números del mes. En la compu andá a <b>Celular → Mandar resumen</b> y escaneá el QR.
          </p>
          <Button size="sm" className="mt-3" onClick={onScan}>
            <ScanLine size={16} /> Escanear resumen
          </Button>
        </Card>
      ) : (
        <BuyFlow
          cats={cats}
          judge={judge}
          holdAmount={holdAmount}
          deciding={deciding}
          onDone={() => setDeciding(null)}
          extra={
            <div className={cx('rounded-xl px-3 py-2 text-[11px]', numbers.stale ? 'bg-amber-400/10 text-amber-200' : 'bg-bg text-mute')}>
              {numbers.stale
                ? '⚠️ El resumen es del mes pasado: actualizalo desde la compu para que los números sean exactos.'
                : `Números de la compu (${ago(snap!.at)})${pending.length ? ` más ${pending.length} anotado${pending.length > 1 ? 's' : ''} acá` : ''}.`}
            </div>
          }
          onBuy={(what, item, saved) =>
            openExpense({
              a: what.amount,
              cat: what.categoryId,
              n: [what.note, what.installments > 1 ? `(${what.installments} cuotas)` : ''].filter(Boolean).join(' ') || undefined,
              done: (e) => {
                const txId = `ph_${e.id}`
                if (item) phone.decideThink(item.id, 'bought', txId)
                else phone.addThink(newItem(what, 'bought', txId))
                saved(txId)
              },
            })
          }
          onSkip={(what, item) => {
            if (item) phone.decideThink(item.id, 'skipped')
            else phone.addThink(newItem(what, 'skipped'))
            celebrateSkip(what.amount)
          }}
          onThink={(what) => {
            phone.addThink(newItem(what, 'waiting'))
            celebrate({ kind: 'neutral', title: 'Mandado a Pensándolo', subtitle: 'En 24 h te dejo decidir' })
          }}
        />
      )}

      <ThinkLists
        items={think}
        cats={cats}
        holdAmount={holdAmount}
        onDecide={(t) => {
          setDeciding(t)
          window.scrollTo({ top: 0, behavior: 'smooth' })
        }}
        onSkip={(t) => {
          phone.decideThink(t.id, 'skipped')
          celebrateSkip(t.amount)
        }}
        onDelete={phone.deleteThink}
      />
    </div>
  )
}
