/* Design system v2 components (docs/design/ux-redesign-phase1.md). Render inside a [data-ui="v2"] scope.
   Motion rules (Emil Kowalski): verdicts appear instantly; press feedback scale(0.97); drawers 220 ms; irreversible
   actions use hold-to-confirm instead of a confirm dialog. Status never relies on colour alone. */
import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { AlertTriangle, Ban, Check, ChevronDown, CircleDashed, CloudOff, Loader2, Lock, Pause, RefreshCw, Search, X } from 'lucide-react'
import { createHold } from '../lib/hold'
import type { QualityStatus } from '../api/types'

const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(' ')

/* ── Buttons ─────────────────────────────────────────────────────────────── */
type Variant = 'primary' | 'secondary' | 'ghost' | 'danger'
export function Button({ children, variant = 'secondary', size = 'md', loading, className, disabled, ...rest }:
  { children: ReactNode; variant?: Variant; size?: 'sm' | 'md' | 'lg'; loading?: boolean } & React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button {...rest} disabled={disabled || loading} aria-busy={loading || undefined}
      className={cx('v2-press inline-flex items-center justify-center gap-2 rounded-lg font-semibold disabled:cursor-not-allowed',
        size === 'sm' && 'h-8 px-3 text-[13px]', size === 'md' && 'h-10 px-4 text-[14px]', size === 'lg' && 'h-13 px-5 text-[16px]',
        variant === 'primary' && 'bg-ink text-panel hover:opacity-90 disabled:opacity-40',
        variant === 'secondary' && 'border border-line-strong bg-panel text-ink hover:border-ink-2 disabled:text-muted disabled:hover:border-line-strong',
        variant === 'ghost' && 'text-ink-2 hover:bg-sunk disabled:text-muted',
        variant === 'danger' && 'bg-block-strong text-white hover:opacity-90 disabled:opacity-40',
        className)}>
      {loading && <Loader2 size={size === 'lg' ? 18 : 15} className="animate-spin" aria-hidden />}{children}
    </button>
  )
}

/** Press and hold for irreversible actions. Releasing early cancels. Works with pointer and with Enter/Space held. */
export function HoldButton({ label, holdingLabel = 'Keep holding…', onConfirm, disabled, reason, tone = 'ink' }:
  { label: string; holdingLabel?: string; onConfirm: () => void; disabled?: boolean; reason?: ReactNode; tone?: 'ink' | 'block' }) {
  const [holding, setHolding] = useState(false)
  const confirm = useRef(onConfirm); confirm.current = onConfirm
  const hold = useRef(createHold(() => { setHolding(false); confirm.current() }))
  const hint = useId()
  const start = () => { if (disabled) return; setHolding(true); hold.current.start() }
  const stop = () => { setHolding(false); hold.current.cancel() }
  useEffect(() => () => hold.current.cancel(), [])
  return (
    <div>
      <button type="button" disabled={disabled} data-holding={holding} aria-describedby={hint}
        onPointerDown={start} onPointerUp={stop} onPointerLeave={stop} onPointerCancel={stop} onContextMenu={e => e.preventDefault()}
        onKeyDown={e => { if ((e.key === 'Enter' || e.key === ' ') && !e.repeat) { e.preventDefault(); start() } }} onKeyUp={stop} onBlur={stop}
        className={cx('v2-hold v2-press relative h-12 w-full touch-none select-none overflow-hidden rounded-lg px-5 text-[15px] font-semibold text-white disabled:cursor-not-allowed disabled:opacity-40',
          tone === 'block' ? 'bg-block-strong' : 'bg-ink')}>
        <span className="v2-hold-fill absolute inset-0 bg-black/35" aria-hidden />
        <span className={cx('relative', tone === 'ink' && 'text-panel')}>{holding ? holdingLabel : label}</span>
      </button>
      <p id={hint} className="mt-1.5 text-[12.5px] text-muted">
        {disabled && reason ? <span className="inline-flex items-center gap-1.5"><Lock size={12} aria-hidden />{reason}</span> : 'Press and hold to confirm. Release to cancel.'}
      </p>
    </div>
  )
}

/* ── The instruction band: the product's one decision pattern ──────────────
   What happened (one word or phrase) · what to do physically · why, in plain words · evidence, collapsed. */
