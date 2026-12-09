/* Small isometric drawings of component families, in the factory twin's white-steel-and-teal palette.
   The catalog stores no shape, so the family is read from the part name. These are illustrations, not drawings. */
import type { ReactNode } from 'react'

export type PartFamily = 'bracket' | 'gear' | 'shaft' | 'flange' | 'bearing' | 'fastener' | 'housing' | 'spring' | 'generic'

const RULES: [PartFamily, RegExp][] = [
  ['gear', /gear|sprocket|pinion|cog|spline/i],
  ['bearing', /bearing|bush|ring|race|seal ring/i],
  ['flange', /flange|hub|disc|disk|rotor|plate|washer/i],
  ['shaft', /shaft|axle|pin\b|rod|spindle|crank/i],
  ['fastener', /bolt|screw|stud|nut|fastener|rivet/i],
  ['housing', /housing|casing|case|cover|body|block|pump/i],
  ['spring', /spring|coil/i],
  ['bracket', /bracket|mount|arm|clamp|support|lever|knuckle/i],
]
export const partFamily = (name = ''): PartFamily => RULES.find(([, re]) => re.test(name))?.[0] ?? 'generic'
export const FAMILY_LABEL: Record<PartFamily, string> = {
  bracket: 'Bracket', gear: 'Gear', shaft: 'Shaft', flange: 'Flange / hub', bearing: 'Bearing / ring',
  fastener: 'Fastener', housing: 'Housing', spring: 'Spring', generic: 'Machined part',
}

const C = { top: '#ffffff', side: '#dfe5ec', dark: '#c5cdd7', stroke: '#9aa6b3', teal: '#0a978c', tealSoft: '#cfeeea', bore: '#3a4350' }
const SQ = 0.58 // flat-circle squash for the isometric view
const f = (n: number) => n.toFixed(1)

/** A flat outline (points around 0,0) extruded downwards by `t` px: a solid puck with a crisp top face. */
function Extrude({ pts, cx, cy, t, top = C.top, side = C.side }: { pts: [number, number][]; cx: number; cy: number; t: number; top?: string; side?: string }) {
  const poly = (dy: number) => pts.map(([x, y]) => `${f(cx + x)},${f(cy + y + dy)}`).join(' ')
  const steps = Math.max(2, Math.round(t / 1.5))
  return (
    <g strokeLinejoin="round">
      <polygon points={poly(t)} fill={side} stroke={C.stroke} strokeWidth="1.2" />
      {Array.from({ length: steps }, (_, i) => <polygon key={i} points={poly(t - (t * (i + 1)) / (steps + 1))} fill={side} />)}
      <polygon points={poly(0)} fill={top} stroke={C.stroke} strokeWidth="1.2" />
    </g>
  )
}
const ring = (r: number, n = 48): [number, number][] => Array.from({ length: n }, (_, i) => { const a = (i / n) * Math.PI * 2; return [Math.cos(a) * r, Math.sin(a) * r * SQ] })
function gearOutline(R: number, r: number, teeth: number): [number, number][] {
  const out: [number, number][] = []
  for (let i = 0; i < teeth; i++) {
    const a = (i / teeth) * Math.PI * 2, w = (Math.PI * 2) / teeth
    for (const [da, rad] of [[0, r], [w * 0.18, R], [w * 0.5, R], [w * 0.68, r]] as [number, number][])
      out.push([Math.cos(a + da) * rad, Math.sin(a + da) * rad * SQ])
  }
  return out
}
const Hole = ({ x, y, r, fill = C.bore }: { x: number; y: number; r: number; fill?: string }) => <ellipse cx={x} cy={y} rx={r} ry={r * SQ} fill={fill} stroke={C.stroke} strokeWidth="1" />

/* Isometric box helper for the prismatic parts. */
const S = 6, OX = 60, OY = 52
const P = (x: number, y: number, z: number): [number, number] => [OX + (x - y) * 0.866 * S, OY + (x + y) * 0.5 * S - z * S]
const pts = (a: [number, number, number][]) => a.map(p => P(...p).map(f).join(',')).join(' ')
function Box({ at: [x, y, z], size: [w, d, h], top = C.top, left = C.side, right = C.dark }: { at: [number, number, number]; size: [number, number, number]; top?: string; left?: string; right?: string }) {
  return (
    <g stroke={C.stroke} strokeWidth="1.1" strokeLinejoin="round">
      <polygon points={pts([[x, y + d, z], [x + w, y + d, z], [x + w, y + d, z + h], [x, y + d, z + h]])} fill={left} />
      <polygon points={pts([[x + w, y, z], [x + w, y + d, z], [x + w, y + d, z + h], [x + w, y, z + h]])} fill={right} />
      <polygon points={pts([[x, y, z + h], [x + w, y, z + h], [x + w, y + d, z + h], [x, y + d, z + h]])} fill={top} />
    </g>
  )
}

