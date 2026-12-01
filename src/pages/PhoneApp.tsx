import { ArrowDownCircle, ArrowDownLeft, ArrowUpCircle, ArrowUpRight, Check, Laptop, QrCode, RefreshCw, ScanLine, Trash2 } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { CountUp, Glow, celebrate } from '../components/fx'
import { CatIcon } from '../components/icons'
import { QrShow, Receiver } from '../components/qr'
import { Button, Card, Empty, Field, Input, Modal, SectionTitle, Segmented, Select, cx } from '../components/ui'
import { fmtDate, fmtMoney, fmtNumber, parseAmount, todayISO } from '../lib/format'
import { usePhone } from '../lib/phone'
import { useRates, type Rates } from '../lib/rates'
import { seedData, uid } from '../lib/seed'
import { encodePayload, type PhoneBatch, type PhoneEntry, type PhoneKind, type Snapshot, type SnapshotMsg } from '../lib/sync'
import { FX_LABEL, type Currency, type FxKind } from '../lib/types'

const KIND_LABEL: Record<PhoneKind, string> = { expense: 'Gasto', income: 'Ingreso', fx_buy: 'Compré US$', fx_sell: 'Vendí US$' }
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
function PhoneForm({ kind, snap, rates, onClose, onSave }: { kind: PhoneKind | null; snap?: Snapshot; rates: Rates | null; onClose: () => void; onSave: (e: PhoneEntry) => void }) {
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
  const [op, setOp] = useState('')
  const [newOp, setNewOp] = useState('')
  const [err, setErr] = useState<string | null>(null)

  const isFx = kind === 'fx_buy' || kind === 'fx_sell'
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
    setOp('')
    setNewOp('')
    setErr(null)
    setFx('blue')
    setRate(kind === 'fx_buy' || kind === 'fx_sell' ? (rates?.blue ? str(kind === 'fx_sell' ? rates.blue.compra : rates.blue.venta) : '') : '')
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [kind])

  if (!kind) return null
  const cats = (snap?.cats ?? DEFAULT_CATS).filter((c) => c.t === (kind === 'income' ? 'income' : 'expense'))
  const accounts = snap?.accounts ?? []
  const nA = parseAmount(amount)
  const nR = parseAmount(rate)
  const nF = parseAmount(fee) ?? 0

  const save = () => {
    if (!nA || nA <= 0) return setErr(isFx ? 'Poné cuántos dólares' : 'Poné el monto')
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
        {isFx ? (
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

        {accounts.length > 0 && (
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
          <Input value={place} onChange={(e) => setPlace(e.target.value)} placeholder={isFx ? '¿Dónde? (cueva…)' : '¿Dónde?'} />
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

/* ---------- Pantalla del celular ---------- */
export function PhoneApp({ onFullMode }: { onFullMode: () => void }) {
  const { rates } = useRates()
  const phone = usePhone()
  const { snap, pending } = phone.state
  const [form, setForm] = useState<PhoneKind | null>(null)
  const [sendOpen, setSendOpen] = useState(false)
  const [recvOpen, setRecvOpen] = useState(false)
  const [payload, setPayload] = useState('')

  const batch = useMemo<PhoneBatch>(() => ({ v: 1, kind: 'entries', e: pending }), [pending])
  useEffect(() => {
    if (sendOpen) encodePayload(batch).then(setPayload)
  }, [sendOpen, batch])

  const onSave = (e: PhoneEntry) => {
    phone.add(e)
    if (e.k === 'income') celebrate({ kind: 'income', title: `+${fmtMoney(e.a, e.c ?? 'ARS', { decimals: false })} anotado` })
    else if (e.k === 'fx_buy') celebrate({ kind: 'income', title: `+${fmtMoney(e.a, 'USD')} a ${fmtNumber(e.r ?? 0, 0)}` })
    else if (e.k === 'fx_sell') celebrate({ kind: 'win', title: `Vendiste ${fmtMoney(e.a, 'USD')} a ${fmtNumber(e.r ?? 0, 0)}`, subtitle: 'La ganancia la calcula la compu al pasarlo' })
    else celebrate({ kind: 'expense', title: `Gasto anotado: ${fmtMoney(e.a, e.c ?? 'ARS', { decimals: false })}` })
  }

  const onReceive = (obj: unknown) => {
    const m = obj as SnapshotMsg
    if (m?.kind !== 'snapshot') return alert('Ese QR no es un resumen de la compu')
    phone.setSnap(m.snap)
    setRecvOpen(false)
    celebrate({ kind: 'neutral', title: 'Resumen actualizado', subtitle: 'Ya tenés tus cuentas, categorías y rulitos' })
  }

  const s = snap?.s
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

      {/* Botones grandes */}
      <div className="mb-4 grid grid-cols-2 gap-2.5">
        {(
          [
            ['expense', ArrowUpRight, 'bg-red-500/15 text-red-300 border-red-500/30'],
            ['income', ArrowDownLeft, 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'],
            ['fx_buy', ArrowDownCircle, 'bg-sky-500/15 text-sky-300 border-sky-500/30'],
            ['fx_sell', ArrowUpCircle, 'bg-amber-500/15 text-amber-300 border-amber-500/30'],
          ] as const
        ).map(([k, Icon, cls]) => (
          <button key={k} onClick={() => setForm(k)} className={cx('flex flex-col items-center gap-1 rounded-2xl border py-4 font-semibold transition active:scale-95', cls)}>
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

      {/* Barra inferior */}
      <div className="pb-safe fixed inset-x-0 bottom-0 z-40 border-t border-line bg-panel/95 p-3 backdrop-blur">
        <div className="mx-auto max-w-md">
          <Button className="w-full py-3 text-base" disabled={!pending.length} onClick={() => setSendOpen(true)}>
            <QrCode size={20} /> Pasar a la compu {pending.length > 0 && `(${pending.length})`}
          </Button>
        </div>
      </div>

      <PhoneForm kind={form} snap={snap} rates={rates} onClose={() => setForm(null)} onSave={onSave} />

      <Modal open={sendOpen} onClose={() => setSendOpen(false)} title="Pasar a la compu">
        {payload ? (
          <div className="space-y-4">
            <QrShow payload={payload} caption={`En la compu: Celular → Recibir del celular, y mostrale este QR a la cámara. (${pending.length} movimientos)`} />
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
