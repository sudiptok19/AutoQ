import clsx from 'clsx'
import { type ButtonHTMLAttributes, type ReactNode, type InputHTMLAttributes, type SelectHTMLAttributes, useEffect } from 'react'
import { createPortal } from 'react-dom'
import { X, Loader2, FlaskConical, Info } from 'lucide-react'

export const cx = clsx

/* ── Tone system: status colours carry meaning, nothing else uses them ── */
export type Tone = 'pass' | 'hold' | 'reject' | 'prov' | 'info' | 'accent' | 'neutral'
const toneText: Record<Tone, string> = {
  pass: 'text-pass', hold: 'text-hold', reject: 'text-reject', prov: 'text-prov', info: 'text-info', accent: 'text-accent', neutral: 'text-ink-2',
}
export const toneVar: Record<Tone, string> = {
  pass: 'var(--pass)', hold: 'var(--hold)', reject: 'var(--reject)', prov: 'var(--prov)', info: 'var(--info)', accent: 'var(--accent)', neutral: 'var(--muted)',
}

const STATUS_TONE: Record<string, Tone> = {
  PASS: 'pass', ACTIVE: 'pass', ACCEPTED: 'pass', INTACT: 'pass', CLEARED: 'pass', SEALED: 'info', DELIVERED: 'pass', APPROVED: 'pass', RELEASED: 'pass', COMPLETED: 'pass', READY: 'pass', OK: 'pass',
  HOLD: 'hold', HELD: 'hold', CONTAINMENT_ACTIVE: 'hold', SEAL_REVIEW: 'hold', SUSPICIOUS: 'reject', UNVERIFIABLE: 'hold', WARN: 'hold', COLLECTING: 'hold', DRAFT: 'hold',
  REJECT: 'reject', REVOKED: 'reject', BLOCKED: 'reject', FAIL: 'reject', QUARANTINED: 'reject', CONFLICT: 'reject',
  PROVISIONAL_OFFLINE: 'prov', PROVISIONAL_ACCEPT: 'prov',
  UNINSPECTED: 'neutral', OPEN: 'info', LOADED: 'info', IN_TRANSIT: 'info', CLOSED: 'info', SKIP: 'neutral', DUPLICATE: 'neutral',
}
export const toneOf = (s?: string | null): Tone => (s && STATUS_TONE[s]) || 'neutral'

export function Dot({ tone, pulse }: { tone: Tone; pulse?: boolean }) {
  return <span className={cx('inline-block size-1.5 shrink-0 rounded-full', pulse && 'pulse-dot')} style={{ background: toneVar[tone], ['--c' as any]: toneVar[tone] }} />
}

export function Pill({ tone = 'neutral', children, className, title }: { tone?: Tone; children: ReactNode; className?: string; title?: string }) {
  return (
    <span title={title} className={cx('inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border px-2 py-0.5 font-mono text-[11px] font-medium leading-4', toneText[tone], className)}
      style={{ borderColor: `color-mix(in srgb, ${toneVar[tone]} 28%, transparent)`, background: `color-mix(in srgb, ${toneVar[tone]} 9%, var(--glass-strong))` }}>
      {children}
    </span>
  )
}

export function Status({ value, pulse }: { value?: string | null; pulse?: boolean }) {
  if (!value) return <span className="text-muted">—</span>
  const t = toneOf(value)
  return <Pill tone={t}><Dot tone={t} pulse={pulse} />{value.replaceAll('_', ' ')}</Pill>
}

/** Visible honesty: anything simulated, uncalibrated or provisional gets labelled. */
export function Honesty({ kind, children }: { kind: 'synthetic' | 'uncalibrated' | 'mock' | 'provisional' | 'not-probability'; children?: ReactNode }) {
  const map = {
    synthetic: { label: 'SYNTHETIC', tip: 'Generated or fixture data — not from a production line.' },
    uncalibrated: { label: 'UNCALIBRATED', tip: 'No measured calibration for this method/profile. Fails safe to HOLD.' },
    mock: { label: 'MOCK API', tip: 'Running against the in-browser mock backend that follows docs/CONTRACT.md.' },
    provisional: { label: 'PROVISIONAL', tip: 'Decided on-device without current server state. Not authoritative until synced.' },
    'not-probability': { label: 'RAW SCORE', tip: 'Method-specific anomaly score in [0,1]. Not a probability of defect.' },
  }[kind]
  return (
    <span title={map.tip} className="inline-flex items-center gap-1 rounded-full border border-line bg-surface-2/80 px-2 py-px font-mono text-[10px] tracking-wider text-muted">
      {kind === 'synthetic' || kind === 'mock' ? <FlaskConical size={10} /> : <Info size={10} />}
      {children ?? map.label}
    </span>
  )
}

