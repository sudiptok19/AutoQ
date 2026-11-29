import { useState } from 'react'
import { Check, Minus, X } from 'lucide-react'
import type { Ctx } from '../main'
import { PACKAGES, SHIPMENTS } from '../data'
import { Band, Button, EmptyState, ErrorState, HoldButton, Id, Page, Panel, Restricted, ScanField, SkeletonRows, Tag, cx } from '../ui'

const GATES = ['Label signature', 'Signing key', 'Package identity', 'Package state', 'Change-point hold', 'Recall quarantine', 'Right order', 'Not already loaded', 'Seal intact', 'Quantity', 'Loading sequence']
type Outcome = { tone: 'pass' | 'block' | 'hold'; word: string; instruction: string; why: string; failed?: number; skipped?: number; pkg?: string; units?: number }

function decide(code: string, order: string, loaded: string[], vehicle: string): Outcome {
  const c = code.trim().toUpperCase()
  if (c === 'FORGED') return { tone: 'block', word: 'Keep off the truck', instruction: 'Move this crate to the quarantine cage and call Quality.', why: 'The label was changed after it was printed, so the system can\'t confirm which package this is.', failed: 0, skipped: 9 }
  const p = PACKAGES.find(x => x.label === c)
  if (!p) return { tone: 'block', word: 'Unknown label', instruction: 'Keep it off the truck and check the label. If it\'s damaged, ask packing to reprint it.', why: `${code} isn't a package this plant sealed.`, failed: 2, skipped: 8 }
  if (loaded.includes(p.label)) return { tone: 'hold', word: 'Already loaded', instruction: 'It is already on this truck. Don\'t load it twice.', why: `${p.label} was recorded earlier; this scan changed nothing.`, failed: 7, pkg: p.label }
  if (p.seal === 'SUSPICIOUS') return { tone: 'block', word: 'Keep off the truck', instruction: 'Leave it in the quarantine cage. Quality is reviewing the seal.', why: 'The seal looked tampered at the last check.', failed: 8, pkg: p.label }
  if (p.order !== order) return { tone: 'block', word: 'Wrong truck', instruction: `Return it to the outbound bay. It belongs to order ${p.order}.`, why: `This truck carries order ${order}.`, failed: 6, pkg: p.label }
  if (p.state !== 'SEALED') return { tone: 'block', word: 'Not sealed', instruction: 'Send it back to packing to be sealed.', why: 'Only sealed packages can be loaded.', failed: 3, pkg: p.label }
  return { tone: 'pass', word: 'Load', instruction: `Load ${p.label} onto truck ${vehicle}.`, why: `All ${GATES.length} checks passed. ${p.units.length} units added to the manifest.`, pkg: p.label, units: p.units.length }
}

