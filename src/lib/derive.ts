import { useMemo } from 'react'
import { balances, usdPosition } from './calc'
import { valuationRate, type Rates } from './rates'
import type { Data } from './types'

/** Números derivados que usan casi todas las pantallas. */
export function useDerived(data: Data, rates: Rates | null) {
  return useMemo(() => {
    const bal = balances(data)
    const pos = usdPosition(data)
    const rate = valuationRate(rates, data.settings)
    const active = data.accounts.filter((a) => !a.archived)
    let availableArs = 0
    let availableUsd = 0
    let reservesArs = 0
    let reservesUsd = 0
    for (const a of active) {
      const v = bal[a.id] ?? 0
      if (a.isReserve) {
        if (a.currency === 'USD') reservesUsd += v
        else reservesArs += v
      } else if (a.currency === 'USD') availableUsd += v
      else availableArs += v
    }
    // Cuentas archivadas con saldo igual suman al patrimonio
    let archivedArs = 0
    let archivedUsd = 0
    for (const a of data.accounts.filter((x) => x.archived)) {
      if (a.currency === 'USD') archivedUsd += bal[a.id] ?? 0
      else archivedArs += bal[a.id] ?? 0
    }
    const totalArsOnly = availableArs + reservesArs + archivedArs
    const totalUsdOnly = availableUsd + reservesUsd + archivedUsd
    const netWorthArs = totalArsOnly + totalUsdOnly * rate
    const netWorthUsd = rate > 0 ? netWorthArs / rate : 0
    const usdValueNow = pos.holding * rate
    const unrealized = rate > 0 ? usdValueNow - pos.invested : 0
    return {
      bal,
      pos,
      rate,
      availableArs,
      availableUsd,
      reservesArs,
      reservesUsd,
      totalArsOnly,
      totalUsdOnly,
      netWorthArs,
      netWorthUsd,
      usdValueNow,
      unrealized,
    }
  }, [data, rates])
}
