/* Redesigned app frame (UX batch 1). Role-based navigation with every other page under "Other areas", a global
   Find that confirms codes against the server, a bottom bar on phones, and a frame that stays on screen while a
   page loads. Pages not yet redesigned render inside it unchanged. `?ui=classic` returns the previous frame. */
import { Suspense, useEffect, useRef, useState, type ReactNode } from 'react'
import { Link, Outlet, useLocation, useNavigate } from 'react-router-dom'
import { useQueryClient } from '@tanstack/react-query'
import { Activity, ChevronDown, ClipboardList, FileText, Home, Layers, Loader2, Menu, Moon, MoreHorizontal, Network, PackageCheck, RotateCcw, ScanLine, Search, ShieldAlert, Siren, Smartphone, Sun, Truck, X } from 'lucide-react'
import { useAuth } from '../auth/auth'
import { API_MODE, api } from '../api/client'
import { useGet } from '../api/hooks'
import type { DashboardSummary } from '../api/types'
import { Honesty } from '../components/ui'
import { SkeletonRows } from '../components/v2'
import { LiveBadge } from '../live/LiveEvents'
import { resolveFind } from '../lib/find'
import { isActive, navFor, type NavIcon, type NavItem } from '../lib/nav'

const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(' ')
const ICON: Record<NavIcon, ReactNode> = {
  home: <Home size={18} />, layers: <Layers size={18} />, scan: <ScanLine size={18} />, shield: <ShieldAlert size={18} />, package: <PackageCheck size={18} />,
  truck: <Truck size={18} />, phone: <Smartphone size={18} />, network: <Network size={18} />, siren: <Siren size={18} />, activity: <Activity size={18} />,
  file: <FileText size={18} />, list: <ClipboardList size={18} />,
}

/* Light by default (the factory floor), dark only when chosen. Set on <html> so pages not yet redesigned match. */
function useV2Theme() {
  const [t, setT] = useState<'light' | 'dark'>(() => { try { return localStorage.getItem('autoq-theme') === 'dark' ? 'dark' : 'light' } catch { return 'light' } })
  useEffect(() => {
    document.documentElement.dataset.theme = t
    try { localStorage.setItem('autoq-theme', t) } catch { /* not persisted */ }
  }, [t])
  return { dark: t === 'dark', toggle: () => setT(x => x === 'dark' ? 'light' : 'dark') }
}

function Item({ it, path, summary, compact }: { it: NavItem; path: string; summary?: DashboardSummary; compact?: boolean }) {
  const on = isActive(it.to, path)
  const n = it.badge?.(summary)
  return (
    <Link to={it.to} aria-current={on ? 'page' : undefined}
      className={cx('v2-press flex items-center gap-3 rounded-lg px-3 font-semibold', compact ? 'h-10 text-[14px]' : 'h-11 text-[15px]',
        on ? 'bg-rail-2 text-white' : 'text-rail-ink hover:bg-rail-2/60 hover:text-white')}>
      <span aria-hidden className="shrink-0">{ICON[it.icon]}</span>
      <span className="flex-1 truncate">{it.label}</span>
      {n ? <span className="tnum rounded-md bg-hold-strong px-1.5 text-[12px] font-bold text-[#16191d]" aria-label={`${n} need attention`}>{n}</span> : null}
    </Link>
  )
}

function NavList({ primary, more, path, summary }: { primary: NavItem[]; more: NavItem[]; path: string; summary?: DashboardSummary }) {
  const inMore = more.some(m => isActive(m.to, path))
  return (
    <nav aria-label="Main" className="flex flex-col gap-1 px-3">
      {primary.map(it => <Item key={it.to} it={it} path={path} summary={summary} />)}
      {more.length > 0 && (
        <details open={inMore} className="group mt-4 border-t border-white/10 pt-3">
          <summary className="flex h-10 cursor-pointer list-none items-center justify-between rounded-lg px-3 text-[13.5px] font-semibold text-rail-ink hover:text-white">
            Other areas <ChevronDown size={16} className="transition-transform duration-200 group-open:rotate-180" aria-hidden />
          </summary>
          <div className="mt-1 flex flex-col gap-0.5">{more.map(it => <Item key={it.to} it={it} path={path} summary={summary} compact />)}</div>
        </details>
      )}
    </nav>
  )
}

