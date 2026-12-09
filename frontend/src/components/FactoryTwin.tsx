// Minimal isometric "factory twin" of the line: heat → machining → inspection → packing → dock.
// Pure SVG (no 3D runtime). Hotspots are HTML overlays positioned from the same projection, so
// labels stay crisp and accessible. The scene is illustrative; the numbers on it come from the API.
import type { ReactNode } from 'react'
import { cx, Dot, type Tone } from './ui'

const S = 24, OX = 168, OY = 70, VW = 660, VH = 420
type P3 = [number, number, number]
const P = ([x, y, z]: P3) => [OX + (x - y) * 0.866 * S, OY + (x + y) * 0.5 * S - z * S] as const
const pts = (a: P3[]) => a.map(p => P(p).map(n => n.toFixed(1)).join(',')).join(' ')

type Palette = { top: string; left: string; right: string; stroke?: string }
const WHITE: Palette = { top: '#ffffff', left: '#eef1f5', right: '#dde3ea', stroke: '#cfd6df' }
const STEEL: Palette = { top: '#e9edf2', left: '#d5dbe3', right: '#c3cbd5', stroke: '#b9c2cd' }
const AMBER: Palette = { top: '#fcc865', left: '#f59e0b', right: '#d98306' }
const TEAL: Palette = { top: '#5fd3c8', left: '#0a978c', right: '#077a71' }
const GLASS: Palette = { top: '#e6f6f4', left: '#cfeeea', right: '#b8e3de', stroke: '#9fd6cf' }

function Box({ at: [x, y, z], size: [w, d, h], c = WHITE, opacity }: { at: P3; size: P3; c?: Palette; opacity?: number }) {
  const sw = c.stroke ? 0.8 : 0
  return (
    <g opacity={opacity} strokeLinejoin="round">
      <polygon points={pts([[x, y + d, z], [x + w, y + d, z], [x + w, y + d, z + h], [x, y + d, z + h]])} fill={c.left} stroke={c.stroke} strokeWidth={sw} />
      <polygon points={pts([[x + w, y, z], [x + w, y + d, z], [x + w, y + d, z + h], [x + w, y, z + h]])} fill={c.right} stroke={c.stroke} strokeWidth={sw} />
      <polygon points={pts([[x, y, z + h], [x + w, y, z + h], [x + w, y + d, z + h], [x, y + d, z + h]])} fill={c.top} stroke={c.stroke} strokeWidth={sw} />
    </g>
  )
}

export type Station = 'heat' | 'machining' | 'inspection' | 'packing' | 'dock'
const ANCHOR: Record<Station, P3> = {
  heat: [1.7, 2.2, 4.2], machining: [5.4, 2.2, 3.0], inspection: [9.6, 2.9, 3.6], packing: [13.1, 2.4, 2.4], dock: [17.6, 2.6, 3.0],
}
export const anchorPct = (s: Station) => { const [x, y] = P(ANCHOR[s]); return { left: `${(x / VW) * 100}%`, top: `${(y / VH) * 100}%` } }

export type Hotspot = { station: Station; label: ReactNode; tone?: Tone; side?: 'left' | 'right'; dy?: number }

