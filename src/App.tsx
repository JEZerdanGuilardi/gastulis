import { BarChart3, DollarSign, HandCoins, Home as HomeIcon, List, MoreHorizontal, PiggyBank, Plus, Repeat2, Settings as SettingsIcon, Smartphone } from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import { AddSheet, type SheetInit } from './components/AddSheet'
import { CelebrationLayer } from './components/fx'
import { cx } from './components/ui'
import { readyToDecide } from './lib/calc'
import { useRates } from './lib/rates'
import { useData } from './lib/store'
import type { Account } from './lib/types'
import { Buy } from './pages/Buy'
import { Dollars } from './pages/Dollars'
import { Home, type Page } from './pages/Home'
import { Movements } from './pages/Movements'
import { PhoneApp } from './pages/PhoneApp'
import { Sync } from './pages/Sync'
import { useDevice } from './lib/phone'
import { Operations } from './pages/Operations'
import { Reports } from './pages/Reports'
import { Reserves } from './pages/Reserves'
import { AccountEditor, Settings } from './pages/Settings'

const NAV: { id: Page; label: string; icon: typeof HomeIcon }[] = [
  { id: 'home', label: 'Inicio', icon: HomeIcon },
  { id: 'buy', label: '¿Lo compro?', icon: HandCoins },
  { id: 'movs', label: 'Movimientos', icon: List },
  { id: 'usd', label: 'Dólares', icon: DollarSign },
  { id: 'ops', label: 'Operaciones', icon: Repeat2 },
  { id: 'reserves', label: 'Reservas', icon: PiggyBank },
  { id: 'reports', label: 'Informes', icon: BarChart3 },
  { id: 'sync', label: 'Celular', icon: Smartphone },
  { id: 'settings', label: 'Ajustes', icon: SettingsIcon },
]

const MORE: Page[] = ['buy', 'movs', 'reserves', 'reports', 'sync', 'settings']

const readPage = (): Page => {
  const h = location.hash.slice(1) as Page
  return NAV.some((n) => n.id === h) ? h : 'home'
}

export default function App() {
  const [device, setDevice] = useDevice()
  if (device === 'phone')
    return (
      <>
        <PhoneApp onFullMode={() => setDevice('pc')} />
        <CelebrationLayer />
      </>
    )
  return <FullApp onPhoneMode={() => setDevice('phone')} />
}

function FullApp({ onPhoneMode }: { onPhoneMode: () => void }) {
  const { rates, updated } = useRates()
  const [page, setPage] = useState<Page>(readPage)
  const [sheet, setSheet] = useState<SheetInit | null>(null)
  const [account, setAccount] = useState<Partial<Account> | null>(null)
  const [more, setMore] = useState(false)
  const { data } = useData()
  const readyBuys = data.thinking.filter((t) => readyToDecide(t, Date.now())).length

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
          <img src={`${import.meta.env.BASE_URL}icon.svg`} className="h-9 w-9" alt="" />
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
              {n.id === 'buy' && readyBuys > 0 && <span className="ml-auto rounded-full bg-amber-400 px-1.5 text-[11px] font-bold text-bg">{readyBuys}</span>}
            </button>
          ))}
        </nav>
        <div className="mt-auto px-2 text-[11px] text-mute">Datos guardados en este navegador</div>
      </aside>

      <main className="mx-auto w-full min-w-0 max-w-5xl px-3 pt-3 pb-28 md:px-8 md:pt-8 md:pb-10">
        <div className="mb-3 flex items-center gap-2 md:hidden">
          <img src={`${import.meta.env.BASE_URL}icon.svg`} className="h-7 w-7" alt="" />
          <span className="text-base font-extrabold">Gastulis</span>
        </div>
        <div key={page} className="anim-fade-up">
          {page === 'home' && <Home rates={rates} ratesUpdated={updated} openSheet={openSheet} go={go} />}
          {page === 'buy' && <Buy rates={rates} openSheet={openSheet} />}
          {page === 'movs' && <Movements rates={rates} openSheet={openSheet} />}
          {page === 'usd' && <Dollars rates={rates} openSheet={openSheet} />}
          {page === 'ops' && <Operations openSheet={openSheet} />}
          {page === 'reserves' && <Reserves rates={rates} openSheet={openSheet} onNewReserve={() => setAccount({ isReserve: true, color: '#f59e0b', kind: 'other' })} />}
          {page === 'reports' && <Reports rates={rates} />}
          {page === 'sync' && <Sync rates={rates} onPhoneMode={onPhoneMode} />}
          {page === 'settings' && <Settings rates={rates} editAccount={setAccount} />}
        </div>
      </main>

      {/* Barra inferior celular */}
      <nav className="pb-safe fixed inset-x-0 bottom-0 z-40 border-t border-line bg-panel/95 backdrop-blur md:hidden">
        <div className="relative grid grid-cols-5 items-end">
          <TabBtn active={page === 'home'} onClick={() => go('home')} icon={HomeIcon} label="Inicio" />
          <TabBtn active={page === 'usd'} onClick={() => go('usd')} icon={DollarSign} label="Dólares" />
          <div className="flex justify-center">
            <button onClick={() => openSheet({})} aria-label="Cargar" className="-mt-6 flex h-14 w-14 items-center justify-center rounded-full bg-accent text-bg shadow-xl shadow-accent/30 transition active:scale-95">
              <Plus size={28} strokeWidth={2.5} />
            </button>
          </div>
          <TabBtn active={page === 'ops'} onClick={() => go('ops')} icon={Repeat2} label="Rulos" />
          <div className="relative">
            <TabBtn active={MORE.includes(page) || more} onClick={() => setMore(!more)} icon={MoreHorizontal} label="Más" />
            {readyBuys > 0 && <span className="pointer-events-none absolute top-1.5 right-1/4 h-2.5 w-2.5 rounded-full bg-amber-400" />}
          </div>
        </div>
        {more && (
          <div className="anim-pop absolute right-3 bottom-20 w-48 overflow-hidden rounded-2xl border border-line bg-panel shadow-2xl">
            {NAV.filter((n) => MORE.includes(n.id)).map((n) => (
              <button key={n.id} onClick={() => go(n.id)} className="flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-panel2">
                <n.icon size={18} className="text-accent" /> {n.label}
                {n.id === 'buy' && readyBuys > 0 && <span className="ml-auto rounded-full bg-amber-400 px-1.5 text-[11px] font-bold text-bg">{readyBuys}</span>}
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
    <button onClick={onClick} className={cx('flex flex-col items-center gap-0.5 py-2 text-[10px]', active ? 'text-accent' : 'text-mute')}>
      <Icon size={20} />
      {label}
    </button>
  )
}