export type BandTone = 'pass' | 'hold' | 'block' | 'prov' | 'retake'
const BAND: Record<BandTone, { box: string; icon: ReactNode; sub: string }> = {
  pass: { box: 'bg-pass-strong text-white', icon: <Check size={30} strokeWidth={3} />, sub: 'text-white' },   // 90% white measured 4.3:1 on green; solid white ≈5:1
  hold: { box: 'bg-hold-strong text-[#16191d]', icon: <Pause size={30} strokeWidth={3} />, sub: 'text-[#16191d]/80' },
  block: { box: 'bg-block-strong text-white', icon: <Ban size={30} strokeWidth={3} />, sub: 'text-white/90' },
  prov: { box: 'bg-prov-soft text-prov', icon: <CloudOff size={28} strokeWidth={2.5} />, sub: 'text-prov' },
  retake: { box: 'bg-panel text-ink', icon: <RefreshCw size={26} strokeWidth={2.5} />, sub: 'text-ink-2' },
}
export function Band({ tone, word, instruction, why, evidence, actions, compact }:
  { tone: BandTone; word: string; instruction: ReactNode; why?: ReactNode; evidence?: ReactNode; actions?: ReactNode; compact?: boolean }) {
  const [open, setOpen] = useState(false)
  const id = useId()
  const t = BAND[tone]
  return (
    <section aria-live="assertive" aria-atomic="true" aria-label={word} className="overflow-hidden rounded-xl border border-line bg-panel">
      {tone === 'prov' && <div className="v2-edge-prov h-1.5" aria-hidden />}
      <div className={cx('flex gap-4', compact ? 'p-4' : 'p-5 sm:p-6', t.box)}>
        <div className="mt-0.5 shrink-0" aria-hidden>{t.icon}</div>
        <div className="min-w-0 flex-1">
          <p className={cx('font-bold tracking-tight', compact ? 'text-[22px] leading-tight' : 'text-[30px] leading-none')}>{word}</p>
          <p className={cx('mt-2 font-semibold', compact ? 'text-[15px]' : 'text-[18px] leading-snug')}>{instruction}</p>
          {why && <p className={cx('mt-1.5 text-[14.5px]', t.sub)}>{why}</p>}
        </div>
      </div>
      {(evidence || actions) && (
        <div className="flex flex-wrap items-center gap-2 border-t border-line px-4 py-2.5">
          {actions}
          {evidence && <button type="button" onClick={() => setOpen(o => !o)} aria-expanded={open} aria-controls={id}
            className="v2-press ml-auto inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-[13px] font-semibold text-ink-2 hover:bg-sunk">
            Evidence <ChevronDown size={15} className={cx('transition-transform duration-200', open && 'rotate-180')} aria-hidden /></button>}
        </div>
      )}
      {evidence && <div id={id} hidden={!open} className="border-t border-line bg-ground px-5 py-4 text-[13.5px]">{evidence}</div>}
    </section>
  )
}

/* ── Status words: shape + word, never colour alone. Normal states stay neutral (ISA-101). ───────────────────── */
const Q: Record<QualityStatus, { label: string; cls: string; icon: ReactNode }> = {
  PASS: { label: 'Pass', cls: 'text-ink-2', icon: <Check size={14} strokeWidth={3} aria-hidden /> },
  HOLD: { label: 'On hold', cls: 'text-hold', icon: <Pause size={14} strokeWidth={3} aria-hidden /> },
  REJECT: { label: 'Rejected', cls: 'text-block', icon: <X size={14} strokeWidth={3} aria-hidden /> },
  UNINSPECTED: { label: 'Awaiting inspection', cls: 'text-muted', icon: <CircleDashed size={14} strokeWidth={2.5} aria-hidden /> },
}
export const QualityWord = ({ q }: { q: QualityStatus }) => <span className={cx('inline-flex items-center gap-1.5 font-semibold', Q[q].cls)}>{Q[q].icon}{Q[q].label}</span>

export type TagTone = 'neutral' | 'hold' | 'block' | 'pass' | 'prov' | 'accent'
export function Tag({ children, tone = 'neutral' }: { children: ReactNode; tone?: TagTone }) {
  return <span className={cx('inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[12.5px] font-semibold',
    tone === 'neutral' && 'bg-sunk text-ink-2', tone === 'hold' && 'bg-hold-soft text-hold', tone === 'block' && 'bg-block-soft text-block',
    tone === 'pass' && 'bg-pass-soft text-pass', tone === 'prov' && 'bg-prov-soft text-prov', tone === 'accent' && 'bg-accent-soft text-accent')}>{children}</span>
}

/** Identifiers (serials, labels, codes) in the Mono cut. */
export const Id = ({ children, className }: { children: ReactNode; className?: string }) => <span className={cx('font-mono text-[0.94em] tracking-tight', className)}>{children}</span>

/** Plain-language help for a specialist term, where it appears. */
export const Term = ({ children, explain }: { children: ReactNode; explain: string }) => (
  <abbr title={explain} className="cursor-help underline decoration-dotted decoration-muted underline-offset-[3px]">{children}</abbr>
)

