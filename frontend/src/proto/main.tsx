import { StrictMode, useState, type ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import { ClipboardCheck, Home, Network, PackageOpen, ScanLine, Search, Smartphone, Table2, Truck } from 'lucide-react'
import './proto.css'
import { HEATS, LOTS, PEOPLE, SHIPMENTS, pkgByLabel, unitBySerial, type Role } from './data'
import { cx } from './ui'
import Today from './screens/Today'
import Materials from './screens/Materials'
import Inspect from './screens/Inspect'
import Pack from './screens/Pack'
import Dock from './screens/Dock'
import Scanner from './screens/Scanner'
import Trace from './screens/Trace'

export type Screen = 'today' | 'materials' | 'inspect' | 'pack' | 'dock' | 'scanner' | 'trace'
export type ViewState = 'normal' | 'loading' | 'empty' | 'error'
export interface Ctx { role: Role; state: ViewState; online: boolean; params: Record<string, string>; go: (s: Screen, p?: Record<string, string>) => void }

const NAV: Record<Role, { s: Screen; label: string; icon: ReactNode }[]> = {
  operator: [
    { s: 'today', label: 'Today', icon: <Home size={18} /> }, { s: 'inspect', label: 'Inspect', icon: <ScanLine size={18} /> },
    { s: 'pack', label: 'Pack', icon: <PackageOpen size={18} /> }, { s: 'materials', label: 'Find a part', icon: <Search size={18} /> },
  ],
  dispatcher: [
    { s: 'today', label: 'Today', icon: <Home size={18} /> }, { s: 'dock', label: 'Dock & trucks', icon: <Truck size={18} /> },
    { s: 'scanner', label: 'Phone scanner', icon: <Smartphone size={18} /> }, { s: 'materials', label: 'Find a part', icon: <Search size={18} /> },
  ],
  quality_engineer: [
    { s: 'today', label: 'Review queue', icon: <ClipboardCheck size={18} /> }, { s: 'materials', label: 'Materials', icon: <Table2 size={18} /> },
    { s: 'trace', label: 'Investigate', icon: <Network size={18} /> },
  ],
  quality_manager: [
    { s: 'today', label: 'Decisions', icon: <ClipboardCheck size={18} /> }, { s: 'trace', label: 'Trace & recall', icon: <Network size={18} /> },
    { s: 'materials', label: 'Materials', icon: <Table2 size={18} /> },
  ],
}
const LATER: Record<Role, string[]> = { operator: [], dispatcher: [], quality_engineer: ['Drift monitor', '8D reports'], quality_manager: ['Drift monitor', '8D reports', 'Audit record'] }

function Find({ go }: { go: Ctx['go'] }) {
  const [q, setQ] = useState(''), [miss, setMiss] = useState<string | null>(null)
  const submit = () => {
    const v = q.trim(); if (!v) return
    const u = unitBySerial(v), p = pkgByLabel(v)
    const lot = LOTS.find(l => l.code.toLowerCase() === v.toLowerCase()), heat = HEATS.find(h => h.code.toLowerCase() === v.toLowerCase())
    const shp = SHIPMENTS.find(s => s.code.toLowerCase() === v.toLowerCase() || s.vehicle.toLowerCase() === v.toLowerCase())
    if (u) go('materials', { serial: u.serial }); else if (p) go('materials', { q: p.label }); else if (lot || heat) go('trace', { q: (lot?.code ?? heat!.code) })
    else if (shp) go('dock', { shipment: shp.code }); else { setMiss(v); return }
    setMiss(null); setQ('')
  }
  return (
    <form className="relative w-full max-w-[520px]" onSubmit={e => { e.preventDefault(); submit() }}>
      <Search size={17} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
      <input value={q} onChange={e => { setQ(e.target.value); setMiss(null) }} aria-label="Find"
        placeholder="Find or scan: serial, package, lot, heat, shipment or truck" spellCheck={false}
        className="h-10 w-full rounded-lg border border-line-strong bg-panel pl-10 pr-3 text-[14.5px] outline-none focus:border-accent" />
      {miss && <p className="absolute left-0 top-11 z-20 rounded-lg border border-line bg-panel px-3 py-2 text-[13.5px] shadow-lg">Nothing matches <b className="font-mono">{miss}</b>. Check the code on the label; codes look like BRK-3011A-0114, PKG-0004, L-2711-A, H-7781 or SHP-0003.</p>}
    </form>
  )
}

function App() {
  const [role, setRole] = useState<Role>('operator')
  const [screen, setScreen] = useState<Screen>('today')
  const [params, setParams] = useState<Record<string, string>>({})
  const [state, setState] = useState<ViewState>('normal')
  const [online, setOnline] = useState(true)
  const go = (s: Screen, p: Record<string, string> = {}) => { setScreen(s); setParams(p); window.scrollTo(0, 0) }
  const ctx: Ctx = { role, state, online, params, go }
  const person = PEOPLE[role]
  const nav = NAV[role]
  const navActive = nav.some(n => n.s === screen) ? screen : null

  return (
    <>
      {/* Prototype controls: not part of the product. */}
      <div className="fixed inset-x-0 top-0 z-40 flex h-11 items-center gap-3 overflow-x-auto bg-[#0e1114] px-3 text-[12.5px] text-[#c9cfd6]">
        <span className="shrink-0 rounded bg-hold-strong px-1.5 py-0.5 font-bold text-ink">PROTOTYPE</span>
        <span className="shrink-0">Prototype data · nothing here is saved</span>
        <label className="ml-auto flex shrink-0 items-center gap-1.5">Role
          <select value={role} onChange={e => { setRole(e.target.value as Role); go('today') }} className="rounded bg-[#232a31] px-1.5 py-1 text-white">
            <option value="operator">Operator</option><option value="dispatcher">Dispatcher</option><option value="quality_engineer">Quality engineer</option><option value="quality_manager">Quality manager</option>
          </select></label>
        <label className="flex shrink-0 items-center gap-1.5">Screen
          <select value={screen} onChange={e => go(e.target.value as Screen)} className="rounded bg-[#232a31] px-1.5 py-1 text-white">
            <option value="today">Today</option><option value="materials">Materials explorer</option><option value="inspect">Guided inspection</option><option value="pack">Packing</option>
            <option value="dock">Dispatch gate</option><option value="scanner">Phone scanner</option><option value="trace">Trace & recall</option>
          </select></label>
        <label className="flex shrink-0 items-center gap-1.5">State
          <select value={state} onChange={e => setState(e.target.value as ViewState)} className="rounded bg-[#232a31] px-1.5 py-1 text-white">
            <option value="normal">Normal</option><option value="loading">Loading</option><option value="empty">Empty</option><option value="error">Error</option>
          </select></label>
        <label className="flex shrink-0 items-center gap-1.5"><input type="checkbox" checked={!online} onChange={e => setOnline(!e.target.checked)} />Scanner offline</label>
      </div>

      <div className="flex min-h-screen pt-11">
        <nav aria-label="Main" className="sticky top-11 hidden h-[calc(100vh-44px)] w-[232px] shrink-0 flex-col bg-rail text-rail-ink lg:flex">
          <div className="flex items-center gap-2.5 px-5 pb-5 pt-5">
            <svg width="26" height="26" viewBox="0 0 26 26" aria-hidden><rect width="26" height="26" rx="6" fill="#e9edf1" /><path d="M7 18.5 11.4 7h3.2L19 18.5h-3.1l-.9-2.6h-4.1l-.9 2.6H7Zm4.8-5.1h2.4L13 9.9l-1.2 3.5Z" fill="#1b2128" /></svg>
            <span className="text-[16px] font-bold tracking-tight text-white">AutoQ-Trace</span>
          </div>
          <ul className="flex-1 space-y-0.5 px-3">
            {nav.map(n => (
              <li key={n.s}><button onClick={() => go(n.s)} aria-current={navActive === n.s ? 'page' : undefined}
                className={cx('press flex h-11 w-full items-center gap-3 rounded-lg px-3 text-left text-[15px] font-semibold',
                  navActive === n.s ? 'bg-rail-2 text-white' : 'hover:bg-rail-2/60 hover:text-white')}>{n.icon}{n.label}</button></li>
            ))}
            {LATER[role].map(l => <li key={l} className="flex h-10 items-center px-3 text-[14px] text-rail-ink/55">{l} <span className="ml-auto text-[11.5px]">later</span></li>)}
          </ul>
          <div className="border-t border-white/10 px-5 py-4">
            <p className="text-[14.5px] font-semibold text-white">{person.name}</p>
            <p className="text-[13px]">{person.title} · {person.place}</p>
          </div>
        </nav>

        <div className="min-w-0 flex-1">
          <header className="sticky top-11 z-20 flex h-15 items-center gap-4 border-b border-line bg-ground/95 px-4 backdrop-blur-sm sm:px-8">
            <Find go={go} />
            <span className="ml-auto hidden text-[13.5px] text-ink-2 sm:block">Shift A · {online ? 'Online' : 'Offline'}</span>
          </header>
          {/* Mobile: the rail becomes a bottom bar. */}
          <main className="pb-20 lg:pb-0">
            {screen === 'today' && <Today {...ctx} />}
            {screen === 'materials' && <Materials {...ctx} />}
            {screen === 'inspect' && <Inspect {...ctx} />}
            {screen === 'pack' && <Pack {...ctx} />}
            {screen === 'dock' && <Dock {...ctx} />}
            {screen === 'scanner' && <Scanner {...ctx} />}
            {screen === 'trace' && <Trace {...ctx} />}
          </main>
          <nav aria-label="Main" className="fixed inset-x-0 bottom-0 z-20 grid border-t border-line bg-panel lg:hidden" style={{ gridTemplateColumns: `repeat(${nav.length}, 1fr)` }}>
            {nav.map(n => <button key={n.s} onClick={() => go(n.s)} className={cx('press flex h-16 flex-col items-center justify-center gap-1 text-[12.5px] font-semibold', navActive === n.s ? 'text-ink' : 'text-muted')}>{n.icon}{n.label}</button>)}
          </nav>
        </div>
      </div>
    </>
  )
}

createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>)
