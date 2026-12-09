import { NavLink, Outlet, useNavigate, useLocation } from 'react-router-dom'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { Activity, Bell, BellOff, Boxes, ClipboardList, Cog, FileText, Siren, Gauge, Layers, LogOut, Menu, Moon, Network, PackageCheck, RotateCcw, ScanLine, Search, ShieldAlert, Sun, Truck, X, ChevronsUpDown } from 'lucide-react'
import { useAuth, ROLE_LABEL, DEV_USERS } from '../auth/auth'
import { API_MODE, api } from '../api/client'
import { useGet } from '../api/hooks'
import type { DashboardSummary } from '../api/types'
import { Honesty, cx } from '../components/ui'
import { LiveBadge, LiveEventsProvider, useLive } from '../live/LiveEvents'

const NAV: { group: string; items: { to: string; label: string; icon: ReactNode; badge?: (s?: DashboardSummary) => number | undefined }[] }[] = [
  { group: 'Plant', items: [{ to: '/', label: 'Overview', icon: <Gauge size={16} /> }] },
  { group: 'Flow', items: [
    { to: '/parts', label: 'Parts & profiles', icon: <Cog size={16} /> },
    { to: '/lots', label: 'Material & lots', icon: <Layers size={16} /> },
    { to: '/inspect', label: 'Inspection', icon: <ScanLine size={16} /> },
    { to: '/containment', label: '4M containment', icon: <ShieldAlert size={16} />, badge: s => s?.active_containments || undefined },
    { to: '/packing', label: 'Packing & seals', icon: <PackageCheck size={16} />, badge: s => s?.held_packages || undefined },
    { to: '/dispatch', label: 'Dispatch gate', icon: <Truck size={16} /> },
    { to: '/trace', label: 'Trace & recall', icon: <Network size={16} /> },
    { to: '/recalls', label: 'Recalls & tasks', icon: <Siren size={16} />, badge: s => s?.open_tasks || undefined },
  ] },
  { group: 'Insight', items: [
    { to: '/spc', label: 'Drift monitor', icon: <Activity size={16} />, badge: s => s?.open_alerts || undefined },
    { to: '/reports', label: '8D reports', icon: <FileText size={16} /> },
    { to: '/audit', label: 'Audit chain', icon: <ClipboardList size={16} /> },
  ] },
]

function useTheme() {
  const [t, setT] = useState<'light' | 'dark' | null>(() => { try { return (localStorage.getItem('autoq-theme') as any) || null } catch { return null } })
  useEffect(() => {
    document.documentElement.dataset.theme = t ?? 'light'
    try { t ? localStorage.setItem('autoq-theme', t) : localStorage.removeItem('autoq-theme') } catch { /* ignore */ }
  }, [t])
  const dark = t === 'dark'
  return { dark, toggle: () => setT(dark ? 'light' : 'dark') }
}

export function Brand({ compact }: { compact?: boolean }) {
  return (
    <div className="flex items-center gap-2.5">
      <svg viewBox="0 0 32 32" className="size-7 shrink-0" aria-hidden>
        <rect width="32" height="32" rx="9" fill="var(--accent)" />
        <path d="M7 22 L13 10 L19 22 M9.5 17 H16.5" stroke="#fff" strokeWidth="2.6" fill="none" strokeLinecap="round" strokeLinejoin="round" />
        <circle cx="23.5" cy="16" r="3.2" stroke="#fff" strokeWidth="2.4" fill="none" />
        <path d="M25.8 18.3 L27.5 20" stroke="#fff" strokeWidth="2.4" strokeLinecap="round" />
      </svg>
      {!compact && <div className="leading-tight"><div className="text-[14px] font-semibold tracking-tight">AutoQ<span className="text-accent">·</span>Trace</div><div className="font-mono text-[9.5px] tracking-[.14em] text-muted">QUALITY · TRACE · DISPATCH</div></div>}
    </div>
  )
}

function SearchBox() {
  const nav = useNavigate(); const [q, setQ] = useState(''); const ref = useRef<HTMLInputElement>(null)
  useEffect(() => { const h = (e: KeyboardEvent) => { if ((e.metaKey || e.ctrlKey) && e.key === 'k') { e.preventDefault(); ref.current?.focus() } }; window.addEventListener('keydown', h); return () => window.removeEventListener('keydown', h) }, [])
  return (
    <form onSubmit={e => { e.preventDefault(); if (q.trim()) nav(`/trace?q=${encodeURIComponent(q.trim())}`) }} className="relative hidden w-[320px] md:block xl:w-[380px]">
      <Search size={15} className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-muted" />
      <input ref={ref} value={q} onChange={e => setQ(e.target.value)} placeholder="Trace a heat, lot, serial or package…"
        className="glass h-11 w-full rounded-full pl-10 pr-14 text-[13px] placeholder:text-muted focus:border-accent focus:outline-none" />
      <kbd className="absolute right-3.5 top-1/2 -translate-y-1/2 rounded-md border border-line px-1 font-mono text-[10px] text-muted">⌘K</kbd>
    </form>
  )
}

