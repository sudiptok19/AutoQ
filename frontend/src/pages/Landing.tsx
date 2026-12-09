/* Opening screen, shown once per browser session before the app (see main.tsx). Light glass, teal accent.
   The entrance plays once; Enter, Escape or the button continue into the app. */
import { useEffect, useState, type CSSProperties } from 'react'
import { ArrowRight, ShieldCheck } from 'lucide-react'
import { version } from '../../package.json'
import './landing.css'

const delay = (ms: number): CSSProperties => ({ animationDelay: `${ms}ms` })
const PATH = 'M 78 222 C 160 224, 200 160, 262 148 S 380 96, 446 74'
const NODES: { x: number; y: number; label: string; dy: number; at: number; dx?: number; anchor?: 'start' | 'middle' | 'end' }[] = [
  { x: 177, y: 190, label: 'LOT · LINE 2', dy: 22, at: 1050 },
  { x: 262, y: 148, label: 'INSPECTION', dy: 24, at: 1300 },
  { x: 352, y: 115, label: 'PASSPORT · SEAL', dy: -12, dx: -10, anchor: 'end', at: 1550 },
]
const CHIPS = ['Ed25519 signed passports', '11-gate dispatch interlock', '4M containment · Recall · Audit', 'Offline phone scanner']

function useReducedMotion() {
  const [r] = useState(() => typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches)
  return r
}

function Pipeline({ reduced }: { reduced: boolean }) {
  return (
    <div className="ld-card ld-slide p-5 sm:p-6" style={delay(350)}>
      <div className="flex items-center justify-between gap-3">
        <span className="ld-mono whitespace-nowrap text-[12px] tracking-[0.14em] text-[var(--ld-muted)]">TRACE PIPELINE</span>
        <span className="ld-pill ld-mono !py-1 !text-[11.5px] text-[var(--ld-blue-2)]"><span className="ld-live" aria-hidden />DETERMINISTIC GATES</span>
      </div>

      <div className="relative mt-4 overflow-hidden rounded-2xl bg-white/80"
        style={{ backgroundImage: 'linear-gradient(rgba(15,18,22,.045) 1px, transparent 1px), linear-gradient(90deg, rgba(15,18,22,.045) 1px, transparent 1px)', backgroundSize: '26px 26px' }}>
        <svg viewBox="0 0 520 290" className="block w-full" role="img" aria-label="A part's path from material heat, through lot, inspection, passport and seal, to the loading dock">
          <defs>
            <linearGradient id="ld-path" x1="0" x2="1" y1="1" y2="0"><stop offset="0" stopColor="#0a978c" stopOpacity=".35" /><stop offset="1" stopColor="#0a978c" /></linearGradient>
            <filter id="ld-blur" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="5" /></filter>
          </defs>

          {/* Material heat: where the trace starts. */}
          <g className="ld-show" style={delay(650)}>
            <rect x="46" y="190" width="64" height="64" rx="6" transform="rotate(-12 78 222)" fill="rgba(245,158,11,.12)" stroke="#d98306" strokeDasharray="5 5" strokeWidth="1.5" />
            <text x="78" y="276" textAnchor="middle" className="ld-mono" fontSize="11" fill="#6b7280" letterSpacing="1.5">MATERIAL HEAT</text>
          </g>

          <path d={PATH} pathLength={1} fill="none" stroke="url(#ld-path)" strokeWidth="3" strokeLinecap="round" className={reduced ? '' : 'ld-draw'} />

          {NODES.map(n => (
            <g key={n.label} className="ld-show" style={delay(n.at)}>
              <circle cx={n.x} cy={n.y} r="6" fill="#ffffff" stroke="#0a978c" strokeWidth="2" />
              <text x={n.x + (n.dx ?? 0)} y={n.y + n.dy} textAnchor={n.anchor ?? 'middle'} className="ld-mono" fontSize="10.5" fill="#3d4652" letterSpacing="1">{n.label}</text>
            </g>
          ))}

          {/* Loading dock: where it ships, only with its evidence. */}
          <g className="ld-show" style={delay(1800)}>
            <rect x="404" y="45" width="84" height="58" rx="6" transform="rotate(10 446 74)" fill="rgba(10,151,140,.10)" stroke="#0a978c" strokeOpacity=".7" strokeWidth="1.5" />
            <circle cx="446" cy="74" r="11" fill="#0a978c" opacity=".3" filter="url(#ld-blur)" />
            <circle cx="446" cy="74" r="6" fill="#0a978c" />
            <text x="446" y="124" textAnchor="middle" className="ld-mono" fontSize="11" fill="#0f1216" letterSpacing="1.5">LOADING DOCK</text>
          </g>

          {/* A unit travelling the trace. */}
          {reduced ? <circle cx="262" cy="148" r="5" fill="#0a978c" /> : (
            <g opacity="0">
              <animate attributeName="opacity" from="0" to="1" begin="1.9s" dur="0.3s" fill="freeze" />
              <circle r="11" fill="#0a978c" opacity=".35" filter="url(#ld-blur)"><animateMotion dur="3.6s" begin="1.9s" repeatCount="indefinite" path={PATH} /></circle>
              <circle r="5" fill="#0a978c" stroke="#ffffff" strokeWidth="2"><animateMotion dur="3.6s" begin="1.9s" repeatCount="indefinite" path={PATH} /></circle>
            </g>
          )}
        </svg>

        <div className="ld-in absolute left-[50%] top-[68%] max-w-[48%] rounded-xl bg-white px-3 py-2 shadow-[inset_0_0_0_1.5px_rgba(10,143,106,.6),0_10px_30px_-12px_rgba(10,143,106,.5)]" style={delay(2000)}>
          <p className="ld-mono text-[11.5px] font-semibold text-[#0a8f6a]">GATE · LOAD ACCEPTED</p>
          <p className="ld-mono mt-0.5 text-[10.5px] text-[var(--ld-muted)]">sig ✓ · key ✓ · seal ✓ · 11/11</p>
        </div>
      </div>

      <div className="mt-4 grid gap-3 sm:grid-cols-3">
        {[['INGRESS', 'L2-VIS inspection'], ['INTERLOCK', '11 ordered gates'], ['LEDGER', 'SHA-256 audit chain']].map(([k, v], i) => (
          <div key={k} className="ld-mini ld-in" style={delay(2150 + i * 90)}>
            <p className="ld-mono text-[10.5px] tracking-[0.14em] text-[var(--ld-muted)]">{k}</p>
            <p className="ld-mono mt-1 text-[12.5px] font-semibold text-[var(--ld-blue-2)]">{v}</p>
          </div>
        ))}
      </div>
    </div>
  )
}

