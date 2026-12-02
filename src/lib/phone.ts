import { useCallback, useEffect, useState } from 'react'
import { mergeThinkFromPc, type PhoneEntry, type PhoneThink, type Snapshot } from './sync'

/* ---------- Modo del dispositivo ---------- */
export type Device = 'pc' | 'phone'
const DEVICE_KEY = 'gastulis:device'

export function useDevice(): [Device, (d: Device) => void] {
  const [dev, setDev] = useState<Device>(() => {
    const saved = localStorage.getItem(DEVICE_KEY) as Device | null
    if (saved === 'pc' || saved === 'phone') return saved
    // Solo pantallas táctiles chicas arrancan en modo celular (una ventana angosta en la compu no)
    return window.matchMedia('(pointer: coarse)').matches && window.innerWidth < 768 ? 'phone' : 'pc'
  })
  const set = useCallback((d: Device) => {
    localStorage.setItem(DEVICE_KEY, d)
    setDev(d)
    window.scrollTo({ top: 0 })
  }, [])
  return [dev, set]
}

/* ---------- Datos del celular ---------- */
const PHONE_KEY = 'gastulis:phone'

export interface PhoneState {
  snap?: Snapshot
  pending: PhoneEntry[]
  /** Pensándolo en el celular */
  think: PhoneThink[]
}

function load(): PhoneState {
  try {
    const s = JSON.parse(localStorage.getItem(PHONE_KEY) ?? 'null')
    if (s && Array.isArray(s.pending)) return { ...s, think: Array.isArray(s.think) ? s.think : [] }
  } catch {
    /* vacío */
  }
  return { pending: [], think: [] }
}

export function usePhone() {
  const [state, setState] = useState<PhoneState>(load)
  useEffect(() => {
    localStorage.setItem(PHONE_KEY, JSON.stringify(state))
  }, [state])
  return {
    state,
    add: (e: PhoneEntry) => setState((s) => ({ ...s, pending: [...s.pending, e] })),
    remove: (id: string) => setState((s) => ({ ...s, pending: s.pending.filter((e) => e.id !== id) })),
    /** Ya se pasó a la compu: vacía pendientes y marca Pensándolo como pasado */
    clear: () => setState((s) => ({ ...s, pending: [], think: s.think.map(({ u: _u, ...t }) => t) })),
    setSnap: (snap: Snapshot) => setState((s) => ({ ...s, snap, think: mergeThinkFromPc(s.think, snap.b?.th ?? []) })),
    addThink: (t: PhoneThink) => setState((s) => ({ ...s, think: [...s.think, { ...t, u: 1 }] })),
    decideThink: (id: string, status: 'bought' | 'skipped', txId?: string) =>
      setState((s) => ({ ...s, think: s.think.map((t) => (t.id === id ? { ...t, status, txId, decidedAt: Date.now(), u: 1 as const } : t)) })),
    deleteThink: (id: string) => setState((s) => ({ ...s, think: s.think.filter((t) => t.id !== id) })),
  }
}
