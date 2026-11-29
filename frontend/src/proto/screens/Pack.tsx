import { useState } from 'react'
import { Check, Printer } from 'lucide-react'
import { QRCodeSVG } from 'qrcode.react'
import type { Ctx } from '../main'
import { CONTAINMENT, PACKAGES, UNITS, unitBySerial, type Unit } from '../data'
import { Band, Button, EmptyState, ErrorState, Id, Page, Panel, Restricted, ScanField, SkeletonRows, cx } from '../ui'

const CAPACITY = 8, ORDER = { id: 'SO-1006', customer: 'Kolkata service parts', units: 16, packedBefore: 0 }
const startPkg = PACKAGES.find(p => p.label === 'PKG-0007')!

function refusal(u: Unit | undefined, raw: string, inPkg: string[]): { word: string; instruction: string; why: string; tone: 'hold' | 'block' } | null {
  if (!u) return { tone: 'block', word: 'Unknown label', instruction: 'Check the serial on the part and scan again.', why: `${raw} isn't a serial this plant made.` }
  if (inPkg.includes(u.serial)) return { tone: 'hold', word: 'Already in this package', instruction: 'Nothing to do; it is counted once.', why: `${u.serial} was added earlier.` }
  if (u.pkg) return { tone: 'block', word: 'Already packed', instruction: `Take it out and find out why it's here: it belongs to ${u.pkg}.`, why: 'A unit can only be in one package.' }
  if (u.contained) return { tone: 'hold', word: 'Held by a change point', instruction: 'Put it back on the held rack. It can be packed once Quality clears the change point.', why: `Made after ${CONTAINMENT.short} (change point ${CONTAINMENT.id}).` }
  if (u.quality === 'HOLD') return { tone: 'hold', word: 'On hold', instruction: 'Put it back in the amber HOLD tray.', why: 'Quality hasn\'t reviewed it yet.' }
  if (u.quality === 'REJECT') return { tone: 'block', word: 'Rejected part', instruction: 'Put it in the red REJECT bin. It can never be packed.', why: 'It failed inspection.' }
  if (u.quality === 'UNINSPECTED') return { tone: 'hold', word: 'Not inspected yet', instruction: 'Send it to the inspection station first.', why: 'Only parts that passed inspection can be packed.' }
  return null
}