export default function Landing({ onEnter }: { onEnter: () => void }) {
  const reduced = useReducedMotion()
  const [leaving, setLeaving] = useState(false)
  const enter = () => { if (leaving) return; setLeaving(true); window.setTimeout(onEnter, reduced ? 150 : 280) }
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === 'Enter' || e.key === 'Escape') { e.preventDefault(); enter() } }
    window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k)
  })

  return (
    <div className={`ld-root ${leaving ? 'ld-leaving' : ''}`} role="dialog" aria-label="AutoQ-Trace" aria-modal="true">
      <div className="pointer-events-none fixed inset-0 overflow-hidden" aria-hidden>
        <div className="ld-grid" />
        <div className="ld-glow left-[-10%] top-[-15%] h-[520px] w-[620px] max-w-[120vw] bg-[rgba(255,255,255,.9)]" />
        <div className="ld-glow bottom-[-20%] right-[-5%] h-[420px] w-[520px] max-w-[120vw] bg-[rgba(10,151,140,.08)]" style={delay(300)} />
      </div>

      <div className="relative mx-auto flex min-h-full max-w-[1320px] flex-col px-5 py-6 sm:px-10 sm:py-8">
        <header className="flex flex-wrap items-center justify-between gap-3">
          <span className="ld-pill ld-mono ld-in text-[var(--ld-blue-2)]" style={delay(80)}><span className="ld-live" aria-hidden />HACKATHON PROTOTYPE · AUTOMOTIVE COMPONENT QUALITY</span>
          <span className="ld-pill ld-mono ld-in text-[#3d4652]" style={delay(160)}>Team AutoQ · autoq-trace v{version}</span>
        </header>

        <main className="grid flex-1 items-center gap-10 py-10 lg:grid-cols-[1.05fr_1fr] lg:gap-14">
          <section>
            <div className="flex items-center gap-4">
              <span className="ld-pop grid size-14 shrink-0 place-items-center rounded-2xl bg-[var(--ld-blue)] shadow-[0_12px_32px_-10px_rgba(10,151,140,.8)]" style={delay(220)}>
                <ShieldCheck size={30} strokeWidth={2.2} className="text-white" aria-hidden />
              </span>
              <span className="ld-mono ld-in text-[12.5px] font-semibold tracking-[0.16em] text-[var(--ld-blue-2)]" style={delay(300)}>COMPONENT QUALITY · GENEALOGY · DISPATCH INTEGRITY</span>
            </div>

            <h1 className="mt-6 text-[52px] font-semibold leading-[1.02] tracking-[-0.035em] sm:text-[76px]">
              <span className="ld-in inline-block" style={delay(380)}>AutoQ</span>
              <span className="ld-in inline-block text-[var(--ld-blue)]" style={delay(470)}>·Trace</span>
            </h1>

            <p className="ld-in mt-5 max-w-[560px] text-[18px] leading-relaxed text-[#3d4652] sm:text-[20px]" style={delay(560)}>
              Every part ships with its evidence, or it doesn't ship. <span className="font-semibold text-[var(--ld-blue-2)]">Signed inspection passports</span>,
              4M containment and a deterministic dispatch gate, from material heat to the loading dock.
            </p>

            <ul className="mt-7 flex max-w-[600px] flex-wrap gap-2.5">
              {CHIPS.map((c, i) => <li key={c} className="ld-chip ld-mono ld-in" style={delay(660 + i * 80)}>{c}</li>)}
            </ul>

            <div className="ld-in mt-9 flex flex-wrap items-center gap-4" style={delay(980)}>
              <button type="button" autoFocus onClick={enter} className="ld-cta">Enter AutoQ-Trace <ArrowRight size={18} aria-hidden /></button>
              <span className="ld-mono hidden text-[12.5px] text-[var(--ld-muted)] sm:inline">or press Enter</span>
            </div>
          </section>

          <Pipeline reduced={reduced} />
        </main>

        <footer className="ld-show flex flex-wrap items-center justify-between gap-3 border-t border-[var(--ld-line)] pt-5" style={delay(1200)}>
          <p className="ld-mono text-[12.5px] text-[var(--ld-muted)]">Stack: <span className="font-semibold text-[var(--ld-ink)]">FastAPI + PostgreSQL + Ed25519 + React + Vite</span></p>
          <p className="ld-mono text-[12px] text-[var(--ld-muted)]">Fictional demo data · no OEM endorsement implied</p>
        </footer>
      </div>
    </div>
  )
}