function UserMenu() {
  const { user, logout, login } = useAuth(); const [open, setOpen] = useState(false); const qc = useQueryClient()
  if (!user) return null
  return (
    <div className="relative">
      <button onClick={() => setOpen(o => !o)} className="glass flex h-11 items-center gap-2.5 rounded-full py-1 pl-1.5 pr-3 transition-colors duration-[120ms] hover:bg-surface">
        <span className="grid size-8 place-items-center rounded-full bg-accent-soft font-mono text-[11px] font-semibold text-accent">{user.display_name.split(' ').map(s => s[0]).join('').slice(0, 2)}</span>
        <span className="hidden text-left leading-tight sm:block"><span className="block text-[10.5px] text-muted">{ROLE_LABEL[user.roles[0]]}</span><span className="block text-[13px] font-medium">{user.display_name}</span></span>
        <ChevronsUpDown size={13} className="text-muted" />
      </button>
      {open && (
        <div className="rise absolute right-0 z-40 mt-2 w-72 overflow-hidden rounded-2xl border border-[var(--glass-edge)] bg-surface shadow-2xl" onMouseLeave={() => setOpen(false)}>
          <div className="border-b border-line px-3 py-2"><div className="eyebrow">Switch role · dev only</div></div>
          {DEV_USERS.map(d => (
            <button key={d.username} onClick={async () => { await login(d.username, 'autoq-dev'); qc.invalidateQueries(); setOpen(false) }}
              className={cx('flex w-full items-center justify-between px-3 py-2 text-left hover:bg-surface-2', d.username === user.username && 'bg-surface-2')}>
              <span><span className="block text-[13px]">{d.name}</span><span className="block text-[11px] text-muted">{ROLE_LABEL[d.role]} · {d.does}</span></span>
              {d.username === user.username && <span className="size-1.5 rounded-full bg-accent" />}
            </button>
          ))}
          <button onClick={logout} className="flex w-full items-center gap-2 border-t border-line px-3 py-2.5 text-[13px] text-ink-2 hover:bg-surface-2"><LogOut size={14} /> Sign out</button>
        </div>
      )}
    </div>
  )
}

function SirenToggle() {
  const { status, muted, toggleMute } = useLive()
  if (status === 'off') return null
  return <button onClick={toggleMute} className="glass grid size-11 place-items-center rounded-full text-muted hover:text-ink" aria-label={muted ? 'Unmute alert siren' : 'Mute alert siren'} title={muted ? 'Siren muted' : 'Siren on for critical alerts'}>{muted ? <BellOff size={15} /> : <Bell size={15} />}</button>
}

export function AppShell() {
  return <LiveEventsProvider><Shell /></LiveEventsProvider>
}