export function FactoryTwin({ hotspots = [], className, focus }: { hotspots?: Hotspot[]; className?: string; focus?: Station }) {
  const dim = (s: Station) => (focus && focus !== s ? 0.55 : 1)
  return (
    <div className={cx('relative w-full select-none', className)} style={{ aspectRatio: `${VW} / ${VH}` }}>
      <div className="studio-glow pointer-events-none absolute inset-[-8%]" aria-hidden />
      <svg viewBox={`0 0 ${VW} ${VH}`} className="relative h-full w-full" role="img" aria-label="Illustrative isometric production line: heat furnace, machining, inspection, packing, truck dock">
        <defs>
          <linearGradient id="ft-beam" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#0a978c" stopOpacity=".45" /><stop offset="1" stopColor="#0a978c" stopOpacity="0" /></linearGradient>
          <filter id="ft-soft" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="6" /></filter>
        </defs>
        {/* floor + soft contact shadow */}
        <polygon points={pts([[-0.6, 0.2, 0], [21.6, 0.2, 0], [21.6, 6.2, 0], [-0.6, 6.2, 0]])} fill="#0f1216" opacity=".05" filter="url(#ft-soft)" transform="translate(0 8)" />
        <Box at={[-0.6, 0.2, -0.35]} size={[22.2, 6, 0.35]} c={{ top: '#f7f8fa', left: '#e4e8ed', right: '#d6dce3', stroke: '#d9dee5' }} />
        {/* floor lane markings */}
        {[0, 1].map(i => <polygon key={i} points={pts([[0, 1.2 + i * 3.6, 0.01], [21, 1.2 + i * 3.6, 0.01], [21, 1.28 + i * 3.6, 0.01], [0, 1.28 + i * 3.6, 0.01]])} fill="#f59e0b" opacity=".55" />)}

        {/* conveyor running the length of the line */}
        <Box at={[1, 2.6, 0]} size={[15.4, 0.9, 0.55]} c={STEEL} />
        <polygon points={pts([[1, 2.72, 0.56], [16.4, 2.72, 0.56], [16.4, 3.38, 0.56], [1, 3.38, 0.56]])} fill="#9aa5b2" opacity=".55" />
        {[3.2, 7.4, 11.6].map(x => <Box key={x} at={[x, 2.8, 0.56]} size={[0.6, 0.5, 0.35]} c={{ top: '#c9d1da', left: '#aab4bf', right: '#95a0ac' }} />)}

        {/* HEAT — furnace */}
        <g opacity={dim('heat')}>
          <Box at={[0.4, 1.4, 0]} size={[2.6, 2.6, 2.9]} c={WHITE} />
          <Box at={[0.9, 4.0, 0.7]} size={[1.6, 0.12, 1.1]} c={AMBER} />
          <Box at={[1.2, 1.9, 2.9]} size={[0.9, 0.9, 1.1]} c={WHITE} />
          <Box at={[0.4, 1.4, 2.75]} size={[2.6, 2.6, 0.15]} c={AMBER} />
        </g>

        {/* MACHINING — CNC cell */}
        <g opacity={dim('machining')}>
          <Box at={[4.2, 1.3, 0]} size={[3.0, 2.9, 2.3]} c={WHITE} />
          <Box at={[4.7, 4.2, 0.7]} size={[2.0, 0.08, 1.15]} c={GLASS} />
          <Box at={[7.2, 1.7, 1.2]} size={[0.1, 0.7, 0.7]} c={{ top: '#2a313d', left: '#2a313d', right: '#3a4350' }} />
          <Box at={[6.6, 1.5, 2.3]} size={[0.35, 0.35, 0.9]} c={STEEL} />
          <Box at={[6.6, 1.5, 3.2]} size={[0.35, 0.35, 0.18]} c={TEAL} />
        </g>

        {/* INSPECTION — camera arch with scan beam */}
        <g opacity={dim('inspection')}>
          <Box at={[9.0, 1.8, 0]} size={[0.45, 0.45, 3.0]} c={WHITE} />
          <Box at={[9.0, 3.9, 0]} size={[0.45, 0.45, 3.0]} c={WHITE} />
          <Box at={[9.0, 1.8, 3.0]} size={[0.45, 2.55, 0.45]} c={WHITE} />
          <polygon points={pts([[9.05, 2.9, 2.95], [9.4, 2.9, 2.95], [9.9, 3.5, 0.6], [8.6, 3.5, 0.6]])} fill="url(#ft-beam)" />
          <Box at={[8.95, 2.75, 2.7]} size={[0.55, 0.6, 0.35]} c={{ top: '#3a4350', left: '#2a313d', right: '#1d222a' }} />
          <Box at={[9.15, 2.9, 2.62]} size={[0.2, 0.25, 0.08]} c={TEAL} />
        </g>

        {/* PACKING — sealed crates */}
        <g opacity={dim('packing')}>
          {([[12.2, 1.2, 0], [13.6, 1.2, 0], [12.2, 4.1, 0], [12.2, 1.2, 1.15]] as P3[]).map((a, i) => (
            <g key={i}>
              <Box at={a} size={[1.25, 1.25, 1.1]} c={WHITE} />
              <polygon points={pts([[a[0] + 0.52, a[1], a[2] + 1.11], [a[0] + 0.73, a[1], a[2] + 1.11], [a[0] + 0.73, a[1] + 1.25, a[2] + 1.11], [a[0] + 0.52, a[1] + 1.25, a[2] + 1.11]])} fill="#f59e0b" />
              <polygon points={pts([[a[0] + 0.52, a[1] + 1.25, a[2]], [a[0] + 0.73, a[1] + 1.25, a[2]], [a[0] + 0.73, a[1] + 1.25, a[2] + 1.1], [a[0] + 0.52, a[1] + 1.25, a[2] + 1.1]])} fill="#d98306" />
            </g>
          ))}
        </g>

        {/* DOCK — trailer + cab */}
        <g opacity={dim('dock')}>
          <Box at={[16.0, 1.3, 0]} size={[0.15, 3.8, 0.5]} c={STEEL} />
          <Box at={[16.4, 1.6, 0.35]} size={[3.6, 2.4, 2.3]} c={WHITE} />
          <polygon points={pts([[16.4, 4.0, 0.75], [20.0, 4.0, 0.75], [20.0, 4.0, 0.95], [16.4, 4.0, 0.95]])} fill="#0a978c" />
          <Box at={[20.1, 1.8, 0.35]} size={[1.3, 2.0, 1.5]} c={WHITE} />
          <Box at={[21.35, 2.05, 1.05]} size={[0.06, 1.5, 0.6]} c={GLASS} />
          {[[17.0, 4.0], [19.2, 4.0], [20.7, 3.8]].map(([x, y], i) => <Box key={i} at={[x, y, 0]} size={[0.55, 0.18, 0.5]} c={{ top: '#3a4350', left: '#2a313d', right: '#1d222a' }} />)}
        </g>
      </svg>

      {hotspots.map((h, i) => {
        const a = anchorPct(h.station)
        // Labels on the right third of the scene open leftwards so they never run past the card edge.
        const right = (h.side ?? (parseFloat(a.left) > 60 ? 'left' : 'right')) === 'right'
        return (
          <div key={i} className="rise pointer-events-none absolute" style={{ left: a.left, top: `calc(${a.top} + ${h.dy ?? 0}px)`, animationDelay: `${i * 60}ms` }}>
            <span className="absolute -translate-x-1/2 -translate-y-1/2"><span className="block size-3 rounded-full border-2 border-white shadow" style={{ background: `var(--${h.tone ?? 'accent'})` }} /></span>
            <span className={cx('absolute top-0 h-px w-7 -translate-y-1/2 bg-ink/25', right ? 'left-2' : 'right-2')} />
            <span className={cx('glass glass-strong absolute top-0 flex -translate-y-1/2 items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-1 font-mono text-[11.5px] text-ink', right ? 'left-9' : 'right-9')}>
              <Dot tone={h.tone ?? 'accent'} />{h.label}
            </span>
          </div>
        )
      })}
    </div>
  )
}

