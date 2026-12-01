import { useCallback, useEffect, useState } from 'react'
import type { PhoneEntry, Snapshot } from './sync'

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
}

function load(): PhoneState {
  try {
    const s = JSON.parse(localStorage.getItem(PHONE_KEY) ?? 'null')
    if (s && Array.isArray(s.pending)) return s
  } catch {
    /* vacío */
  }
  return { pending: [] }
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
    clear: () => setState((s) => ({ ...s, pending: [] })),
    setSnap: (snap: Snapshot) => setState((s) => ({ ...s, snap })),
  }
}
