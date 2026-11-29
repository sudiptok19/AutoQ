import type { ReactNode } from 'react'
import { ArrowRight, Ban, ChevronRight, Circle, Pause } from 'lucide-react'
import type { Ctx } from '../main'
import { CONTAINMENT, DRIFT, HOLDS, PACKAGES, PEOPLE, SHIPMENTS, UNITS } from '../data'
import { Button, EmptyState, ErrorState, Id, Page, Panel, QualityWord, Restricted, SkeletonRows, Tag, Term, cx } from '../ui'

const lot = UNITS.filter(u => u.lot === 'L-3011-A')
const done = lot.filter(u => u.quality !== 'UNINSPECTED')
const next = lot.find(u => u.quality === 'UNINSPECTED')!
const count = (q: string) => done.filter(u => u.quality === q).length

/* One row in a "waiting on" list: what, why it matters, the one action. */
function Item({ title, detail, tone = 'neutral', action }: { title: ReactNode; detail: ReactNode; tone?: 'neutral' | 'hold' | 'block'; action?: ReactNode }) {
  return (
    <li className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3.5">
      <span className={cx('flex size-8 shrink-0 items-center justify-center rounded-full', tone === 'hold' && 'bg-hold-soft text-hold', tone === 'block' && 'bg-block-soft text-block', tone === 'neutral' && 'bg-sunk text-ink-2')} aria-hidden>
        {tone === 'hold' ? <Pause size={15} strokeWidth={3} /> : tone === 'block' ? <Ban size={15} strokeWidth={3} /> : <Circle size={9} fill="currentColor" />}
      </span>
      <div className="min-w-0 flex-1"><p className="font-semibold">{title}</p><p className="text-[14px] text-ink-2">{detail}</p></div>
      {action}
    </li>
  )
}

function Progress({ value, total, label }: { value: number; total: number; label: string }) {
  return (
    <div>
      <div className="flex items-baseline justify-between text-[14px]"><span className="text-ink-2">{label}</span><span className="tnum font-semibold">{value} of {total}</span></div>
      <div className="mt-1.5 h-2.5 overflow-hidden rounded-full bg-sunk" role="progressbar" aria-valuenow={value} aria-valuemax={total} aria-label={label}>
        <div className="h-full rounded-full bg-ink" style={{ width: `${(value / total) * 100}%` }} />
      </div>
    </div>
  )
}