export default function Dock({ role, state, params }: Ctx) {
  const [shipment, setShipment] = useState(params.shipment ?? 'SHP-0003')
  const s = SHIPMENTS.find(x => x.code === shipment)!
  const orderPkgs = PACKAGES.filter(p => p.order === s.order)
  const [loaded, setLoaded] = useState<string[]>(orderPkgs.filter(p => p.state === 'LOADED' && p.shipment === s.code).map(p => p.label))
  const [out, setOut] = useState<Outcome | null>(null)
  const [log, setLog] = useState<{ code: string; o: Outcome }[]>([])
  const [closed, setClosed] = useState(false), [departed, setDeparted] = useState(false)
  const units = orderPkgs.filter(p => loaded.includes(p.label)).reduce((a, p) => a + p.units.length, 0)
  const canAct = role === 'dispatcher'

  const scan = (code: string) => {
    const o = decide(code, s.order, loaded, s.vehicle)
    if (o.tone === 'pass' && o.pkg) setLoaded(l => [...l, o.pkg!])
    setOut(o); setLog(l => [{ code: o.pkg ?? code.toUpperCase(), o }, ...l].slice(0, 8))
  }
  const header = (
    <label className="flex items-center gap-2 text-[14px] font-semibold text-ink-2">Truck
      <select value={shipment} onChange={e => { setShipment(e.target.value); setOut(null); setLog([]); setClosed(false); setDeparted(false) }} className="h-10 rounded-lg border border-line-strong bg-panel px-2.5 font-normal text-ink">
        {SHIPMENTS.filter(x => x.status === 'OPEN').map(x => <option key={x.code} value={x.code}>{x.dock} · {x.vehicle} · {x.order}</option>)}
      </select></label>
  )
  const title = `${s.dock} · truck ${s.vehicle}`
  if (state === 'loading') return <Page title={title} actions={header}><Panel><SkeletonRows rows={6} cols={4} /></Panel></Page>
  if (state === 'error') return <Page title={title} actions={header}><ErrorState what="this truck's manifest" onRetry={() => {}} /></Page>
  if (state === 'empty') return <Page title="Dock & trucks"><Panel><EmptyState title="No trucks are assigned to a dock">When planning assigns a truck, it appears here with its order and the packages to load.</EmptyState></Panel></Page>

  return (
    <Page title={title} sub={<>To {s.customer} · order <Id>{s.order}</Id></>} actions={header}>
      <Panel className="mb-6 p-5">
        <div className="flex flex-wrap items-baseline justify-between gap-2"><p className="text-[15px] font-semibold">Manifest</p><p className="tnum text-[15px]"><b>{units}</b> of {s.expected} units loaded · {loaded.length} packages</p></div>
        <div className="mt-2 h-3 overflow-hidden rounded-full bg-sunk"><div className="h-full rounded-full bg-ink transition-[width] duration-200" style={{ width: `${Math.min(100, (units / s.expected) * 100)}%` }} /></div>
      </Panel>

      <div className="grid gap-6 lg:grid-cols-[1.4fr_1fr]">
        <div className="space-y-5">
          {canAct ? (
            <Panel className="p-5">
              <ScanField big autoFocus label="Scan the crate label" placeholder="PKG-0003" onSubmit={scan} />
              <div className="mt-3 flex flex-wrap items-center gap-2 text-[13px]"><span className="text-ink-2">Prototype scans:</span>
                {[['PKG-0003', 'Ready crate'], ['PKG-0005', 'Tampered seal'], ['FORGED', 'Altered label'], ['PKG-0008', 'Other order'], ['PKG-0004', 'Already loaded']].map(([c, l]) =>
                  <button key={c} onClick={() => scan(c)} className="press rounded-full border border-line-strong bg-panel px-3 py-1 font-semibold">{l}</button>)}
              </div>
            </Panel>
          ) : <Restricted>Loading is recorded by dispatchers. You can follow the manifest here.</Restricted>}

          {out && <Band tone={out.tone} word={out.word} instruction={out.instruction} why={out.why}
            evidence={<div>
              <p className="mb-2 text-ink-2">{out.tone === 'pass' ? `All ${GATES.length} checks passed.` : out.skipped ? `Check 1 failed; ${out.skipped} checks were not run because the package couldn't be identified.` : 'The failed check is highlighted.'}</p>
              <ol className="grid gap-1 sm:grid-cols-2">{GATES.map((g, i) => {
                const fail = out.failed === i, skip = out.skipped !== undefined && i >= GATES.length - out.skipped
                return <li key={g} className={cx('flex items-center gap-2', fail && 'font-semibold text-block', skip && 'text-muted')}>
                  {fail ? <X size={14} strokeWidth={3} /> : skip ? <Minus size={14} /> : <Check size={14} strokeWidth={3} className="text-pass" />}{g}{fail && out.word === 'Keep off the truck' && i === 0 ? ' · SIG_INVALID' : ''}</li>
              })}</ol>
            </div>} />}

          {canAct && (
            <Panel className="p-5">
              <div className="grid gap-5 sm:grid-cols-2">
                <div>
                  <Button variant="primary" className="w-full" disabled={units < s.expected || closed} onClick={() => setClosed(true)}>{closed ? 'Manifest closed' : 'Close manifest'}</Button>
                  <p className="mt-1.5 text-[12.5px] text-muted">{closed ? 'No more crates can be added.' : units < s.expected ? `Load ${s.expected - units} more units to close.` : 'Everything is loaded.'}</p>
                </div>
                <HoldButton label={departed ? 'Departure recorded' : 'Record departure'} disabled={!closed || departed}
                  reason={departed ? 'The truck left the plant.' : 'Close the manifest first.'} onConfirm={() => setDeparted(true)} />
              </div>
            </Panel>
          )}
        </div>

        <div className="space-y-5">
          <Panel title="Packages for this order">
            <ul className="divide-y divide-line">{orderPkgs.map(p => {
              const on = loaded.includes(p.label)
              return <li key={p.label} className="flex items-center justify-between px-4 py-2.5 text-[14.5px]">
                <span><Id className="font-semibold">{p.label}</Id><span className="ml-2 text-ink-2">{p.units.length} units</span></span>
                {on ? <Tag tone="pass"><Check size={12} strokeWidth={3} />On truck</Tag> : p.seal === 'SUSPICIOUS' ? <Tag tone="block">Keep off · seal</Tag> : p.state === 'SEALED' ? <Tag>Ready</Tag> : <Tag tone="hold">Not sealed</Tag>}
              </li>
            })}</ul>
          </Panel>
          <Panel title="Scans at this dock">
            {log.length === 0 ? <p className="px-4 py-5 text-[14px] text-ink-2">Every scan is recorded here, including refused ones.</p> : (
              <ul className="divide-y divide-line">{log.map((l, i) => <li key={i} className="flex items-center justify-between px-4 py-2 text-[14px]"><Id>{l.code}</Id>
                <span className={cx('font-semibold', l.o.tone === 'pass' ? 'text-pass' : l.o.tone === 'block' ? 'text-block' : 'text-hold')}>{l.o.word}</span></li>)}</ul>
            )}
          </Panel>
        </div>
      </div>
    </Page>
  )
}