export default function Pack({ role, state }: Ctx) {
  const [units, setUnits] = useState<string[]>(startPkg.units)
  const [label, setLabel] = useState(startPkg.label)
  const [packed, setPacked] = useState(0)
  const [phase, setPhase] = useState<'filling' | 'sealing' | 'sealed'>('filling')
  const [msg, setMsg] = useState<ReturnType<typeof refusal> | { ok: string } | null>(null)
  const ready = UNITS.filter(u => u.quality === 'PASS' && !u.pkg && !u.contained && !units.includes(u.serial)).slice(0, 8)
  const total = packed + units.length

  if (role !== 'operator') return <Page title="Packing" sub="Line 2 packing bench"><Restricted>Packing is done by operators at the bench. Packages appear in Materials and on the dock board.</Restricted></Page>
  if (state === 'loading') return <Page title="Packing" sub="Line 2 packing bench"><Panel><SkeletonRows rows={5} cols={3} /></Panel></Page>
  if (state === 'error') return <Page title="Packing" sub="Line 2 packing bench"><ErrorState what="open orders" onRetry={() => {}} /></Page>
  if (state === 'empty') return <Page title="Packing" sub="Line 2 packing bench"><Panel><EmptyState title="No orders to pack">When planning releases an order to this bench it appears here with its quantity and customer.</EmptyState></Panel></Page>

  const add = (raw: string) => {
    const u = unitBySerial(raw), r = refusal(u, raw, units)
    if (r) { setMsg(r); return }
    if (units.length >= CAPACITY) { setMsg({ tone: 'hold', word: 'Package is full', instruction: 'Seal this package, then start the next one.', why: `${CAPACITY} units per package for this part.` }); return }
    setUnits(us => [...us, u!.serial]); setMsg({ ok: u!.serial })
  }
  const nextPackage = () => { setPacked(p => p + units.length); setUnits([]); setLabel(l => `PKG-${String(Number(l.slice(4)) + 30).padStart(4, '0')}`); setPhase('filling'); setMsg(null) }

  return (
    <Page title="Packing" sub="Line 2 packing bench"
      actions={<label className="flex items-center gap-2 text-[14px] font-semibold text-ink-2">Order<select className="h-10 rounded-lg border border-line-strong bg-panel px-2.5 font-normal text-ink"><option>SO-1006 · Kolkata service parts · 16 units</option><option>SO-1008 · Pune assembly · 96 units</option></select></label>}>
      <Panel className="mb-6 p-5">
        <div className="flex flex-wrap items-baseline justify-between gap-2"><p className="text-[15px]"><b>Order <Id>{ORDER.id}</Id></b> · {ORDER.customer}</p><p className="tnum text-[15px]"><b>{total}</b> of {ORDER.units} units packed</p></div>
        <div className="mt-2 h-2.5 overflow-hidden rounded-full bg-sunk"><div className="h-full rounded-full bg-ink transition-[width] duration-200" style={{ width: `${(total / ORDER.units) * 100}%` }} /></div>
      </Panel>

      <div className="grid gap-6 lg:grid-cols-[1.4fr_1fr]">
        <div className="space-y-5">
          <Panel title={<>Package <Id>{label}</Id></>} aside={<span className="tnum text-[14px] font-semibold">{units.length} of {CAPACITY}</span>}>
            <ol className="grid grid-cols-4 gap-2 p-4" aria-label="Package slots">
              {Array.from({ length: CAPACITY }).map((_, i) => (
                <li key={i} className={cx('flex h-14 flex-col justify-center rounded-lg border px-2.5 text-[13px]', units[i] ? 'border-ink/20 bg-sunk' : 'border-dashed border-line-strong text-muted')}>
                  {units[i] ? <><span className="text-[11.5px] text-ink-2">Slot {i + 1}</span><Id className="truncate font-semibold">{units[i].slice(-9)}</Id></> : <span>Slot {i + 1}</span>}
                </li>
              ))}
            </ol>
            <div className="border-t border-line p-4">
              {phase === 'filling' && (units.length < CAPACITY
                ? <ScanField autoFocus label="Scan a unit to add" placeholder="BRK-2611B-0015" onSubmit={add} />
                : <div className="flex flex-wrap items-center gap-3"><p className="flex-1 font-semibold">Package is full. Close the lid and apply the seal.</p><Button variant="primary" size="lg" onClick={() => setPhase('sealing')}>Check the seal</Button></div>)}
              {phase === 'sealing' && (
                <div className="space-y-3">
                  <p className="font-semibold">Photograph the seal across the lid joint.</p>
                  <div className="flex aspect-[16/7] items-center justify-center rounded-lg bg-[#1d2227] text-[14.5px] text-white/80">Fill the frame with the seal tape and its printed number.</div>
                  <Button variant="primary" size="lg" className="w-full" onClick={() => setPhase('sealed')}>Take seal photo</Button>
                </div>
              )}
              {phase === 'sealed' && (
                <div className="flex flex-wrap items-center gap-5">
                  <div className="rounded-lg border border-line p-2"><QRCodeSVG value={`AQ1.${label}.prototype`} size={104} /></div>
                  <div className="flex-1 space-y-2">
                    <p className="flex items-center gap-2 text-[17px] font-bold text-pass"><Check size={20} strokeWidth={3} />Sealed and signed</p>
                    <p className="text-[14.5px] text-ink-2">Stick the label on the side of the crate, then move it to the outbound bay.</p>
                    <div className="flex flex-wrap gap-2"><Button><Printer size={16} />Print label</Button><Button variant="primary" onClick={nextPackage}>Start next package</Button></div>
                  </div>
                </div>
              )}
            </div>
          </Panel>
          {msg && ('ok' in msg
            ? <p className="flex items-center gap-2 text-[15px] font-semibold text-pass" aria-live="polite"><Check size={18} strokeWidth={3} />Added <Id>{msg.ok}</Id></p>
            : <Band compact tone={msg.tone} word={msg.word} instruction={msg.instruction} why={msg.why} />)}
        </div>

        <Panel title="Ready to pack" aside={<span className="text-[13.5px] text-ink-2">Passed, not held</span>}>
          {phase !== 'filling' || units.length >= CAPACITY ? <p className="px-4 py-5 text-[14px] text-ink-2">Seal this package to keep packing.</p> : (
            <ul className="divide-y divide-line">{ready.map(u => (
              <li key={u.serial} className="flex items-center justify-between px-4 py-2.5"><span><Id className="font-semibold">{u.serial}</Id><span className="ml-2 text-[13.5px] text-ink-2">{u.lot}</span></span>
                <Button size="sm" onClick={() => add(u.serial)}>Add</Button></li>
            ))}</ul>
          )}
          <p className="border-t border-line px-4 py-3 text-[13px] text-ink-2">Try scanning a held unit such as <Id>{UNITS.find(u => u.contained)?.serial}</Id> or one on hold to see the refusal.</p>
        </Panel>
      </div>
    </Page>
  )
}