/** Small trailer at the dock with one slot per crate: loaded (teal) and waiting at the dock (outline). */
export function TruckMini({ loaded, waiting, className }: { loaded: number; waiting: number; className?: string }) {
  const n = Math.min(8, loaded + waiting), w = 3.2 / Math.max(4, n)
  return (
    <svg viewBox="385 200 210 195" className={className} role="img" aria-label={`Trailer: ${loaded} crate${loaded === 1 ? '' : 's'} loaded, ${waiting} waiting at the dock`}>
      <Box at={[15.6, 1.0, -0.2]} size={[6.2, 4.6, 0.2]} c={{ top: '#f7f8fa', left: '#e4e8ed', right: '#d6dce3', stroke: '#d9dee5' }} />
      <Box at={[16.4, 1.6, 0.35]} size={[3.6, 2.4, 2.3]} c={WHITE} />
      {Array.from({ length: n }, (_, i) => {
        const x = 16.6 + i * (3.2 / Math.max(4, n)) + (n < 4 ? (4 - n) * w / 2 : 0), on = i < loaded
        return <polygon key={i} points={pts([[x, 4.0, 1.0], [x + w * 0.8, 4.0, 1.0], [x + w * 0.8, 4.0, 1.9], [x, 4.0, 1.9]])} fill={on ? '#0a978c' : '#f3f5f8'} stroke={on ? '#077a71' : '#8f9aa8'} strokeWidth="1.1" strokeDasharray={on ? undefined : '2 2'} />
      })}
      <Box at={[20.1, 1.8, 0.35]} size={[1.3, 2.0, 1.5]} c={WHITE} />
      <Box at={[21.35, 2.05, 1.05]} size={[0.06, 1.5, 0.6]} c={GLASS} />
      {[[17.0, 4.0], [19.2, 4.0], [20.7, 3.8]].map(([x, y], i) => <Box key={i} at={[x, y, 0]} size={[0.55, 0.18, 0.5]} c={{ top: '#3a4350', left: '#2a313d', right: '#1d222a' }} />)}
    </svg>
  )
}

/** One sealed crate with its tape band, for empty states on the packing screen. */
export function CrateMini({ className }: { className?: string }) {
  const a: P3 = [0, 0, 0]
  return (
    <svg viewBox="100 20 140 120" className={className} aria-hidden>
      <Box at={[-0.4, -0.4, -0.15]} size={[2.6, 2.6, 0.15]} c={{ top: '#f3f5f8', left: '#e4e8ed', right: '#d6dce3' }} />
      <Box at={a} size={[1.8, 1.8, 1.5]} c={WHITE} />
      <polygon points={pts([[0.78, 0, 1.51], [1.02, 0, 1.51], [1.02, 1.8, 1.51], [0.78, 1.8, 1.51]])} fill="#f59e0b" />
      <polygon points={pts([[0.78, 1.8, 0], [1.02, 1.8, 0], [1.02, 1.8, 1.5], [0.78, 1.8, 1.5]])} fill="#d98306" />
      <polygon points={pts([[1.8, 0.5, 0.5], [1.8, 1.3, 0.5], [1.8, 1.3, 1.0], [1.8, 0.5, 1.0]])} fill="#ffffff" stroke="#0a978c" strokeWidth="1" />
    </svg>
  )
}
