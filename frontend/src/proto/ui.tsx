import { useEffect, useRef, useState, type ReactNode } from 'react'
import { AlertTriangle, Ban, Check, ChevronDown, CircleDashed, CloudOff, Lock, Pause, RefreshCw, Search, X } from 'lucide-react'
import type { Quality } from './data'

export const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(' ')

/* ── Buttons ─────────────────────────────────────────────────────────────── */
type Variant = 'primary' | 'secondary' | 'ghost' | 'quiet-danger'
export function Button({ children, variant = 'secondary', size = 'md', className, ...rest }:
  { children: ReactNode; variant?: Variant; size?: 'sm' | 'md' | 'lg' } & React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button {...rest} className={cx('press inline-flex items-center justify-center gap-2 rounded-lg font-semibold disabled:cursor-not-allowed',
      size === 'sm' && 'h-8 px-3 text-[13px]', size === 'md' && 'h-10 px-4 text-[14px]', size === 'lg' && 'h-13 px-5 text-[16px]',
      variant === 'primary' && 'bg-ink text-white hover:bg-[#2a3038] disabled:bg-line-strong disabled:text-white',
      variant === 'secondary' && 'border border-line-strong bg-panel text-ink hover:border-ink-2 disabled:text-muted disabled:hover:border-line-strong',
      variant === 'ghost' && 'text-ink-2 hover:bg-sunk disabled:text-muted',
      variant === 'quiet-danger' && 'border border-block/40 bg-panel text-block hover:bg-block-soft',
      className)}>{children}</button>
  )
}

/* Hold-to-confirm for irreversible actions (Emil: slow while the user decides, snappy on release). */
export function HoldButton({ label, holdingLabel = 'Keep holding…', onConfirm, disabled, reason, tone = 'ink' }:
  { label: string; holdingLabel?: string; onConfirm: () => void; disabled?: boolean; reason?: string; tone?: 'ink' | 'block' }) {
  const [holding, setHolding] = useState(false)
  const timer = useRef<number | null>(null)
  const start = () => { if (disabled) return; setHolding(true); timer.current = window.setTimeout(() => { setHolding(false); onConfirm() }, 1600) }
  const stop = () => { setHolding(false); if (timer.current) window.clearTimeout(timer.current) }
  useEffect(() => stop, [])
  return (
    <div>
      <button disabled={disabled} data-holding={holding} onPointerDown={start} onPointerUp={stop} onPointerLeave={stop}
        onKeyDown={e => { if ((e.key === 'Enter' || e.key === ' ') && !e.repeat) start() }} onKeyUp={stop}
        className={cx('hold-btn press relative h-12 w-full select-none overflow-hidden rounded-lg px-5 text-[15px] font-semibold text-white disabled:bg-line-strong',
          tone === 'block' ? 'bg-block-strong' : 'bg-ink')}>
        <span className={cx('hold-fill absolute inset-0', tone === 'block' ? 'bg-[#8f1a12]' : 'bg-black')} aria-hidden />
        <span className="relative">{holding ? holdingLabel : label}</span>
      </button>
      <p className="mt-1.5 text-[12.5px] text-muted">{disabled && reason ? <span className="inline-flex items-center gap-1.5"><Lock size={12} />{reason}</span> : 'Press and hold to confirm. Release to cancel.'}</p>
    </div>
  )
}

/* ── The instruction band: the product's one decision pattern ──────────────
   What happened (one word) · what to do physically · why, in plain words · evidence, collapsed. */