function Mark() {
  return (
    <div className="flex items-center gap-2.5">
      <svg viewBox="0 0 32 32" className="size-7 shrink-0" aria-hidden>
        <rect width="32" height="32" rx="8" fill="#e9edf1" />
        <path d="M7 22 L13 10 L19 22 M9.5 17 H16.5" stroke="#1b2128" strokeWidth="2.6" fill="none" strokeLinecap="round" strokeLinejoin="round" />
        <circle cx="23.5" cy="16" r="3.2" stroke="#1b2128" strokeWidth="2.4" fill="none" />
      </svg>
      <span className="text-[16px] font-bold tracking-tight text-white">AutoQ-Trace</span>
    </div>
  )
}

/* Find: type or scan any code. The page opens only when the server confirms the code exists. */
function Find() {
  const nav = useNavigate()
  const [q, setQ] = useState('')
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<ReactNode | null>(null)
  const ref = useRef<HTMLInputElement>(null)
  useEffect(() => {
    const h = (e: KeyboardEvent) => { if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); ref.current?.focus() } }
    window.addEventListener('keydown', h); return () => window.removeEventListener('keydown', h)
  }, [])
  const submit = async () => {
    if (!q.trim() || busy) return
    setBusy(true); setMsg(null)
    try {
      const r = await resolveFind(q, api.get)
      if (r.kind === 'found') { nav(r.to); setQ(''); ref.current?.blur() }
      else if (r.kind === 'label') setMsg('That is a signed crate or unit label. Scan it at the station that uses it: packing, the dock, or the phone scanner.')
      else setMsg(<>Nothing matches <b className="font-mono">{r.q}</b>. Check the code on the label. Codes look like BRK-2611A-0041, PKG-0004, L-2611-A, H-7781, SHP-0003 or a truck number.</>)
    } catch {
      setMsg('Couldn\'t reach the server to look that up. Nothing was changed; try again in a moment.')
    } finally { setBusy(false) }
  }
  return (
    <form role="search" className="relative w-full max-w-[520px]" onSubmit={e => { e.preventDefault(); submit() }}>
      <label htmlFor="v2-find" className="sr-only">Find or scan a code</label>
      {busy ? <Loader2 size={17} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 animate-spin text-muted" aria-hidden />
        : <Search size={17} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted" aria-hidden />}
      <input id="v2-find" ref={ref} value={q} onChange={e => { setQ(e.target.value); setMsg(null) }} onKeyDown={e => e.key === 'Escape' && (setMsg(null), setQ(''))}
        placeholder="Find or scan: serial, package, lot, heat, shipment or truck" spellCheck={false} autoComplete="off" aria-describedby={msg ? 'v2-find-msg' : undefined}
        className="h-10 w-full rounded-lg border border-line-strong bg-panel pl-10 pr-14 text-[14.5px] text-ink outline-none placeholder:text-muted focus:border-accent" />
      <kbd className="pointer-events-none absolute right-2.5 top-1/2 hidden -translate-y-1/2 rounded border border-line px-1.5 text-[11px] text-muted sm:block">⌘K</kbd>
      {msg && <p id="v2-find-msg" role="status" className="absolute left-0 right-0 top-12 z-40 rounded-lg border border-line bg-panel px-3 py-2.5 text-[13.5px] text-ink shadow-[0_8px_30px_-12px_rgba(20,24,30,0.3)]">{msg}</p>}
    </form>
  )
}