const DRAW: Record<PartFamily, () => ReactNode> = {
  gear: () => <>
    <Extrude pts={gearOutline(40, 33, 16)} cx={60} cy={56} t={12} />
    <ellipse cx={60} cy={56} rx={22} ry={22 * SQ} fill="none" stroke={C.dark} strokeWidth="1" />
    <Extrude pts={ring(13)} cx={60} cy={50} t={6} top={C.tealSoft} side={C.teal} />
    <Hole x={60} y={50} r={6} />
  </>,
  flange: () => <>
    <Extrude pts={ring(42)} cx={60} cy={58} t={9} />
    <Extrude pts={ring(20)} cx={60} cy={51} t={9} top={C.tealSoft} side={C.teal} />
    {Array.from({ length: 6 }, (_, i) => { const a = (i / 6) * Math.PI * 2 + 0.3; return <Hole key={i} x={60 + Math.cos(a) * 32} y={58 + Math.sin(a) * 32 * SQ} r={3.6} /> })}
    <Hole x={60} y={51} r={10} />
  </>,
  bearing: () => <>
    <Extrude pts={ring(42)} cx={60} cy={56} t={14} />
    <ellipse cx={60} cy={56} rx={33} ry={33 * SQ} fill={C.side} stroke={C.stroke} strokeWidth="1" />
    {Array.from({ length: 12 }, (_, i) => { const a = (i / 12) * Math.PI * 2; return <circle key={i} cx={60 + Math.cos(a) * 28} cy={56 + Math.sin(a) * 28 * SQ} r={4} fill={C.teal} stroke="#077a71" strokeWidth=".8" /> })}
    <Extrude pts={ring(22)} cx={60} cy={56} t={2} top={C.top} />
    <Hole x={60} y={56} r={15} />
  </>,
  shaft: () => {
    // A stepped shaft lying along the x axis of the isometric view.
    const seg = (x0: number, x1: number, r: number, top = C.top, side = C.side) => {
      const [ax, ay] = P(x0, 0, 4), [bx, by] = P(x1, 0, 4)
      const nx = 0.5 * r, ny = -0.866 * r // perpendicular to the axis on screen
      return <g stroke={C.stroke} strokeWidth="1.1">
        <polygon points={`${f(ax + nx)},${f(ay + ny)} ${f(bx + nx)},${f(by + ny)} ${f(bx - nx)},${f(by - ny)} ${f(ax - nx)},${f(ay - ny)}`} fill={side} />
        <polygon points={`${f(ax + nx * .45)},${f(ay + ny * .45)} ${f(bx + nx * .45)},${f(by + ny * .45)} ${f(bx + nx * .1)},${f(by + ny * .1)} ${f(ax + nx * .1)},${f(ay + ny * .1)}`} fill={top} stroke="none" />
        <ellipse cx={bx} cy={by} rx={r * 0.55} ry={r} transform={`rotate(30 ${f(bx)} ${f(by)})`} fill={top} />
      </g>
    }
    return <>
      {seg(-7, -3, 8)}{seg(-3, 4, 12, C.top, C.side)}{seg(4, 6, 15, C.tealSoft, C.teal)}{seg(6, 10, 9)}
      <polygon points={pts([[-2, -0.4, 5.9], [2.5, -0.4, 5.9], [2.5, 0.4, 5.9], [-2, 0.4, 5.9]])} fill={C.bore} />
    </>
  },
  fastener: () => {
    const hex: [number, number][] = Array.from({ length: 6 }, (_, i) => { const a = (i / 6) * Math.PI * 2 + Math.PI / 6; return [Math.cos(a) * 26, Math.sin(a) * 26 * SQ] })
    return <>
      <rect x={50} y={52} width={20} height={56} rx={3} fill={C.side} stroke={C.stroke} strokeWidth="1.1" />
      {Array.from({ length: 11 }, (_, i) => <line key={i} x1={50} y1={66 + i * 4} x2={70} y2={62 + i * 4} stroke={C.stroke} strokeWidth="1" />)}
      <ellipse cx={60} cy={108} rx={10} ry={10 * SQ} fill={C.dark} stroke={C.stroke} strokeWidth="1" />
      <Extrude pts={hex} cx={60} cy={34} t={16} />
      <Extrude pts={ring(9)} cx={60} cy={30} t={3} top={C.tealSoft} side={C.teal} />
    </>
  },
  housing: () => <>
    <Box at={[-6, -5, 0]} size={[11, 10, 6]} />
    <Box at={[-7, -6, -1]} size={[13, 12, 1]} top={C.side} />
    {(() => { const [x, y] = P(5, 0, 3); return <g>
      <ellipse cx={x} cy={y} rx={11} ry={17} transform={`rotate(-30 ${f(x)} ${f(y)})`} fill={C.tealSoft} stroke={C.teal} strokeWidth="1.4" />
      <ellipse cx={x} cy={y} rx={6} ry={9.5} transform={`rotate(-30 ${f(x)} ${f(y)})`} fill={C.bore} />
    </g> })()}
    {[[-4.5, -3.5], [3.5, -3.5], [-4.5, 3.5]].map(([a, b]) => { const [x, y] = P(a, b, 6); return <Hole key={`${a}${b}`} x={x} y={y} r={2.6} /> })}
  </>,
  spring: () => {
    const turns = 6, h = 66, top = 26
    const d = Array.from({ length: turns * 24 + 1 }, (_, i) => {
      const a = (i / 24) * Math.PI * 2, y = top + (i / (turns * 24)) * h
      return `${i ? 'L' : 'M'}${f(60 + Math.cos(a) * 26)},${f(y + Math.sin(a) * 26 * SQ * 0.6)}`
    }).join(' ')
    return <>
      <path d={d} fill="none" stroke={C.dark} strokeWidth="7" strokeLinecap="round" />
      <path d={d} fill="none" stroke={C.top} strokeWidth="4" strokeLinecap="round" />
      <ellipse cx={60} cy={top + h + 2} rx={28} ry={28 * SQ * 0.6} fill="none" stroke={C.teal} strokeWidth="2.4" />
    </>
  },
  bracket: () => <>
    <Box at={[-6, -4, 0]} size={[12, 8, 1.4]} />
    <Box at={[-6, -4, 1.4]} size={[1.6, 8, 8]} />
    <polygon points={pts([[-4.4, -0.4, 1.4], [2.5, -0.4, 1.4], [-4.4, -0.4, 7]])} fill={C.tealSoft} stroke={C.teal} strokeWidth="1.1" />
    {[[2.5, -2], [2.5, 2]].map(([a, b]) => { const [x, y] = P(a, b, 1.4); return <Hole key={b} x={x} y={y} r={3.4} /> })}
    {(() => { const [x, y] = P(-6, 0, 6.2); return <ellipse cx={x} cy={y} rx={3.2} ry={5} transform={`rotate(-30 ${f(x)} ${f(y)})`} fill={C.bore} /> })()}
  </>,
  generic: () => <>
    <Box at={[-5, -5, 0]} size={[10, 10, 6]} />
    {(() => { const [x, y] = P(0, 0, 6); return <Hole x={x} y={y} r={9} fill={C.teal} /> })()}
    <polyline points={pts([[-5, 6.4, 0], [5, 6.4, 0]])} fill="none" stroke={C.teal} strokeWidth="1" strokeDasharray="3 2" />
  </>,
}

/* The prismatic drawings are built in isometric space and land off-centre; this recentres them in the 120 frame. */
const FIT: Partial<Record<PartFamily, [number, number, number]>> = { bracket: [60, 26, 0.74], shaft: [66, 34, 0.84], housing: [60, 36, 0.8], generic: [60, 34, 0.86] }

export function PartGlyph({ name, family, size = 64, className, title }: { name?: string; family?: PartFamily; size?: number; className?: string; title?: string }) {
  const fam = family ?? partFamily(name)
  return (
    <svg viewBox="0 0 120 120" width={size} height={size} className={className} role="img" aria-label={title ?? `${FAMILY_LABEL[fam]} illustration`}>
      <ellipse cx="60" cy="104" rx="40" ry="7" fill="#0f1216" opacity=".06" />
      {(() => { const fit = FIT[fam]; return fit ? <g transform={`translate(60 56) scale(${fit[2]}) translate(${-fit[0]} ${-fit[1]})`}>{DRAW[fam]()}</g> : DRAW[fam]() })()}
    </svg>
  )
}