export type Tone = 'pass' | 'hold' | 'block' | 'prov' | 'retake'
const TONE = {
  pass: { bg: 'bg-pass-strong text-white', icon: <Check size={30} strokeWidth={3} />, sub: 'text-white/85' },
  hold: { bg: 'bg-hold-strong text-ink', icon: <Pause size={30} strokeWidth={3} />, sub: 'text-ink/80' },
  block: { bg: 'bg-block-strong text-white', icon: <Ban size={30} strokeWidth={3} />, sub: 'text-white/85' },
  prov: { bg: 'bg-prov-soft text-prov', icon: <CloudOff size={28} strokeWidth={2.5} />, sub: 'text-prov/85' },
  retake: { bg: 'bg-panel text-ink border border-line-strong', icon: <RefreshCw size={26} strokeWidth={2.5} />, sub: 'text-ink-2' },
}
export function Band({ tone, word, instruction, why, evidence, actions, compact }:
  { tone: Tone; word: string; instruction: ReactNode; why?: ReactNode; evidence?: ReactNode; actions?: ReactNode; compact?: boolean }) {
  const [open, setOpen] = useState(false)
  const t = TONE[tone]
  return (
    <section aria-live="assertive" className="overflow-hidden rounded-xl border border-line bg-panel">
      {tone === 'prov' && <div className="edge-prov h-1.5" aria-hidden />}
      <div className={cx('flex gap-4', compact ? 'p-4' : 'p-5 sm:p-6', t.bg)}>
        <div className="mt-0.5 shrink-0">{t.icon}</div>
        <div className="min-w-0 flex-1">
          <p className={cx('font-bold tracking-tight', compact ? 'text-[22px]' : 'text-[30px] leading-none')}>{word}</p>
          <p className={cx('mt-2 font-semibold', compact ? 'text-[15px]' : 'text-[18px] leading-snug')}>{instruction}</p>
          {why && <p className={cx('mt-1.5 text-[14.5px]', t.sub)}>{why}</p>}
        </div>
      </div>
      {(evidence || actions) && (
        <div className="flex flex-wrap items-center gap-2 border-t border-line px-4 py-2.5">
          {actions}
          {evidence && <button onClick={() => setOpen(o => !o)} aria-expanded={open} className="press ml-auto inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-[13px] font-semibold text-ink-2 hover:bg-sunk">
            Evidence <ChevronDown size={15} className={cx('transition-transform duration-200', open && 'rotate-180')} />
          </button>}
        </div>
      )}
      {evidence && open && <div className="border-t border-line bg-ground/60 px-5 py-4 text-[13.5px]">{evidence}</div>}
    </section>
  )
}

/* ── Status words: never colour alone (shape + word) ───────────────────────── */
const Q: Record<Quality, { label: string; cls: string; icon: ReactNode }> = {
  PASS: { label: 'Pass', cls: 'text-ink-2', icon: <Check size={14} strokeWidth={3} /> },
  HOLD: { label: 'On hold', cls: 'text-hold', icon: <Pause size={14} strokeWidth={3} /> },
  REJECT: { label: 'Rejected', cls: 'text-block', icon: <X size={14} strokeWidth={3} /> },
  UNINSPECTED: { label: 'Awaiting inspection', cls: 'text-muted', icon: <CircleDashed size={14} strokeWidth={2.5} /> },
}
export const QualityWord = ({ q }: { q: Quality }) => <span className={cx('inline-flex items-center gap-1.5 font-semibold', Q[q].cls)}>{Q[q].icon}{Q[q].label}</span>

export function Tag({ children, tone = 'neutral' }: { children: ReactNode; tone?: 'neutral' | 'hold' | 'block' | 'pass' | 'prov' | 'accent' }) {
  return <span className={cx('inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[12.5px] font-semibold',
    tone === 'neutral' && 'bg-sunk text-ink-2', tone === 'hold' && 'bg-hold-soft text-hold', tone === 'block' && 'bg-block-soft text-block',
    tone === 'pass' && 'bg-pass-soft text-pass', tone === 'prov' && 'bg-prov-soft text-prov', tone === 'accent' && 'bg-accent-soft text-accent')}>{children}</span>
}

export const Id = ({ children, className }: { children: ReactNode; className?: string }) => <span className={cx('font-mono text-[0.94em] tracking-tight', className)}>{children}</span>

