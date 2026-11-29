import { useEffect, useState } from 'react'
import { ArrowRight, Camera } from 'lucide-react'
import type { Ctx } from '../main'
import { CONTAINMENT, UNITS, unitBySerial, type Unit } from '../data'
import { Band, Button, EmptyState, ErrorState, Id, Page, Panel, QualityWord, Restricted, ScanField, SkeletonRows, Tag, cx } from '../ui'

type Seen = 'good' | 'crack' | 'blur' | 'glare' | 'borderline'
const SEEN: { id: Seen; label: string }[] = [
  { id: 'good', label: 'Good part' }, { id: 'borderline', label: 'Borderline mark' }, { id: 'crack', label: 'Crack at the bore' },
  { id: 'blur', label: 'Blurry photo' }, { id: 'glare', label: 'Glare on the part' },
]
type Result = { unit: Unit; kind: 'PASS' | 'HOLD' | 'REJECT' | 'RETAKE'; score: number | null; why: string }

const lotUnits = UNITS.filter(u => u.lot === 'L-3011-A')
const nextAfter = (serial?: string) => lotUnits.find(u => u.quality === 'UNINSPECTED' && (!serial || u.serial > serial))

export default function Inspect({ role, state, params, go }: Ctx) {
  const [unit, setUnit] = useState<Unit | null>(params.serial ? unitBySerial(params.serial) ?? null : null)
  const [seen, setSeen] = useState<Seen>('good')
  const [result, setResult] = useState<Result | null>(null)
  const [recent, setRecent] = useState<Result[]>([])
  const [notFound, setNotFound] = useState<string | null>(null)
  const firstPiece = CONTAINMENT.firstPiece.done + recent.filter(r => r.kind !== 'RETAKE').length
  // The note describes the part on screen: once its result is recorded it has already been counted.
  const pieceNo = firstPiece + (result && result.kind !== 'RETAKE' ? 0 : 1)
  const needsFullCheck = pieceNo <= CONTAINMENT.firstPiece.required
  const suggestion = nextAfter(unit?.serial ?? recent[0]?.unit.serial)

  const identify = (v: string) => {
    const u = unitBySerial(v)
    if (!u) { setNotFound(v); return }
    setNotFound(null); setUnit(u); setResult(null)
  }
  const capture = () => {
    if (!unit) return
    const r: Result = seen === 'blur' ? { unit, kind: 'RETAKE', score: null, why: 'The photo was too blurry to judge. Nothing was recorded for this part.' }
      : seen === 'glare' ? { unit, kind: 'RETAKE', score: null, why: 'Light reflected off the part and hid the surface. Nothing was recorded for this part.' }
      : seen === 'crack' ? { unit, kind: 'REJECT', score: 0.84, why: 'A crack was found near the bore.' }
      : seen === 'borderline' ? { unit, kind: 'HOLD', score: 0.53, why: 'The check wasn\'t confident either way. A quality engineer will look at the photo.' }
      : { unit, kind: 'PASS', score: 0.11, why: 'No defects found.' }
    setResult(r)
    if (r.kind !== 'RETAKE') setRecent(rs => [r, ...rs].slice(0, 8))
  }
  const nextUnit = () => { const n = nextAfter(unit?.serial); setUnit(n ?? null); setResult(null); setSeen('good') }

  // Station shortcuts: Space takes the photo, Enter moves to the next unit after a verdict. No animation on either.
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).tagName === 'INPUT') return
      if (e.key === ' ' && unit && !result) { e.preventDefault(); capture() }
      if (e.key === 'Enter' && result && result.kind !== 'RETAKE') { e.preventDefault(); nextUnit() }
    }
    window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k)
  })

  if (role !== 'operator') return (
    <Page title="Inspection" sub="Line 2 · station L2-VIS">
      <Restricted>Inspections are recorded by operators at the station. You can see every result in Materials.</Restricted>
      <div className="mt-4"><Button onClick={() => go('materials')}>Open Materials</Button></div>
    </Page>
  )
  if (state === 'loading') return <Page title="Inspection" sub="Line 2 · station L2-VIS"><Panel><SkeletonRows rows={4} cols={2} /></Panel></Page>
  if (state === 'error') return <Page title="Inspection" sub="Line 2 · station L2-VIS"><ErrorState what="the inspection station" onRetry={() => {}} /></Page>
  if (state === 'empty') return <Page title="Inspection" sub="Line 2 · station L2-VIS"><Panel><EmptyState title="No units are waiting for inspection">Every unit Line 2 has made is inspected. New units appear as they come off the line.</EmptyState></Panel></Page>

  const pass = result?.kind === 'PASS', contained = !!result && result.unit.contained
  return (
    <Page title="Inspection" sub="Line 2 · station L2-VIS">
      <div className="grid gap-6 lg:grid-cols-[1.5fr_1fr]">
        <div className="space-y-5">
          {!unit ? (
            <Panel className="p-5">
              <ScanField big autoFocus label="Scan the part's serial" placeholder="BRK-3011A-0114" onSubmit={identify} />
              {notFound && <p className="mt-3 rounded-lg bg-block-soft px-3 py-2 text-[14px] text-block"><b className="font-mono">{notFound}</b> isn't a known serial. Check the engraving, or set the part aside and tell your supervisor.</p>}
              {suggestion && <div className="mt-4 flex flex-wrap items-center gap-3 border-t border-line pt-4">
                <span className="text-[14.5px] text-ink-2">Next in lot <Id>L-3011-A</Id>:</span><Id className="text-[16px] font-semibold">{suggestion.serial}</Id>
                <Button onClick={() => identify(suggestion.serial)}>Use this unit</Button>
              </div>}
            </Panel>
          ) : (
            <Panel className="p-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div><p className="text-[14px] text-ink-2">Inspecting</p><p className="font-mono text-[24px] font-semibold tracking-tight">{unit.serial}</p><p className="text-[14px] text-ink-2">Lot <Id>{unit.lot}</Id> · {unit.line} · material <Id>{unit.heat}</Id></p></div>
                <Button variant="ghost" size="sm" onClick={() => { setUnit(null); setResult(null) }}>Change part</Button>
              </div>
              {needsFullCheck && <p className="mt-3 rounded-lg bg-hold-soft px-3 py-2 text-[14px] text-hold"><b>Full check required.</b> This is first-piece {pieceNo} of {CONTAINMENT.firstPiece.required} after the spindle change on VMC-2. Check every face, not only the bore.</p>}
            </Panel>
          )}

          {unit && !result && (
            <Panel className="p-5">
              <div className="relative flex aspect-[16/9] items-center justify-center overflow-hidden rounded-lg bg-[#1d2227]">
                <div className="absolute inset-[12%_22%] rounded-xl border-2 border-dashed border-white/60" aria-hidden />
                <p className="relative max-w-[300px] text-center text-[15px] text-white/85">Place the bracket inside the frame, bore facing up, about 20 cm from the lens. Hold still.</p>
              </div>
              <fieldset className="mt-3 flex flex-wrap items-center gap-2 text-[13px]">
                <legend className="mb-1 text-ink-2">Prototype only: choose what the camera sees</legend>
                {SEEN.map(s => <button key={s.id} onClick={() => setSeen(s.id)} className={cx('press rounded-full border px-3 py-1 font-semibold', seen === s.id ? 'border-ink bg-ink text-white' : 'border-line-strong bg-panel')}>{s.label}</button>)}
              </fieldset>
              <Button variant="primary" size="lg" className="mt-4 w-full" onClick={capture}><Camera size={19} />Take photo and inspect <kbd className="ml-1 rounded bg-white/15 px-1.5 text-[12px]">Space</kbd></Button>
            </Panel>
          )}

          {result && (
            result.kind === 'RETAKE'
              ? <Band tone="retake" word="Retake the photo" instruction={seen === 'glare' ? 'Tilt the part slightly away from the light and take the photo again.' : 'Hold the part still and take the photo again.'} why={result.why}
                  actions={<Button variant="primary" onClick={() => setResult(null)}><Camera size={16} />Retake</Button>} />
              : <Band tone={pass ? 'pass' : result.kind === 'HOLD' ? 'hold' : 'block'} word={result.kind}
                  instruction={pass ? (contained ? 'Put it on the pass conveyor. It stays held until Quality clears the change point.' : 'Put it on the pass conveyor to packing.')
                    : result.kind === 'HOLD' ? 'Put it in the amber HOLD tray. Don\'t pack it.' : 'Put it in the red REJECT bin. Don\'t rework it.'}
                  why={<>{result.why}{pass && (contained ? ` No passport yet: change point ${CONTAINMENT.id} is open.` : ' Its digital passport is issued.')}</>}
                  actions={<Button variant={pass ? 'primary' : 'secondary'} onClick={nextUnit}>Next unit <ArrowRight size={16} /><kbd className="ml-1 rounded bg-black/10 px-1.5 text-[12px]">Enter</kbd></Button>}
                  evidence={<dl className="grid max-w-md grid-cols-2 gap-y-1.5">
                    <dt className="text-ink-2">Anomaly score</dt><dd className="tnum">{result.score} (not a probability)</dd>
                    <dt className="text-ink-2">Hold from · reject from</dt><dd className="tnum">0.45 · 0.70</dd>
                    <dt className="text-ink-2">Photo quality</dt><dd>Sharp, no glare</dd>
                    <dt className="text-ink-2">Method</dt><dd>gd-0.3 · calibrated · synthetic fixture</dd>
                    {pass && !contained && <><dt className="text-ink-2">Passport</dt><dd><Id>psp_{result.unit.serial.slice(-4)}</Id> · signed, kid aq-2026-11-a</dd></>}
                  </dl>} />
          )}
        </div>

        <Panel title="This station today" aside={<span className="tnum text-[13.5px] text-ink-2">{recent.length} this session</span>}>
          {recent.length === 0 ? <p className="px-4 py-6 text-[14px] text-ink-2">Results you record appear here, newest first, so you can check a part you just put down.</p> : (
            <ul className="divide-y divide-line">{recent.map((r, i) => (
              <li key={i} className="flex items-center justify-between px-4 py-2.5 text-[14.5px]"><Id className="font-semibold">{r.unit.serial}</Id>
                <span className="flex items-center gap-2"><QualityWord q={r.kind as 'PASS'} />{r.unit.contained && r.kind === 'PASS' && <Tag tone="hold">Held</Tag>}</span></li>
            ))}</ul>
          )}
        </Panel>
      </div>
    </Page>
  )
}