export default function Today({ role, state, go }: Ctx) {
  const p = PEOPLE[role]
  const first = p.name.split(' ')[0]
  if (state === 'loading') return <Page title={`Good afternoon, ${first}`} sub={p.place}><Panel><SkeletonRows rows={5} cols={3} /></Panel></Page>
  if (state === 'error') return <Page title={`Good afternoon, ${first}`} sub={p.place}><ErrorState what="your work list" onRetry={() => {}} /></Page>

  if (role === 'operator') return (
    <Page title={`Good afternoon, ${first}`} sub="Line 2 · inspection station L2-VIS · Shift A, 06:00–14:00">
      {state === 'empty' ? (
        <Panel><EmptyState title="Nothing is waiting on you" action={<Button variant="primary" onClick={() => go('inspect')}>Open the inspection station</Button>}>
          Every unit made so far on Line 2 is inspected and every open package is sealed. New units appear here as the line produces them.</EmptyState></Panel>
      ) : (
        <div className="grid items-start gap-6 lg:grid-cols-[1.35fr_1fr]">
          <Panel className="p-5 sm:p-6">
            <p className="text-[14px] font-semibold text-ink-2">Continue where you left off</p>
            <h2 className="mt-1 text-[24px] font-bold tracking-tight">Inspect lot <Id>L-3011-A</Id></h2>
            <div className="mt-4"><Progress value={done.length} total={lot.length} label="Units inspected in this lot" /></div>
            <div className="mt-5 flex flex-wrap items-center gap-3">
              <Button variant="primary" size="lg" onClick={() => go('inspect', { serial: next.serial })}>Inspect next unit <ArrowRight size={18} /></Button>
              <span className="text-[14px] text-ink-2">Next: <Id className="font-semibold text-ink">{next.serial}</Id></span>
            </div>
            <p className="mt-5 border-t border-line pt-4 text-[14px] text-ink-2">
              This shift: <b className="tnum text-ink">{done.length}</b> inspected · <span className="text-pass">{count('PASS')} pass</span> · <span className="text-hold">{count('HOLD')} on hold</span> · <span className="text-block">{count('REJECT')} rejected</span>
            </p>
          </Panel>
          <div className="space-y-6">
            <Panel title="Waiting on you">
              <ul className="divide-y divide-line">
                <Item tone="hold" title={<>Full check on the first 5 parts after the spindle change</>}
                  detail={<>{CONTAINMENT.firstPiece.done} of {CONTAINMENT.firstPiece.required} done. Quality asked for this after {CONTAINMENT.short} at 11:40 today.</>}
                  action={<Button size="sm" onClick={() => go('inspect', { serial: next.serial })}>Inspect</Button>} />
                <Item title={<>Package <Id>PKG-0007</Id> is open with 6 of 8 units</>} detail="Order SO-1006 for Kolkata service parts."
                  action={<Button size="sm" onClick={() => go('pack')}>Continue packing</Button>} />
              </ul>
            </Panel>
            <Panel title="Waiting on Quality">
              <ul className="divide-y divide-line">
                <Item tone="hold" title={`${count('HOLD')} parts from your station are on hold`} detail="Keep them in the amber HOLD tray. Quality will review them; you don't need to do anything else." />
              </ul>
            </Panel>
          </div>
        </div>
      )}
    </Page>
  )

  if (role === 'dispatcher') {
    const truck = SHIPMENTS.find(s => s.code === 'SHP-0003')!
    const loaded = PACKAGES.filter(pk => pk.shipment === truck.code && pk.state === 'LOADED').reduce((a, pk) => a + pk.units.length, 0)
    return (
      <Page title={`Good afternoon, ${first}`} sub="Docks 1–3 · Shift A">
        {state === 'empty' ? (
          <Panel><EmptyState title="No trucks at the docks" action={<Button onClick={() => go('dock')}>Open the dock board</Button>}>When planning assigns a truck to a dock, it appears here with its order and what to load.</EmptyState></Panel>
        ) : (
          <div className="grid gap-6 lg:grid-cols-[1.35fr_1fr]">
            <Panel className="p-5 sm:p-6">
              <p className="text-[14px] font-semibold text-ink-2">Loading now · {truck.dock}</p>
              <h2 className="mt-1 text-[24px] font-bold tracking-tight">Truck <Id>{truck.vehicle}</Id> to {truck.customer}</h2>
              <div className="mt-4"><Progress value={loaded} total={truck.expected} label={`Units loaded for ${truck.order}`} /></div>
              <div className="mt-5"><Button variant="primary" size="lg" onClick={() => go('dock', { shipment: truck.code })}>Continue loading <ArrowRight size={18} /></Button></div>
            </Panel>
            <Panel title="Needs your attention">
              <ul className="divide-y divide-line">
                <Item tone="block" title={<>Keep <Id>PKG-0005</Id> off the truck</>} detail="Its seal looked tampered at the last check. It's in the quarantine cage; Quality is reviewing it." />
                <Item title={<>Dock 1: truck <Id>MH-12-QT-2210</Id> is waiting</>} detail="Order SO-1006 · 16 units · nothing loaded yet."
                  action={<Button size="sm" onClick={() => go('dock', { shipment: 'SHP-0004' })}>Open</Button>} />
              </ul>
            </Panel>
            <Panel title="Docks" className="lg:col-span-2">
              <table className="w-full text-left text-[14.5px]">
                <thead className="text-[13px] text-ink-2"><tr className="border-b border-line"><th className="px-4 py-2 font-semibold">Dock</th><th className="font-semibold">Truck</th><th className="font-semibold">Order</th><th className="font-semibold">Destination</th><th className="font-semibold">Status</th><th /></tr></thead>
                <tbody className="divide-y divide-line">
                  {SHIPMENTS.map(s => (
                    <tr key={s.code} className="hover:bg-ground/70">
                      <td className="px-4 py-3 font-semibold">{s.dock}</td><td><Id>{s.vehicle}</Id></td><td><Id>{s.order}</Id></td><td>{s.customer}</td>
                      <td>{s.status === 'OPEN' ? 'Loading' : s.status === 'IN_TRANSIT' ? 'Departed' : 'Delivered'}</td>
                      <td className="pr-4 text-right">{s.status === 'OPEN' && <button onClick={() => go('dock', { shipment: s.code })} className="press inline-flex items-center gap-1 text-[14px] font-semibold text-accent">Open <ChevronRight size={15} /></button>}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </Panel>
          </div>
        )}
      </Page>
    )
  }

  if (role === 'quality_engineer') return (
    <Page title="Review queue" sub="Everything waiting on Quality, oldest first. Lines 1–3.">
      {state === 'empty' ? (
        <Panel><EmptyState title="Nothing is waiting on Quality">Parts on hold, seal reviews and change-point checks appear here the moment they need a decision.</EmptyState></Panel>
      ) : (
        <div className="space-y-6">
          <Panel title="Change point on Line 2" aside={<Tag tone="hold">{CONTAINMENT.held} units held</Tag>}>
            <ul className="divide-y divide-line">
              <Item tone="hold" title={<>{CONTAINMENT.what} · <Id>{CONTAINMENT.id}</Id></>}
                detail={<>Logged {CONTAINMENT.at.toLowerCase()}. Units made after it can't ship until the first {CONTAINMENT.firstPiece.required} parts pass a full check ({CONTAINMENT.firstPiece.done} done) and a Quality Manager clears it.</>} />
              <Item tone="hold" title={<>Suspected drift on {DRIFT.line}</>}
                detail={<>{DRIFT.note} This is a prompt to investigate, not a defect finding. Detected by a <Term explain="A cumulative-sum chart: it adds up small upward shifts in the anomaly score until they cross a limit.">CUSUM</Term> check since {DRIFT.since}.</>}
                action={<Button size="sm" onClick={() => go('trace', { q: 'L-3011-A' })}>Investigate</Button>} />
            </ul>
          </Panel>
          <Panel title="Waiting for a decision" aside={<span className="text-[13.5px] text-ink-2">{HOLDS.length + 1} items</span>}>
            <table className="w-full text-left text-[14.5px]">
              <thead className="text-[13px] text-ink-2"><tr className="border-b border-line"><th className="px-4 py-2 font-semibold">Item</th><th className="font-semibold">What</th><th className="font-semibold">Line</th><th className="font-semibold">Waiting</th><th /></tr></thead>
              <tbody className="divide-y divide-line">
                <tr><td className="px-4 py-3"><Id className="font-semibold">PKG-0005</Id></td><td><Tag tone="block">Seal looked tampered</Tag></td><td>Dock 3</td><td className="tnum">25 min</td><td className="pr-4 text-right"><Button size="sm">Review seal</Button></td></tr>
                {HOLDS.map(h => (
                  <tr key={h.serial}>
                    <td className="px-4 py-3"><Id className="font-semibold">{h.serial}</Id></td>
                    <td><QualityWord q="HOLD" /> <span className="text-[13.5px] text-ink-2">· vision check not confident (score {h.score})</span></td>
                    <td>{h.line}</td><td className="tnum">{h.waiting}</td>
                    <td className="pr-4 text-right"><Button size="sm" onClick={() => go('materials', { serial: h.serial })}>Review</Button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Panel>
        </div>
      )}
    </Page>
  )

  // Quality manager
  const status = [
    { name: 'Line 1', ok: true, note: 'Running · no open issues' },
    { name: 'Line 2', ok: false, note: `Change point ${CONTAINMENT.id} · ${CONTAINMENT.held} units held` },
    { name: 'Line 3', ok: true, note: 'Running · no open issues' },
    { name: 'Dock 1', ok: true, note: 'Truck waiting · SO-1006' },
    { name: 'Dock 3', ok: false, note: 'PKG-0005 seal under review' },
  ]
  return (
    <Page title="Decisions" sub="What needs a Quality Manager now, and where the plant isn't normal.">
      <Panel title="Plant status" className="mb-6">
        <ul className="grid divide-y divide-line sm:grid-cols-5 sm:divide-x sm:divide-y-0">
          {status.map(s => (
            <li key={s.name} className={cx('px-4 py-3', !s.ok && 'bg-hold-soft')}>
              <p className="font-semibold">{s.name}</p>
              <p className={cx('text-[13.5px]', s.ok ? 'text-ink-2' : 'font-semibold text-hold')}>{s.note}</p>
            </li>
          ))}
        </ul>
      </Panel>
      {state === 'empty' ? (
        <Panel><EmptyState title="No decisions waiting">Containment clearances, recall executions and releases appear here when they need your approval.</EmptyState></Panel>
      ) : (
        <Panel title="Waiting for your decision">
          <ul className="divide-y divide-line">
            <Item tone="hold" title={<>Clear change point <Id>{CONTAINMENT.id}</Id> on Line 2</>}
              detail={<>{CONTAINMENT.held} units held since {CONTAINMENT.at.toLowerCase()}. First-piece checks: {CONTAINMENT.firstPiece.done} of {CONTAINMENT.firstPiece.required}.</>}
              action={<div className="w-[260px]"><Restricted>Available after all {CONTAINMENT.firstPiece.required} first-piece checks pass</Restricted></div>} />
            <Item title="Investigate a supplier or material concern" detail="Trace any heat, lot or package to see what is at the plant, on trucks and delivered, before deciding on a recall."
              action={<Button size="sm" onClick={() => go('trace', { q: 'H-7781' })}>Open trace</Button>} />
          </ul>
        </Panel>
      )}
    </Page>
  )
}