/* ── States ──────────────────────────────────────────────────────────────── */
export const SkeletonRows = ({ rows = 8, cols = 5 }: { rows?: number; cols?: number }) => (
  <div className="divide-y divide-line" aria-busy="true" aria-label="Loading">
    {Array.from({ length: rows }).map((_, r) => (
      <div key={r} className="flex gap-6 px-4 py-3">{Array.from({ length: cols }).map((_, c) => <div key={c} className="skeleton h-4" style={{ width: `${[18, 12, 10, 16, 14][c % 5]}%` }} />)}</div>
    ))}
  </div>
)
export function EmptyState({ title, children, action }: { title: string; children: ReactNode; action?: ReactNode }) {
  return <div className="px-6 py-12 text-center"><p className="text-[17px] font-semibold">{title}</p><div className="mx-auto mt-1.5 max-w-md text-[14.5px] text-ink-2">{children}</div>{action && <div className="mt-4">{action}</div>}</div>
}
export function ErrorState({ what, onRetry }: { what: string; onRetry?: () => void }) {
  return (
    <div className="flex items-start gap-3 rounded-xl border border-block/30 bg-block-soft px-5 py-4" role="alert">
      <AlertTriangle className="mt-0.5 shrink-0 text-block" size={20} />
      <div className="flex-1"><p className="font-semibold text-block">Couldn't load {what}</p><p className="text-[14px] text-ink-2">The server didn't answer. Nothing was changed. Check the network, then try again; if it keeps failing, tell your supervisor.</p></div>
      {onRetry && <Button size="sm" onClick={onRetry}><RefreshCw size={14} />Try again</Button>}
    </div>
  )
}
export const Restricted = ({ children }: { children: ReactNode }) => (
  <p className="inline-flex items-center gap-2 rounded-lg bg-sunk px-3 py-2 text-[13.5px] text-ink-2"><Lock size={14} className="shrink-0" />{children}</p>
)

/* ── Layout pieces ───────────────────────────────────────────────────────── */
export const Page = ({ title, sub, actions, children }: { title: string; sub?: ReactNode; actions?: ReactNode; children: ReactNode }) => (
  <div className="mx-auto w-full max-w-[1280px] px-4 py-6 sm:px-8 sm:py-8">
    <header className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div><h1 className="text-[28px] font-bold leading-tight tracking-tight">{title}</h1>{sub && <p className="mt-1 text-[15px] text-ink-2">{sub}</p>}</div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </header>
    {children}
  </div>
)
export const Panel = ({ title, aside, children, className }: { title?: ReactNode; aside?: ReactNode; children: ReactNode; className?: string }) => (
  <section className={cx('rounded-xl border border-line bg-panel', className)}>
    {title && <div className="flex items-center justify-between gap-3 border-b border-line px-4 py-3"><h2 className="text-[16px] font-semibold">{title}</h2>{aside}</div>}
    {children}
  </section>
)

export function ScanField({ label, placeholder, onSubmit, autoFocus, big }: { label: string; placeholder: string; onSubmit: (v: string) => void; autoFocus?: boolean; big?: boolean }) {
  const [v, setV] = useState('')
  return (
    <form onSubmit={e => { e.preventDefault(); if (v.trim()) { onSubmit(v.trim()); setV('') } }}>
      <label className="mb-1.5 block text-[14px] font-semibold">{label}</label>
      <div className="flex gap-2">
        <div className="relative flex-1">
          <Search size={18} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-muted" />
          <input autoFocus={autoFocus} value={v} onChange={e => setV(e.target.value)} placeholder={placeholder} spellCheck={false} autoComplete="off"
            className={cx('w-full rounded-lg border border-line-strong bg-panel pl-11 pr-3 font-mono tracking-tight outline-none focus:border-accent', big ? 'h-13 text-[17px]' : 'h-11 text-[15px]')} />
        </div>
        <Button variant="primary" size={big ? 'lg' : 'md'} type="submit">Go</Button>
      </div>
      <p className="mt-1.5 text-[12.5px] text-muted">A handheld scanner types into this field and presses Enter for you.</p>
    </form>
  )
}

export function Drawer({ open, onClose, title, children }: { open: boolean; onClose: () => void; title: ReactNode; children: ReactNode }) {
  useEffect(() => { const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose(); window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k) }, [onClose])
  return (
    <aside data-open={open} aria-hidden={!open} className="drawer fixed bottom-0 right-0 top-[44px] z-30 flex w-full max-w-[440px] flex-col border-l border-line bg-panel shadow-[0_8px_40px_-12px_rgba(20,24,30,0.28)]">
      <div className="flex items-center justify-between border-b border-line px-5 py-3.5"><div className="min-w-0 text-[17px] font-semibold">{title}</div><button onClick={onClose} className="press rounded-md p-1.5 text-ink-2 hover:bg-sunk" aria-label="Close"><X size={18} /></button></div>
      <div className="flex-1 overflow-y-auto px-5 py-4">{children}</div>
    </aside>
  )
}

/* Plain-language help for specialist terms, inline where they appear. */
export const Term = ({ children, explain }: { children: ReactNode; explain: string }) => (
  <abbr title={explain} className="cursor-help underline decoration-dotted decoration-muted underline-offset-[3px]">{children}</abbr>
)
