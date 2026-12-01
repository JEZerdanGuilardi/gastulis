import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { fmtMoney } from '../lib/format'
import type { Currency } from '../lib/types'
import { cx } from './ui'

/* ---------- Número que cuenta hasta el valor ---------- */
export function CountUp({ value, currency, className, decimals = true }: { value: number; currency: Currency; className?: string; decimals?: boolean }) {
  const [shown, setShown] = useState(value)
  const from = useRef(value)
  const first = useRef(true)
  useEffect(() => {
    const start = first.current ? 0 : from.current
    first.current = false
    const t0 = performance.now()
    const dur = 900
    let raf = 0
    const step = (now: number) => {
      const p = Math.min(1, (now - t0) / dur)
      const e = 1 - Math.pow(1 - p, 3)
      setShown(start + (value - start) * e)
      if (p < 1) raf = requestAnimationFrame(step)
      else from.current = value
    }
    raf = requestAnimationFrame(step)
    return () => cancelAnimationFrame(raf)
  }, [value])
  return <span className={className}>{fmtMoney(shown, currency, { decimals })}</span>
}

/* ---------- Lluvia de partículas ---------- */
const WIN = ['💵', '💰', '🪙', '💸', '💵', '🤑']
const LOSS = ['📉', '💸', '🔻', '😬']

export function Particles({ kind, count = 28, area = 'screen' }: { kind: 'win' | 'loss'; count?: number; area?: 'screen' | 'box' }) {
  const items = useMemo(
    () =>
      Array.from({ length: count }, (_, i) => {
        const set = kind === 'win' ? WIN : LOSS
        return {
          id: i,
          ch: set[i % set.length],
          left: Math.random() * 100,
          size: 18 + Math.random() * 22,
          delay: Math.random() * 0.9,
          dur: 1.8 + Math.random() * 1.6,
          drift: (Math.random() - 0.5) * 160,
          spin: (Math.random() - 0.5) * 720,
        }
      }),
    [kind, count],
  )
  return (
    <div className={cx('pointer-events-none overflow-hidden', area === 'screen' ? 'fixed inset-0 z-[60]' : 'absolute inset-0')} aria-hidden>
      {items.map((p) => (
        <span
          key={p.id}
          className="anim-fall absolute top-0"
          style={
            {
              left: `${p.left}%`,
              fontSize: p.size,
              '--delay': `${p.delay}s`,
              '--dur': `${p.dur}s`,
              '--drift': `${p.drift}px`,
              '--spin': `${p.spin}deg`,
              opacity: 0,
            } as CSSProperties
          }
        >
          {p.ch}
        </span>
      ))}
    </div>
  )
}

/** Monedas flotando suavemente dentro de una tarjeta (estado "vas bien"). */
export function FloatingCoins({ n = 5 }: { n?: number }) {
  const items = useMemo(() => Array.from({ length: n }, (_, i) => ({ i, left: 8 + Math.random() * 84, top: 10 + Math.random() * 70, d: Math.random() * 3, s: 14 + Math.random() * 12 })), [n])
  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden opacity-30" aria-hidden>
      {items.map((c) => (
        <span key={c.i} className="anim-float absolute" style={{ left: `${c.left}%`, top: `${c.top}%`, fontSize: c.s, animationDelay: `${c.d}s` }}>
          {c.i % 2 ? '🪙' : '💵'}
        </span>
      ))}
    </div>
  )
}

/* ---------- Celebraciones globales ---------- */
export type CelebrateKind = 'win' | 'loss' | 'income' | 'expense' | 'neutral'
export interface Celebration {
  kind: CelebrateKind
  title: string
  subtitle?: string
}

type Listener = (c: Celebration) => void
const listeners = new Set<Listener>()
export function celebrate(c: Celebration) {
  listeners.forEach((l) => l(c))
}

const EMOJI: Record<CelebrateKind, string> = { win: '🤑', loss: '📉', income: '💰', expense: '💸', neutral: '✅' }

export function CelebrationLayer() {
  const [cur, setCur] = useState<(Celebration & { key: number }) | null>(null)
  useEffect(() => {
    const l: Listener = (c) => setCur({ ...c, key: Date.now() })
    listeners.add(l)
    return () => {
      listeners.delete(l)
    }
  }, [])
  useEffect(() => {
    if (!cur) return
    const id = setTimeout(() => setCur(null), cur.kind === 'win' || cur.kind === 'loss' ? 3200 : 1900)
    return () => clearTimeout(id)
  }, [cur])
  if (!cur) return null
  const big = cur.kind === 'win' || cur.kind === 'loss'
  return (
    <div key={cur.key} onClick={() => setCur(null)}>
      {cur.kind === 'win' && <Particles kind="win" count={40} />}
      {cur.kind === 'income' && <Particles kind="win" count={14} />}
      {cur.kind === 'loss' && (
        <>
          <div className="vignette-red pointer-events-none fixed inset-0 z-[59]" />
          <Particles kind="loss" count={18} />
        </>
      )}
      <div className="pointer-events-none fixed inset-x-0 top-6 z-[61] flex justify-center px-4">
        <div
          className={cx(
            'anim-pop pointer-events-auto flex items-center gap-3 rounded-2xl border px-5 py-3 shadow-2xl backdrop-blur',
            cur.kind === 'win' && 'border-amber-300/60 bg-amber-950/80',
            cur.kind === 'income' && 'border-emerald-400/50 bg-emerald-950/80',
            cur.kind === 'loss' && 'anim-shake border-red-400/60 bg-red-950/85',
            (cur.kind === 'expense' || cur.kind === 'neutral') && 'border-line bg-panel/90',
          )}
        >
          <span className={cx(big ? 'text-4xl' : 'text-2xl')}>{EMOJI[cur.kind]}</span>
          <div>
            <div className={cx('font-bold', big && 'text-lg', cur.kind === 'win' && 'text-gold-shimmer', cur.kind === 'loss' && 'text-red-300')}>{cur.title}</div>
            {cur.subtitle && <div className="text-xs text-mute">{cur.subtitle}</div>}
          </div>
        </div>
      </div>
    </div>
  )
}

/* ---------- Niveles de patrimonio (en USD) ---------- */
export const LEVELS = [
  { min: 0, name: 'Arrancando', emoji: '🌱' },
  { min: 1000, name: 'Ahorrista', emoji: '🐷' },
  { min: 5000, name: 'Colchón firme', emoji: '🛏️' },
  { min: 15000, name: 'Inversor', emoji: '📈' },
  { min: 50000, name: 'Capo de las finanzas', emoji: '😎' },
  { min: 100000, name: 'Magnate', emoji: '👑' },
]

export function levelFor(usd: number) {
  let i = 0
  for (let k = 0; k < LEVELS.length; k++) if (usd >= LEVELS[k].min) i = k
  const cur = LEVELS[i]
  const next = LEVELS[i + 1]
  const pct = next ? ((usd - cur.min) / (next.min - cur.min)) * 100 : 100
  return { ...cur, index: i, next, pct: Math.max(0, Math.min(100, pct)) }
}

export function Glow({ tone, children, className }: { tone: 'gold' | 'red' | 'none'; children: ReactNode; className?: string }) {
  return <div className={cx('relative overflow-hidden rounded-3xl', tone === 'gold' && 'glow-gold', tone === 'red' && 'glow-red', className)}>{children}</div>
}
