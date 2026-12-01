import { X } from 'lucide-react'
import { useEffect, type ReactNode, type ButtonHTMLAttributes, type InputHTMLAttributes, type SelectHTMLAttributes } from 'react'

export function cx(...c: (string | false | null | undefined)[]) {
  return c.filter(Boolean).join(' ')
}

export function Card({ children, className, onClick }: { children: ReactNode; className?: string; onClick?: () => void }) {
  return (
    <div
      onClick={onClick}
      className={cx('rounded-2xl border border-line bg-panel p-3.5 md:p-4', onClick && 'cursor-pointer transition hover:border-accent/50', className)}
    >
      {children}
    </div>
  )
}

export function SectionTitle({ children, right }: { children: ReactNode; right?: ReactNode }) {
  return (
    <div className="mb-2 flex items-center justify-between">
      <h2 className="text-sm font-semibold tracking-wide text-mute uppercase">{children}</h2>
      {right}
    </div>
  )
}

export function Stat({ label, value, sub, tone }: { label: string; value: ReactNode; sub?: ReactNode; tone?: 'pos' | 'neg' | 'usd' }) {
  return (
    <div>
      <div className="text-xs text-mute">{label}</div>
      <div className={cx('text-base font-semibold md:text-lg', tone === 'pos' && 'text-pos', tone === 'neg' && 'text-neg', tone === 'usd' && 'text-usd')}>
        {value}
      </div>
      {sub && <div className="text-xs text-mute">{sub}</div>}
    </div>
  )
}

type BtnProps = ButtonHTMLAttributes<HTMLButtonElement> & { variant?: 'primary' | 'ghost' | 'danger' | 'soft'; size?: 'sm' | 'md' }
export function Button({ variant = 'primary', size = 'md', className, ...p }: BtnProps) {
  return (
    <button
      {...p}
      className={cx(
        'inline-flex items-center justify-center gap-2 rounded-xl font-medium transition disabled:cursor-not-allowed disabled:opacity-40',
        size === 'sm' ? 'px-3 py-1.5 text-sm' : 'px-4 py-2.5',
        variant === 'primary' && 'bg-accent text-bg hover:brightness-110',
        variant === 'soft' && 'bg-panel2 text-ink hover:bg-line',
        variant === 'ghost' && 'text-mute hover:bg-panel2 hover:text-ink',
        variant === 'danger' && 'bg-neg/15 text-neg hover:bg-neg/25',
        className,
      )}
    />
  )
}

export function Field({ label, children, hint, error }: { label: string; children: ReactNode; hint?: ReactNode; error?: string | null }) {
  return (
    <label className="block min-w-0">
      <span className="mb-1 block truncate text-xs font-medium text-mute">{label}</span>
      {children}
      {error ? <span className="mt-1 block text-xs text-neg">{error}</span> : hint ? <span className="mt-1 block text-xs text-mute">{hint}</span> : null}
    </label>
  )
}

const inputCls = 'w-full min-w-0 rounded-xl border border-line bg-bg px-3 py-2.5 text-ink outline-none placeholder:text-mute/60 focus:border-accent'

export function Input(p: InputHTMLAttributes<HTMLInputElement>) {
  return <input {...p} className={cx(inputCls, p.className)} />
}

export function Select({ children, ...p }: SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select {...p} className={cx(inputCls, 'appearance-none', p.className)}>
      {children}
    </select>
  )
}

export function Segmented<T extends string>({
  value,
  onChange,
  options,
  className,
}: {
  value: T
  onChange: (v: T) => void
  options: { value: T; label: ReactNode }[]
  className?: string
}) {
  return (
    <div className={cx('scroll-thin flex gap-1 overflow-x-auto rounded-xl bg-bg p-1', className)}>
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          onClick={() => onChange(o.value)}
          className={cx(
            'shrink-0 flex-1 rounded-lg px-2.5 py-1.5 text-[13px] whitespace-nowrap transition md:px-3 md:text-sm',
            value === o.value ? 'bg-panel2 font-semibold text-ink shadow' : 'text-mute hover:text-ink',
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  )
}

export function Modal({ open, onClose, title, children, wide }: { open: boolean; onClose: () => void; title: ReactNode; children: ReactNode; wide?: boolean }) {
  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    document.body.style.overflow = 'hidden'
    return () => {
      window.removeEventListener('keydown', onKey)
      document.body.style.overflow = ''
    }
  }, [open, onClose])
  if (!open) return null
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 backdrop-blur-sm md:items-center" onMouseDown={onClose}>
      <div
        onMouseDown={(e) => e.stopPropagation()}
        className={cx(
          'scroll-thin pb-safe max-h-[92vh] w-full overflow-y-auto rounded-t-3xl border border-line bg-panel md:rounded-3xl',
          wide ? 'md:max-w-2xl' : 'md:max-w-lg',
        )}
      >
        <div className="sticky top-0 z-10 flex items-center justify-between border-b border-line bg-panel px-5 py-3">
          <h3 className="text-lg font-semibold">{title}</h3>
          <button onClick={onClose} className="rounded-lg p-1.5 text-mute hover:bg-panel2 hover:text-ink" aria-label="Cerrar">
            <X size={20} />
          </button>
        </div>
        <div className="p-4 md:p-5">{children}</div>
      </div>
    </div>
  )
}

export function Empty({ children }: { children: ReactNode }) {
  return <div className="rounded-2xl border border-dashed border-line p-6 text-center text-sm text-mute">{children}</div>
}

export function Progress({ pct, tone }: { pct: number; tone?: 'neg' | 'warn' | 'pos' }) {
  const color = tone === 'neg' ? 'bg-neg' : tone === 'warn' ? 'bg-amber-400' : 'bg-accent'
  return (
    <div className="h-2 w-full overflow-hidden rounded-full bg-bg">
      <div className={cx('h-full rounded-full transition-all', color)} style={{ width: `${Math.max(0, Math.min(100, pct))}%` }} />
    </div>
  )
}

export function PageHeader({ title, right }: { title: string; right?: ReactNode }) {
  return (
    <div className="mb-4 flex items-center justify-between gap-2">
      <h1 className="text-xl font-bold md:text-2xl">{title}</h1>
      {right}
    </div>
  )
}