function Shell() {
  const { dark, toggle } = useTheme()
  const { can, unverified } = useAuth()
  const [mobileNav, setMobileNav] = useState(false)
  const loc = useLocation(); const qc = useQueryClient()
  const mainRef = useRef<HTMLElement>(null)
  useEffect(() => { setMobileNav(false); mainRef.current?.scrollTo({ top: 0 }) }, [loc.pathname])
  const { data: summary } = useGet<DashboardSummary>('/dashboard/summary', { refetchInterval: 8000 })
  const reset = async () => { if (confirm('Reset all demo data to the seed scenario?')) { await api.post('/demo/reset'); qc.invalidateQueries() } }

  const items = NAV.flatMap(g => g.items)
  const nav = (
    <nav className="flex flex-col gap-5 px-3 py-4">
      {NAV.map(g => (
        <div key={g.group}>
          <div className="eyebrow mb-1.5 px-2">{g.group}</div>
          <div className="flex flex-col gap-0.5">
            {g.items.map(i => {
              const b = i.badge?.(summary)
              return (
                <NavLink key={i.to} to={i.to} end={i.to === '/'}
                  className={({ isActive }) => cx('flex items-center gap-2.5 rounded-xl px-2.5 py-2 text-[13px]', isActive ? 'bg-accent-soft font-medium text-accent' : 'text-ink-2 hover:bg-surface-2')}>
                  {i.icon}<span className="flex-1">{i.label}</span>
                  {b ? <span className="num rounded-full bg-hold/15 px-1.5 text-[10.5px] text-hold">{b}</span> : null}
                </NavLink>
              )
            })}
          </div>
        </div>
      ))}
    </nav>
  )

  return (
    <div className="flex h-full gap-0 lg:gap-5 lg:p-4">
      {/* Slim glass icon rail */}
      <aside className="glass hidden w-[72px] shrink-0 flex-col items-center rounded-[24px] py-4 lg:flex">
        <NavLink to="/" title="AutoQ-Trace home" className="mb-4"><Brand compact /><span className="sr-only">AutoQ-Trace home</span></NavLink>
        <div className="flex flex-1 flex-col items-center gap-1.5 overflow-y-auto">
          {items.map(i => {
            const b = i.badge?.(summary)
            return (
              <NavLink key={i.to} to={i.to} end={i.to === '/'}
                className={({ isActive }) => cx('group relative grid size-11 place-items-center rounded-2xl transition-[background,color,box-shadow] duration-[120ms] ease-out',
                  isActive ? 'bg-surface text-accent shadow-[var(--glass-shadow)]' : 'text-muted hover:bg-surface/70 hover:text-ink')}>
                {i.icon}
                {b ? <span className="num absolute -right-0.5 -top-0.5 grid min-w-4 place-items-center rounded-full bg-hold px-1 text-[9.5px] leading-4 text-white">{b}</span> : null}
                <span className="pointer-events-none absolute left-[calc(100%+10px)] top-1/2 z-50 -translate-y-1/2 whitespace-nowrap rounded-lg bg-ink px-2.5 py-1 text-[12px] font-medium text-bg opacity-0 transition-opacity duration-[120ms] group-hover:opacity-100 group-focus-visible:opacity-100">{i.label}</span>
              </NavLink>
            )
          })}
        </div>
        <div className="mt-3 flex flex-col items-center gap-1.5">
          <NavLink to="/scanner" className="group relative grid size-11 place-items-center rounded-2xl border border-dashed border-line-strong text-muted hover:border-accent hover:text-accent">
            <Boxes size={16} />
            <span className="pointer-events-none absolute left-[calc(100%+10px)] top-1/2 z-50 -translate-y-1/2 whitespace-nowrap rounded-lg bg-ink px-2.5 py-1 text-[12px] font-medium text-bg opacity-0 transition-opacity duration-[120ms] group-hover:opacity-100">Open scanner (phone)</span>
          </NavLink>
          {API_MODE === 'mock' && can('admin', 'quality_manager') && <button onClick={reset} aria-label="Reset demo data" title="Reset demo data" className="grid size-11 place-items-center rounded-2xl text-muted hover:bg-surface/70 hover:text-ink"><RotateCcw size={15} /></button>}
        </div>
      </aside>
      {mobileNav && (
        <div className="fixed inset-0 z-50 bg-[#0f1216]/30 backdrop-blur-[6px] lg:hidden" onClick={() => setMobileNav(false)}>
          <aside className="rise h-full w-64 overflow-y-auto bg-surface" onClick={e => e.stopPropagation()}>
            <div className="flex h-16 items-center justify-between px-4"><Brand /><button onClick={() => setMobileNav(false)} aria-label="Close menu"><X size={18} /></button></div>
            {nav}
            <div className="px-3 pb-4"><NavLink to="/scanner" className="flex items-center gap-2 rounded-xl border border-dashed border-line-strong px-2.5 py-2 text-[12.5px] text-ink-2"><Boxes size={14} /> Open scanner (phone)</NavLink></div>
          </aside>
        </div>
      )}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-16 shrink-0 items-center gap-3 px-4 lg:h-[68px] lg:px-1">
          <button className="glass grid size-11 place-items-center rounded-full lg:hidden" onClick={() => setMobileNav(true)} aria-label="Menu"><Menu size={18} /></button>
          <div className="lg:hidden"><Brand compact /></div>
          <div className="hidden min-w-0 items-center gap-2 lg:flex">
            {API_MODE === 'mock' && <Honesty kind="mock" />}
            <LiveBadge />
            {unverified && <span title={`Server not reachable (${unverified}); showing the cached session until it can be re-verified.`}><Honesty kind="provisional">OFFLINE · ID UNVERIFIED</Honesty></span>}
          </div>
          <div className="ml-auto flex items-center gap-2.5">
            <SearchBox />
            <SirenToggle />
            <button onClick={toggle} className="glass grid size-11 place-items-center rounded-full text-muted hover:text-ink" aria-label="Toggle theme">{dark ? <Sun size={15} /> : <Moon size={15} />}</button>
            <UserMenu />
          </div>
        </header>
        <main ref={mainRef} className="flex-1 overflow-y-auto">
          <div className="mx-auto max-w-[1440px] px-4 pb-10 pt-4 lg:px-1 lg:pt-5">
            {unverified && <div className="mb-3 lg:hidden"><Honesty kind="provisional">OFFLINE · ID UNVERIFIED</Honesty></div>}
            <Outlet />
          </div>
        </main>
      </div>
    </div>
  )
}