type BtnVariant = 'primary' | 'secondary' | 'ghost' | 'danger'
export function Button({ variant = 'secondary', size = 'md', loading, className, children, ...p }:
  ButtonHTMLAttributes<HTMLButtonElement> & { variant?: BtnVariant; size?: 'sm' | 'md' | 'lg'; loading?: boolean }) {
  return (
    <button {...p} disabled={p.disabled || loading}
      className={cx(
        'inline-flex select-none items-center justify-center gap-2 whitespace-nowrap rounded-full font-medium transition-[background,border,color,transform,box-shadow] duration-[120ms] ease-out active:scale-[.97] disabled:pointer-events-none disabled:opacity-45',
        size === 'sm' && 'h-8 px-3 text-xs', size === 'md' && 'h-10 px-4 text-[13px]', size === 'lg' && 'h-12 px-6 text-[15px]',
        variant === 'primary' && 'bg-accent text-accent-ink shadow-[0_6px_18px_-6px_var(--accent)] hover:brightness-110',
        variant === 'secondary' && 'border border-[var(--glass-edge)] bg-[var(--glass-strong)] text-ink shadow-[var(--glass-shadow)] hover:bg-surface',
        variant === 'ghost' && 'text-ink-2 hover:bg-surface-2 hover:text-ink',
        variant === 'danger' && 'bg-reject text-white shadow-[0_6px_18px_-6px_var(--reject)] hover:brightness-110',
        className)}>
      {loading && <Loader2 size={14} className="animate-spin" />}
      {children}
    </button>
  )
}

export function Card({ className, children, ...p }: { className?: string; children: ReactNode } & React.HTMLAttributes<HTMLDivElement>) {
  return <div {...p} className={cx('glass rounded-[20px]', className)}>{children}</div>
}

export function CardHeader({ title, eyebrow, right, className }: { title: ReactNode; eyebrow?: ReactNode; right?: ReactNode; className?: string }) {
  return (
    <div className={cx('flex items-start justify-between gap-3 px-5 pb-2 pt-4', className)}>
      <div className="min-w-0">
        {eyebrow && <div className="eyebrow mb-0.5">{eyebrow}</div>}
        <div className="truncate text-[16px] font-medium tracking-tight">{title}</div>
      </div>
      {right && <div className="flex shrink-0 items-center gap-2">{right}</div>}
    </div>
  )
}