/* ── States ──────────────────────────────────────────────────────────────── */
export const SkeletonRows = ({ rows = 8, cols = 5 }: { rows?: number; cols?: number }) => (
  <div className="divide-y divide-line" aria-busy="true" role="status" aria-label="Loading">
    {Array.from({ length: rows }).map((_, r) => (
      <div key={r} className="flex gap-6 px-4 py-3">{Array.from({ length: cols }).map((_, c) => <div key={c} className="v2-skeleton h-4" style={{ width: `${[18, 12, 10, 16, 14][c % 5]}%` }} />)}</div>
    ))}
  </div>
)
export function EmptyState({ title, children, action }: { title: string; children: ReactNode; action?: ReactNode }) {
  return <div className="px-6 py-12 text-center"><p className="text-[17px] font-semibold">{title}</p><div className="mx-auto mt-1.5 max-w-md text-[14.5px] text-ink-2">{children}</div>{action && <div className="mt-4">{action}</div>}</div>
}
export function ErrorState({ what, detail, onRetry }: { what: string; detail?: ReactNode; onRetry?: () => void }) {
  return (
    <div className="flex items-start gap-3 rounded-xl border border-block/30 bg-block-soft px-5 py-4" role="alert">
      <AlertTriangle className="mt-0.5 shrink-0 text-block" size={20} aria-hidden />
      <div className="flex-1"><p className="font-semibold text-block">Couldn't load {what}</p>
        <p className="text-[14px] text-ink-2">{detail ?? 'The server didn\'t answer. Nothing was changed. Check the network, then try again; if it keeps failing, tell your supervisor.'}</p></div>
      {onRetry && <Button size="sm" onClick={onRetry}><RefreshCw size={14} aria-hidden />Try again</Button>}
    </div>
  )
}
/** Why an action isn't available to this person, before they try it. */
export const Restricted = ({ children }: { children: ReactNode }) => (
  <p className="inline-flex items-center gap-2 rounded-lg bg-sunk px-3 py-2 text-[13.5px] text-ink-2"><Lock size={14} className="shrink-0" aria-hidden />{children}</p>
)

/* ── Layout ──────────────────────────────────────────────────────────────── */
export const Page = ({ title, sub, actions, children }: { title: ReactNode; sub?: ReactNode; actions?: ReactNode; children: ReactNode }) => (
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

/** Scan-first input: a wedge or Bluetooth scanner types into it and presses Enter. Clears after each submit. */
export function ScanField({ label, placeholder, onSubmit, autoFocus, big, hint = 'A handheld scanner types into this field and presses Enter for you.', disabled }:
  { label: string; placeholder: string; onSubmit: (v: string) => void; autoFocus?: boolean; big?: boolean; hint?: ReactNode; disabled?: boolean }) {
  const [v, setV] = useState('')
  const id = useId()
  return (
    <form onSubmit={e => { e.preventDefault(); if (v.trim()) { onSubmit(v.trim()); setV('') } }}>
      <label htmlFor={id} className="mb-1.5 block text-[14px] font-semibold">{label}</label>
      <div className="flex gap-2">
        <div className="relative flex-1">
          <Search size={18} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-muted" aria-hidden />
          <input id={id} autoFocus={autoFocus} disabled={disabled} value={v} onChange={e => setV(e.target.value)} placeholder={placeholder} spellCheck={false} autoComplete="off" autoCapitalize="characters"
            className={cx('w-full rounded-lg border border-line-strong bg-panel pl-11 pr-3 font-mono tracking-tight text-ink outline-none focus:border-accent disabled:bg-sunk', big ? 'h-13 text-[17px]' : 'h-11 text-[15px]')} />
        </div>
        <Button variant="primary" size={big ? 'lg' : 'md'} type="submit" disabled={disabled}>Go</Button>
      </div>
      {hint && <p className="mt-1.5 text-[12.5px] text-muted">{hint}</p>}
    </form>
  )
}

/** Side panel for an object's detail. Non-modal: the page behind stays usable. Escape closes it. */
export function Drawer({ open, onClose, title, children, top = 0 }: { open: boolean; onClose: () => void; title: ReactNode; children: ReactNode; top?: number }) {
  const close = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    if (!open) return
    close.current?.focus()
    const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k)
  }, [open, onClose])
  return (
    <aside data-open={open} aria-hidden={!open} aria-label="Details" style={{ top }}
      className="v2-drawer fixed bottom-0 right-0 z-30 flex w-full max-w-[440px] flex-col border-l border-line bg-panel shadow-[0_8px_40px_-12px_rgba(20,24,30,0.28)]">
      <div className="flex items-center justify-between border-b border-line px-5 py-3.5">
        <div className="min-w-0 text-[17px] font-semibold">{title}</div>
        <button ref={close} type="button" onClick={onClose} className="v2-press rounded-md p-1.5 text-ink-2 hover:bg-sunk" aria-label="Close details"><X size={18} aria-hidden /></button>
      </div>
      <div className="flex-1 overflow-y-auto px-5 py-4">{children}</div>
    </aside>
  )
}
