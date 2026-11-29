import { useEffect, useMemo, useState } from 'react'
import { Check, ChevronRight } from 'lucide-react'
import type { Ctx } from '../main'
import { HEATS, LOTS, PACKAGES, SHIPMENTS, UNITS } from '../data'
import { Button, EmptyState, ErrorState, HoldButton, Id, Page, Panel, Restricted, SkeletonRows, Tag, cx } from '../ui'

type Task = { id: string; what: string; where: string; done: boolean; who: string }

export default function Trace({ role, state, params, go }: Ctx) {
  const [q, setQ] = useState(params.q ?? 'H-7781'), [input, setInput] = useState(params.q ?? 'H-7781')
  const [reason, setReason] = useState('')
  const [executed, setExecuted] = useState(false)
  const [tasks, setTasks] = useState<Task[]>([])
  const [focus, setFocus] = useState<string | null>(null)
  useEffect(() => { if (params.q) { setQ(params.q); setInput(params.q); setExecuted(false) } }, [params.q])

  const hit = useMemo(() => UNITS.filter(u => u.heat === q || u.lot === q || u.pkg === q), [q])
  const pkgs = PACKAGES.filter(p => p.units.some(s => hit.some(u => u.serial === s)))
  const atPlant = hit.filter(u => u.where === 'Not packed' || u.where === 'In package')
  const onTruck = pkgs.filter(p => p.state === 'LOADED'), transit = pkgs.filter(p => p.state === 'IN_TRANSIT'), delivered = pkgs.filter(p => p.state === 'DELIVERED')
  const ship = (code: string | null) => SHIPMENTS.find(s => s.code === code)
  const units = (ps: typeof pkgs) => ps.reduce((a, p) => a + p.units.length, 0)
  const isQM = role === 'quality_manager'
  const lots = LOTS.filter(l => hit.some(u => u.lot === l.code)), heats = HEATS.filter(h => hit.some(u => u.heat === h.code))
  const shipments = SHIPMENTS.filter(s => pkgs.some(p => p.shipment === s.code))

  const execute = () => {
    setExecuted(true)
    setTasks([
      ...onTruck.map(p => ({ id: p.label, what: `Unload ${p.label} from truck ${ship(p.shipment)?.vehicle}`, where: `${ship(p.shipment)?.dock} · before departure`, done: false, who: 'Dispatcher' })),
      ...pkgs.filter(p => p.state === 'SEALED' || p.state === 'OPEN').map(p => ({ id: p.label, what: `Move ${p.label} to the quarantine cage`, where: 'Outbound bay', done: false, who: 'Operator' })),
      ...transit.map(p => ({ id: p.label, what: `Call the carrier to intercept ${ship(p.shipment)?.vehicle}`, where: `In transit to ${ship(p.shipment)?.customer}`, done: false, who: 'Quality manager' })),
      ...delivered.map(p => ({ id: p.label, what: `Notify ${ship(p.shipment)?.customer} to quarantine ${p.label}`, where: 'Delivered', done: false, who: 'Quality manager' })),
    ])
  }

  const Bucket = ({ title, n, detail, action, tone }: { title: string; n: number; detail: React.ReactNode; action: string; tone: 'stop' | 'call' | 'none' }) => (
    <div className={cx('px-4 py-4', n > 0 && tone === 'call' && 'bg-hold-soft')}>
      <p className="text-[14px] font-semibold text-ink-2">{title}</p>
      <p className="tnum mt-1 text-[26px] font-bold leading-none">{n} <span className="text-[15px] font-semibold text-ink-2">units</span></p>
      <p className="mt-2 text-[14px] text-ink-2">{n ? detail : 'None'}</p>
      {n > 0 && <p className={cx('mt-2 text-[14px] font-semibold', tone === 'call' ? 'text-hold' : 'text-ink')}>{action}</p>}
    </div>
  )

  const lane = (title: string, items: { id: string; label: React.ReactNode; sub: string; tone?: string; key: string[] }[]) => (
    <div className="min-w-[170px] flex-1">
      <p className="mb-2 text-[13px] font-semibold text-ink-2">{title}</p>
      <ul className="space-y-2">{items.map(it => {
        const lit = !focus || it.key.includes(focus)
        return <li key={it.id}><button onMouseEnter={() => setFocus(it.id)} onMouseLeave={() => setFocus(null)} onFocus={() => setFocus(it.id)} onBlur={() => setFocus(null)}
          onClick={() => it.id.startsWith('PKG') ? go('materials', { q: it.id }) : undefined}
          className={cx('press w-full rounded-lg border bg-panel px-3 py-2 text-left transition-opacity duration-150', lit ? 'border-line-strong opacity-100' : 'border-line opacity-40')}>
          <span className="block font-semibold">{it.label}</span><span className={cx('block text-[13px]', it.tone ?? 'text-ink-2')}>{it.sub}</span></button></li>
      })}</ul>
    </div>
  )
  const pkgKeys = (p: (typeof pkgs)[number]) => [p.label, ...new Set(UNITS.filter(u => p.units.includes(u.serial)).flatMap(u => [u.lot, u.heat])), p.shipment ?? '']

  return (
    <Page title="Trace & recall" sub="Start from any heat, lot or package: see what's affected and where it is now.">
      <form className="mb-6 flex flex-wrap items-end gap-2" onSubmit={e => { e.preventDefault(); setQ(input.trim().toUpperCase()); setExecuted(false) }}>
        <label className="flex w-full max-w-md flex-col gap-1 text-[14px] font-semibold">Trace
          <input value={input} onChange={e => setInput(e.target.value)} className="h-11 w-full rounded-lg border border-line-strong bg-panel px-3 font-mono text-[15px] font-normal outline-none focus:border-accent" /></label>
        <Button variant="primary" type="submit">Trace</Button>
        <span className="flex gap-1.5">{['H-7781', 'H-7790', 'L-2611-B', 'PKG-0005'].map(c => <button type="button" key={c} onClick={() => { setInput(c); setQ(c); setExecuted(false) }} className="press rounded-full border border-line-strong bg-panel px-3 py-1.5 font-mono text-[13px]">{c}</button>)}</span>
      </form>

      {state === 'loading' ? <Panel><SkeletonRows rows={4} cols={4} /></Panel> : state === 'error' ? <ErrorState what="the genealogy" onRetry={() => {}} />
        : state === 'empty' || hit.length === 0 ? <Panel><EmptyState title={state === 'empty' ? 'Trace something to start' : `Nothing recorded for ${q}`}>Enter a heat (H-7781), lot (L-2611-A) or package (PKG-0005) code. Serials trace through their lot.</EmptyState></Panel> : (
        <div className="space-y-6">
          <Panel title={<>What <Id>{q}</Id> affects</>} aside={<span className="tnum text-[14px] text-ink-2">{hit.length} units · {pkgs.length} packages</span>}>
            <div className="grid divide-y divide-line sm:grid-cols-4 sm:divide-x sm:divide-y-0">
              <Bucket title="At the plant" n={atPlant.length} tone="stop" detail={<>{pkgs.filter(p => p.state === 'SEALED' || p.state === 'OPEN').length} packages and loose units</>} action="Can still be stopped" />
              <Bucket title="On a truck, not left" n={units(onTruck)} tone="stop" detail={onTruck.map(p => p.label).join(', ')} action="Unload before departure" />
              <Bucket title="In transit" n={units(transit)} tone="call" detail={transit.map(p => `${ship(p.shipment)?.vehicle}`).join(', ')} action="Call the carrier" />
              <Bucket title="Delivered" n={units(delivered)} tone="call" detail={delivered.map(p => ship(p.shipment)?.customer).join(', ')} action="Notify the customer" />
            </div>
          </Panel>

          <div className="grid gap-6 lg:grid-cols-[1fr_1.1fr]">
            <Panel title={executed ? 'Recall in progress' : <>Recall <Id>{q}</Id></>}>
              {!executed ? (
                <div className="space-y-4 p-4">
                  <p className="text-[14.5px]">A recall holds all {hit.length} units in the system at once: passports are held and the dispatch gate refuses every affected package. It also creates the physical tasks above for people to carry out.</p>
                  <label className="block text-[14px] font-semibold">Reason (recorded in the audit trail)
                    <textarea value={reason} onChange={e => setReason(e.target.value)} disabled={!isQM} rows={3} placeholder="e.g. Supplier reported nodularity out of spec on this heat"
                      className="mt-1 w-full rounded-lg border border-line-strong bg-panel px-3 py-2 text-[14.5px] font-normal outline-none focus:border-accent disabled:bg-sunk" /></label>
                  <HoldButton tone="block" label={`Execute recall of ${q}`} holdingLabel="Keep holding to execute…" onConfirm={execute}
                    disabled={!isQM || reason.trim().length < 10} reason={!isQM ? 'Only a Quality Manager can execute a recall.' : 'Write a reason of at least 10 characters.'} />
                </div>
              ) : (
                <div className="space-y-4 p-4">
                  <div className="rounded-lg border border-line px-4 py-3">
                    <p className="flex items-center gap-2 font-semibold"><Check size={17} strokeWidth={3} className="text-pass" />Held in the system</p>
                    <p className="mt-1 text-[14px] text-ink-2">{hit.length} units held, {pkgs.length} packages blocked at the gate, passports held. Done the moment you executed.</p>
                  </div>
                  <div className="rounded-lg border border-hold-strong/50 bg-hold-soft px-4 py-3">
                    <p className="font-semibold text-hold">Physically dealt with: {tasks.filter(t => t.done).length} of {tasks.length}</p>
                    <p className="mt-1 text-[14px] text-ink-2">The system can't move crates. Each task below is done only when someone records it.</p>
                  </div>
                  <ul className="divide-y divide-line rounded-lg border border-line">{tasks.map(t => (
                    <li key={t.id + t.what} className="flex flex-wrap items-center gap-3 px-4 py-3">
                      <div className="min-w-0 flex-1"><p className={cx('font-semibold', t.done && 'text-ink-2 line-through')}>{t.what}</p><p className="text-[13.5px] text-ink-2">{t.where} · {t.who}</p></div>
                      {t.done ? <Tag tone="pass"><Check size={12} strokeWidth={3} />Done</Tag> : <Button size="sm" onClick={() => setTasks(ts => ts.map(x => x === t ? { ...x, done: true } : x))}>Record done</Button>}
                    </li>
                  ))}</ul>
                </div>
              )}
              {!isQM && !executed && <p className="border-t border-line px-4 py-3 text-[13.5px] text-ink-2">You can see the impact; a Quality Manager decides on the recall.</p>}
            </Panel>

            <Panel title="How it's connected" aside={<span className="text-[13px] text-ink-2">Point at an item to follow its path</span>}>
              <div className="flex gap-3 overflow-x-auto p-4">
                {lane('Material', heats.map(h => ({ id: h.code, key: [h.code], label: <Id>{h.code}</Id>, sub: h.supplier })))}
                <ChevronRight className="mt-9 shrink-0 text-line-strong" />
                {lane('Lots', lots.map(l => ({ id: l.code, key: [l.code, l.heat], label: <Id>{l.code}</Id>, sub: `${l.line} · ${hit.filter(u => u.lot === l.code).length} units` })))}
                <ChevronRight className="mt-9 shrink-0 text-line-strong" />
                {lane('Packages', pkgs.slice(0, 9).map(p => ({ id: p.label, key: pkgKeys(p), label: <Id>{p.label}</Id>,
                  sub: p.state === 'DELIVERED' ? 'Delivered' : p.state === 'IN_TRANSIT' ? 'In transit' : p.state === 'LOADED' ? 'On truck' : p.seal === 'SUSPICIOUS' ? 'Seal flagged' : 'At plant',
                  tone: p.state === 'IN_TRANSIT' || p.state === 'DELIVERED' ? 'text-hold font-semibold' : undefined })))}
                <ChevronRight className="mt-9 shrink-0 text-line-strong" />
                {lane('Shipments', shipments.map(s => ({ id: s.code, key: [s.code, ...pkgs.filter(p => p.shipment === s.code).flatMap(pkgKeys)], label: <Id>{s.code}</Id>, sub: `${s.vehicle} · ${s.customer}` })))}
              </div>
              {pkgs.length > 9 && <p className="border-t border-line px-4 py-2.5 text-[13.5px] text-ink-2">{pkgs.length - 9} more packages · <button className="font-semibold text-accent" onClick={() => go('materials', { q })}>see all in Materials</button></p>}
            </Panel>
          </div>
          {role === 'quality_engineer' && <Restricted>Quality engineers can trace and prepare the case; a Quality Manager executes the recall.</Restricted>}
        </div>
      )}
    </Page>
  )
}