export function ShellV2({ userMenu, siren }: { userMenu: ReactNode; siren: ReactNode }) {
  const { user, can, unverified } = useAuth()
  const { dark, toggle } = useV2Theme()
  const loc = useLocation(); const qc = useQueryClient()
  const [sheet, setSheet] = useState(false)
  const mainRef = useRef<HTMLElement>(null)
  useEffect(() => { setSheet(false); mainRef.current?.scrollTo({ top: 0 }) }, [loc.pathname])
  const { data: summary } = useGet<DashboardSummary>('/dashboard/summary', { refetchInterval: 8000 })
  const { primary, more } = navFor(user?.roles ?? [])
  const bar = primary.slice(0, more.length || primary.length > 4 ? 4 : 5)
  const reset = async () => { if (confirm('Reset all demo data to the seed scenario?')) { await api.post('/demo/reset'); qc.invalidateQueries() } }

  return (
    <div className="flex h-full">
      <aside data-ui="v2" className="hidden w-[248px] shrink-0 flex-col bg-rail lg:flex">
        <div className="flex h-15 items-center px-5"><Mark /></div>
        <div className="flex-1 overflow-y-auto pb-4"><NavList primary={primary} more={more} path={loc.pathname} summary={summary} /></div>
        {API_MODE === 'mock' && can('admin', 'quality_manager') && (
          <div className="border-t border-white/10 p-3"><button onClick={reset} className="v2-press flex h-9 w-full items-center gap-2 rounded-lg px-3 text-[13px] text-rail-ink hover:bg-rail-2 hover:text-white"><RotateCcw size={14} aria-hidden />Reset demo data</button></div>
        )}
      </aside>

      {sheet && (
        <div data-ui="v2" className="fixed inset-0 z-50 bg-black/40 lg:hidden" onClick={() => setSheet(false)}>
          <aside role="dialog" aria-modal="true" aria-label="All areas" className="flex h-full w-[min(300px,85vw)] flex-col bg-rail" onClick={e => e.stopPropagation()}>
            <div className="flex h-15 items-center justify-between px-5"><Mark /><button onClick={() => setSheet(false)} className="v2-press rounded-md p-2 text-rail-ink hover:text-white" aria-label="Close menu"><X size={20} /></button></div>
            <div className="flex-1 overflow-y-auto pb-6"><NavList primary={primary} more={more} path={loc.pathname} summary={summary} /></div>
          </aside>
        </div>
      )}

      <div className="flex min-w-0 flex-1 flex-col">
        <header data-ui="v2" className="sticky top-0 z-30 flex h-15 shrink-0 items-center gap-3 border-b border-line bg-ground px-4 lg:px-8">
          <button className="v2-press -ml-1 rounded-md p-2 text-ink-2 lg:hidden" onClick={() => setSheet(true)} aria-label="Menu"><Menu size={20} /></button>
          <Find />
          <div className="ml-auto flex shrink-0 items-center gap-1.5">
            {API_MODE === 'mock' && <span className="hidden md:inline-flex"><Honesty kind="mock" /></span>}
            <LiveBadge />
            {unverified && <span title={`Server not reachable (${unverified}); showing the cached session until it can be re-verified.`}><Honesty kind="provisional">OFFLINE · ID UNVERIFIED</Honesty></span>}
            {siren}
            <button onClick={toggle} className="v2-press rounded-lg p-2 text-ink-2 hover:bg-sunk" aria-label="Toggle theme" title={dark ? 'Light (factory floor)' : 'Dark (control room)'}>{dark ? <Sun size={17} /> : <Moon size={17} />}</button>
            {userMenu}
          </div>
        </header>
        <main ref={mainRef} className="flex-1 overflow-y-auto bg-bg pb-20 lg:pb-0">
          <div className="mx-auto max-w-[1400px] px-4 py-6 lg:px-8 lg:py-8">
            {/* The frame stays on screen while a page's code loads. */}
            <Suspense fallback={<div data-ui="v2" className="rounded-xl border border-line bg-panel"><SkeletonRows rows={6} cols={4} /></div>}><Outlet /></Suspense>
          </div>
        </main>
      </div>

      <nav data-ui="v2" aria-label="Quick" className="fixed inset-x-0 bottom-0 z-30 grid border-t border-line bg-panel lg:hidden"
        style={{ gridTemplateColumns: `repeat(${bar.length + (more.length || primary.length > 4 ? 1 : 0)}, minmax(0, 1fr))` }}>
        {bar.map(it => {
          const on = isActive(it.to, loc.pathname)
          return <Link key={it.to} to={it.to} aria-current={on ? 'page' : undefined}
            className={cx('v2-press flex h-16 flex-col items-center justify-center gap-1 px-1 text-[12px] font-semibold', on ? 'text-ink' : 'text-muted')}>
            <span aria-hidden>{ICON[it.icon]}</span><span className="max-w-full truncate">{it.label}</span></Link>
        })}
        {(more.length > 0 || primary.length > 4) && <button onClick={() => setSheet(true)} className="v2-press flex h-16 flex-col items-center justify-center gap-1 text-[12px] font-semibold text-muted">
          <MoreHorizontal size={18} aria-hidden />More</button>}
      </nav>
    </div>
  )
}