export function PageHeader({ eyebrow, title, description, actions }: { eyebrow?: string; title: ReactNode; description?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="mb-7 flex flex-wrap items-end justify-between gap-4">
      <div className="min-w-0">
        {eyebrow && <div className="eyebrow mb-1.5">{eyebrow}</div>}
        <h1 className="display text-[34px] leading-[1.15]">{title}</h1>
        {description && <p className="mt-2 max-w-2xl text-[13.5px] text-muted">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2 lg:flex-nowrap">{actions}</div>}
    </div>
  )
}

export function Stat({ label, value, tone = 'neutral', sub, icon }: { label: string; value: ReactNode; tone?: Tone; sub?: ReactNode; icon?: ReactNode }) {
  return (
    <Card className="relative overflow-hidden p-5">
      <div className="flex items-center justify-between"><span className="eyebrow">{label}</span><span className="text-muted">{icon}</span></div>
      <div className={cx('display mt-3 text-[40px] leading-none tabular-nums', tone !== 'neutral' && toneText[tone])}>{value}</div>
      {sub && <div className="mt-2 text-xs text-muted">{sub}</div>}
    </Card>
  )
}

export function Mono({ children, className }: { children: ReactNode; className?: string }) {
  return <span className={cx('font-mono text-[12px]', className)}>{children}</span>
}

export function Empty({ icon, title, children }: { icon?: ReactNode; title: string; children?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center gap-2 px-6 py-12 text-center">
      {icon && <div className="mb-1 text-muted">{icon}</div>}
      <div className="font-medium">{title}</div>
      {children && <div className="max-w-sm text-[13px] text-muted">{children}</div>}
    </div>
  )
}

export function Spinner({ label }: { label?: string }) {
  return <div className="flex items-center gap-2 p-6 text-muted"><Loader2 size={16} className="animate-spin" />{label ?? 'Loading…'}</div>
}

export function ErrorBox({ error }: { error: unknown }) {
  const e = error as any
  return (
    <div className="rounded-xl border px-3.5 py-3 text-[13px]" style={{ borderColor: 'color-mix(in srgb, var(--reject) 40%, transparent)', background: 'color-mix(in srgb, var(--reject) 8%, transparent)' }}>
      <div className="font-mono text-[11px] font-semibold text-reject">{e?.code ?? 'ERROR'}</div>
      <div className="mt-0.5 text-ink-2">{e?.message ?? String(error)}</div>
      {e?.details?.unmet && (
        <ul className="mt-1.5 list-inside list-disc text-xs text-muted">
          {e.details.unmet.map((u: any, i: number) => <li key={i}>{u.type}: {u.completed}/{u.required}</li>)}
        </ul>
      )}
      {e?.details?.blockers && (
        <ul className="mt-1.5 space-y-0.5 text-xs text-muted">
          {e.details.blockers.map((b: any, i: number) => <li key={i}><Mono className="text-reject">{b.code}</Mono> {b.message}</li>)}
        </ul>
      )}
    </div>
  )
}

export function Field({ label, hint, children }: { label: string; hint?: ReactNode; children: ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-xs font-medium text-ink-2">{label}</span>
      {children}
      {hint && <span className="mt-1 block text-[11.5px] text-muted">{hint}</span>}
    </label>
  )
}
const inputCls = 'h-10 w-full rounded-xl border border-line bg-[var(--glass-strong)] px-3.5 text-[13px] text-ink placeholder:text-muted transition-[border,box-shadow] duration-[120ms] focus:border-accent focus:shadow-[0_0_0_3px_var(--accent-soft)] focus:outline-none'
export function Input(p: InputHTMLAttributes<HTMLInputElement>) { return <input {...p} className={cx(inputCls, p.className)} /> }
export function Textarea(p: React.TextareaHTMLAttributes<HTMLTextAreaElement>) { return <textarea {...p} className={cx(inputCls, 'h-auto min-h-20 py-2', p.className)} /> }
export function Select({ children, ...p }: SelectHTMLAttributes<HTMLSelectElement>) { return <select {...p} className={cx(inputCls, 'pr-8', p.className)}>{children}</select> }

export function Modal({ open, onClose, title, children, width = 520 }: { open: boolean; onClose: () => void; title: ReactNode; children: ReactNode; width?: number }) {
  useEffect(() => {
    if (!open) return
    const h = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', h); return () => window.removeEventListener('keydown', h)
  }, [open, onClose])
  if (!open) return null
  // Portal to <body>: glass cards use backdrop-filter, which would otherwise trap this fixed overlay inside the card.
  return createPortal(
    <div className="fixed inset-0 z-[60] flex items-end justify-center bg-[#0f1216]/30 p-0 backdrop-blur-[6px] sm:items-center sm:p-6" onMouseDown={onClose}>
      <div className="rise max-h-[92vh] w-full overflow-auto rounded-t-3xl border border-[var(--glass-edge)] bg-surface shadow-2xl sm:rounded-3xl" style={{ maxWidth: width }} onMouseDown={e => e.stopPropagation()}>
        <div className="sticky top-0 z-10 flex items-center justify-between border-b border-line bg-surface px-6 py-4">
          <div className="font-semibold">{title}</div>
          <button onClick={onClose} className="rounded-md p-1 text-muted hover:bg-surface-2 hover:text-ink" aria-label="Close"><X size={16} /></button>
        </div>
        <div className="p-6">{children}</div>
      </div>
    </div>,
    document.body,
  )
}

export function Table({ head, children, className }: { head: ReactNode[]; children: ReactNode; className?: string }) {
  return (
    <div className={cx('overflow-x-auto', className)}>
      <table className="w-full border-collapse text-[13px]">
        <thead><tr className="border-b border-line/80">{head.map((h, i) => <th key={i} className="eyebrow whitespace-nowrap px-5 py-2.5 text-left font-normal">{h}</th>)}</tr></thead>
        <tbody className="[&>tr]:border-b [&>tr]:border-line [&>tr:last-child]:border-0 [&_td]:px-5 [&_td]:py-3">{children}</tbody>
      </table>
    </div>
  )
}

export function Segmented<T extends string>({ value, onChange, options }: { value: T; onChange: (v: T) => void; options: { value: T; label: ReactNode }[] }) {
  return (
    <div className="inline-flex rounded-full border border-line bg-surface-2/80 p-0.5">
      {options.map(o => (
        <button key={o.value} onClick={() => onChange(o.value)}
          className={cx('rounded-full px-3 py-1 text-xs font-medium transition', value === o.value ? 'bg-surface text-ink shadow-sm' : 'text-muted hover:text-ink')}>
          {o.label}
        </button>
      ))}
    </div>
  )
}

export const fmtTime = (iso?: string | null) => iso ? new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }) : '—'
export const fmtDateTime = (iso?: string | null) => iso ? new Date(iso).toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : '—'
export const ago = (iso?: string | null) => {
  if (!iso) return '—'
  const s = Math.round((Date.now() - new Date(iso).getTime()) / 1000)
  if (s < 60) return `${s}s ago`; if (s < 3600) return `${Math.round(s / 60)}m ago`; if (s < 86400) return `${Math.round(s / 3600)}h ago`
  return `${Math.round(s / 86400)}d ago`
}
