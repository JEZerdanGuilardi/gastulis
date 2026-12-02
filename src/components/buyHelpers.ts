import { useEffect, useState } from 'react'
import { fmtMoney } from '../lib/format'
import { celebrate } from './fx'

/** Hora actual que se refresca sola (para cuentas regresivas). */
export function useNow(everyMs = 30_000) {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), everyMs)
    return () => clearInterval(t)
  }, [everyMs])
  return now
}

export const celebrateSkip = (amount: number) =>
  celebrate({ kind: 'win', title: `Te ahorraste ${fmtMoney(amount, 'ARS', { decimals: false })}`, subtitle: 'Lo pensaste y no lo compraste 💪' })
