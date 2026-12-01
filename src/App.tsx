import { BarChart3, DollarSign, Home as HomeIcon, List, MoreHorizontal, PiggyBank, Plus, Settings as SettingsIcon } from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import { AddSheet, type SheetInit } from './components/AddSheet'
import { CelebrationLayer } from './components/fx'
import { cx } from './components/ui'
import { useRates } from './lib/rates'
import type { Account } from './lib/types'
import { Dollars } from './pages/Dollars'
import { Home, type Page } from './pages/Home'
import { Movements } from './pages/Movements'
import { Reports } from './pages/Reports'
import { Reserves } from './pages/Reserves'
import { AccountEditor, Settings } from './pages/Settings'

const NAV: { id: Page; label: string; icon: typeof HomeIcon }[] = [
  { id: 'home', label: 'Inicio', icon: HomeIcon },
  { id: 'movs', label: 'Movimientos', icon: List },
  { id: 'usd', label: 'Dólares', icon: DollarSign },
  { id: 'reserves', label: 'Reservas', icon: PiggyBank },
  { id: 'reports', label: 'Informes', icon: BarChart3 },
  { id: 'settings', label: 'Ajustes', icon: SettingsIcon },
]

const readPage = (): Page => {
  const h = location.hash.slice(1) as Page
  return NAV.some((n) => n.id === h) ? h : 'home'
}

export default function App() {
  const { rates, updated } = useRates()
  const [page, setPage] = useState<Page>(readPage)
  const [sheet, setSheet] = useState<SheetInit | null>(null)
  const [account, setAccount] = useState<Partial<Account> | null>(null)
  const [more, setMore] = useState(false)

  useEffect(() => {
    const on = () => setPage(readPage())
    window.addEventListener('hashchange', on)
    return () => window.removeEventListener('hashchange', on)
  }, [])

  const go = useCallback((p: Page) => {
    location.hash = p
    setPage(p)
    setMore(false)
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }, [])
  const openSheet = useCallback((i: SheetInit) => setSheet(i), [])
  const closeSheet = useCallback(() => setSheet(null), [])

  return (
    <div className="min-h-full md:flex">
      {/* Lateral escritorio */}
      <aside className="sticky top-0 hidden h-screen w-60 shrink-0 flex-col border-r border-line bg-panel/50 p-4 md:flex">
        <div className="mb-6 flex items-center gap-2 px-2">
          <img src="/icon.svg" className="h-9 w-9" alt="" />
          <span className="text-xl font-extrabold tracking-tight">Gastulis</span>
        </div>
        <button onClick={() => openSheet({})} className="mb-5 flex items-center justify-center gap-2 rounded-xl bg-accent py-3 font-semibold text-bg shadow-lg shadow-accent/20 transition hover:brightness-110">
          <Plus size={20} /> Cargar
        </button>
        <nav className="space-y-1">
          {NAV.map((n) => (
            <button
              key={n.id}
              onClick={() => go(n.id)}
              className={cx('flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-sm transition', page === n.id ? 'bg-panel2 font-semibold text-ink' : 'text-mute hover:bg-panel2/60 hover:text-ink')}
            >
              <n.icon size={18} className={page === n.id ? 'text-accent' : ''} /> {n.label}
            </button>
          ))}
        </nav>
        <div className="mt-auto px-2 text-[11px] text-mute">Datos guardados en este navegador</div>
      </aside>

      <main className="mx-auto w-full max-w-5xl px-4 pt-5 pb-28 md:px-8 md:pt-8 md:pb-10">
        <div className="mb-4 flex items-center gap-2 md:hidden">
          <img src="/icon.svg" className="h-8 w-8" alt="" />
          <span className="text-lg font-extrabold">Gastulis</span>
        </div>
        <div key={page} className="anim-fade-up">
          {page === 'home' && <Home rates={rates} ratesUpdated={updated} openSheet={openSheet} go={go} />}
          {page === 'movs' && <Movements rates={rates} openSheet={openSheet} />}
          {page === 'usd' && <Dollars rates={rates} openSheet={openSheet} />}
          {page === 'reserves' && <Reserves rates={rates} openSheet={openSheet} onNewReserve={() => setAccount({ isReserve: true, color: '#f59e0b', kind: 'other' })} />}
          {page === 'reports' && <Reports rates={rates} />}
          {page === 'settings' && <Settings rates={rates} editAccount={setAccount} />}
        </div>
      </main>

      {/* Barra inferior celular */}
      <nav className="pb-safe fixed inset-x-0 bottom-0 z-40 border-t border-line bg-panel/95 backdrop-blur md:hidden">
        <div className="relative grid grid-cols-5 items-end">
          {NAV.slice(0, 2).map((n) => (
            <TabBtn key={n.id} active={page === n.id} onClick={() => go(n.id)} icon={n.icon} label={n.id === 'movs' ? 'Movs' : n.label} />
          ))}
          <div className="flex justify-center">
            <button onClick={() => openSheet({})} aria-label="Cargar" className="-mt-7 flex h-16 w-16 items-center justify-center rounded-full bg-accent text-bg shadow-xl shadow-accent/30 transition active:scale-95">
              <Plus size={30} strokeWidth={2.5} />
            </button>
          </div>
          <TabBtn active={page === 'usd'} onClick={() => go('usd')} icon={DollarSign} label="Dólares" />
          <TabBtn active={['reserves', 'reports', 'settings'].includes(page) || more} onClick={() => setMore(!more)} icon={MoreHorizontal} label="Más" />
        </div>
        {more && (
          <div className="anim-pop absolute right-3 bottom-20 w-48 overflow-hidden rounded-2xl border border-line bg-panel shadow-2xl">
            {NAV.slice(3).map((n) => (
              <button key={n.id} onClick={() => go(n.id)} className="flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-panel2">
                <n.icon size={18} className="text-accent" /> {n.label}
              </button>
            ))}
          </div>
        )}
      </nav>

      <AddSheet init={sheet} onClose={closeSheet} rates={rates} />
      <AccountEditor account={account} onClose={() => setAccount(null)} />
      <CelebrationLayer />
    </div>
  )
}

function TabBtn({ active, onClick, icon: Icon, label }: { active: boolean; onClick: () => void; icon: typeof HomeIcon; label: string }) {
  return (
    <button onClick={onClick} className={cx('flex flex-col items-center gap-0.5 py-2.5 text-[11px]', active ? 'text-accent' : 'text-mute')}>
      <Icon size={22} />
      {label}
    </button>
  )
}
