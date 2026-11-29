/* Dispatch gate, redesigned (UX batch 2). Same API calls, decisions and device event ids as the classic page;
   what changes is what the dispatcher reads: the decision as an instruction band (what to do with the crate and
   why, in plain words), gate checks and codes as evidence, departure behind hold-to-confirm, and the
   demonstration tools folded away. The reconciliation, recovery and seal-recheck components are the classic ones,
   rendered in the v2 scope, so their names and behaviour are unchanged. */
import { useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { ChevronDown, Truck } from 'lucide-react'
import { useAct, useGet } from '../api/hooks'
import { api } from '../api/client'
import { useAuth } from '../auth/auth'
import type { Order, Reason, ScanDecision } from '../api/types'
import { Modal, ago, fmtTime } from '../components/ui'
import { GateChecklist } from '../components/domain'
import { Band, Button, EmptyState, HoldButton, Id, Page, Panel, Restricted, ScanField, SkeletonRows, Tag, type BandTone } from '../components/v2'
import { describeReason, leadReason, type ReasonText } from '../lib/reasons'
import { forgeToken } from '../lib/token'
import { Reconciliation, SealRecheck, deviceId, nextEventId, type PkgView, type ShipView } from './Dispatch'

const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(' ')
const toneOf = (r: ReasonText): BandTone => r.tone === 'block' ? 'block' : r.tone === 'hold' ? 'hold' : 'prov'
const STATUS: Record<string, string> = { OPEN: 'Loading', CLOSED: 'Closed, ready to leave', IN_TRANSIT: 'Departed', DELIVERED: 'Delivered' }
const plural = (n: number, one: string, many = one + 's') => `${n} ${n === 1 ? one : many}`

/* The decision: LOAD ACCEPTED or LOAD BLOCKED, then what to do with the crate and why. Codes stay in the evidence. */
function Decision({ d, vehicle }: { d: ScanDecision; vehicle?: string }) {
  const ok = d.decision === 'ACCEPTED'
  const lead = ok ? null : leadReason(d.reasons) ?? describeReason('BLOCKED_UNKNOWN', 'The gate refused this crate.')
  const crate = d.package_label ?? 'this crate'
  return (
    <Band tone={ok ? 'pass' : toneOf(lead!)} word={ok ? 'LOAD ACCEPTED' : 'LOAD BLOCKED'}
      instruction={ok ? `Load ${crate} onto ${vehicle ? `truck ${vehicle}` : 'the truck'}.` : lead!.instruction}
      why={ok ? `All ${d.checks.length} checks passed. ${d.shipment_progress.loaded_units} of ${d.shipment_progress.expected_units} units are on the manifest.`
        : `${lead!.title}. ${lead!.why}`}
      actions={<span className="flex flex-wrap items-center gap-2 text-[13px] text-ink-2">
        <Id>{d.package_label ?? 'unidentified label'}</Id> · {fmtTime(d.decided_at)} · {d.decided_by}
        {d.replay && <Tag tone="accent">REPLAY · original decision returned</Tag>}</span>}
      evidence={<div className="space-y-3">
        {d.reasons.length > 0 && <ul className="space-y-1">{d.reasons.map((r: Reason, i) => <li key={i}><Id className="font-semibold">{r.code}</Id> · {r.message}</li>)}</ul>}
        <GateChecklist checks={d.checks} />
        <p className="text-muted">Event <Id>{d.client_event_id}</Id>. Retrying the same event returns this same decision.</p>
      </div>} />
  )
}

/* Close or departure refused: the blockers the server listed, in plain words. */
function Refusal({ error, what }: { error: unknown; what: string }) {
  const e = error as { message?: string; details?: { blockers?: Reason[] } }
  const blockers = e?.details?.blockers ?? []
  const lead = leadReason(blockers)
  return <Band compact tone={lead ? toneOf(lead) : 'block'} word={`Can't ${what} yet`} instruction={lead?.instruction ?? 'Resolve the items listed, then try again.'}
    why={lead ? `${lead.title}. ${lead.why}` : e?.message}
    evidence={blockers.length ? <ul className="space-y-1">{blockers.map((b, i) => <li key={i}><Id className="font-semibold">{b.code}</Id> · {b.message}</li>)}</ul> : undefined} />
}

function sealState(p: PkgView) {
  const sc = p.last_seal_check
  if (p.state === 'SEAL_REVIEW' || sc?.result === 'SUSPICIOUS') return { tag: <Tag tone="block">Seal looks tampered</Tag>, fresh: false }
  const fresh = sc?.kind === 'RECHECK' && sc.result === 'INTACT' && Date.now() - new Date(sc.created_at).getTime() < 60 * 60_000
  if (fresh) return { tag: <span className="text-[13.5px] text-ink-2">Seal checked {ago(sc!.created_at)}</span>, fresh }
  if (sc?.kind === 'RECHECK' && sc.result === 'UNVERIFIABLE') return { tag: <Tag tone="hold">Seal unclear · check again</Tag>, fresh }
  return { tag: <Tag tone="hold">Seal check needed</Tag>, fresh }
}

export default function DispatchV2() {
  const { can } = useAuth()
  const { data: ships, error: shipsError, refetch } = useGet<{ items: ShipView[] }>('/shipments', { refetchInterval: 6000 })
  const { data: orders } = useGet<{ items: Order[] }>('/orders')
  const [sp] = useSearchParams(); const wanted = sp.get('shipment')
  const [picked, setShipId] = useState<string | null>(wanted)
  useEffect(() => { if (wanted) setShipId(wanted) }, [wanted])
  const shipId = picked ?? ships?.items.find(s => s.status === 'OPEN')?.id ?? ships?.items[0]?.id ?? ''
  const listed = ships?.items.find(s => s.id === shipId)
  const { data: detail } = useGet<ShipView>(shipId ? `/shipments/${shipId}` : null, { refetchInterval: 6000 })
  const ship = detail?.id === shipId ? detail : listed
  const { data: pkgs } = useGet<{ items: PkgView[] }>('/packages')
  const [decision, setDecision] = useState<ScanDecision | null>(null)
  const [recheck, setRecheck] = useState<PkgView | null>(null)
  const [paste, setPaste] = useState('')
  const [lastEvent, setLastEvent] = useState<{ id: string; token: string } | null>(null)
  const scan = useAct((b: { token: string; id?: string }) => { const id = b.id ?? nextEventId(); setLastEvent({ id, token: b.token }); return api.post<ScanDecision>(`/shipments/${shipId}/scans`, { token: b.token, client_event_id: id, device_id: deviceId }) })
  const close = useAct(() => api.post(`/shipments/${shipId}/close`, {}))
  const move = useAct((type: string) => api.post(`/shipments/${shipId}/events`, { type, location: type === 'DEPARTED' ? 'Plant gate' : type === 'DELIVERED' ? orders?.items.find(o => o.id === ship?.order_id)?.destination : 'Checkpoint' }))
  const doScan = (token: string, id?: string) => scan.mutate({ token, id }, { onSuccess: setDecision })

  const order = orders?.items.find(o => o.id === ship?.order_id)
  const atDock = pkgs?.items.filter(p => p.token && !p.shipment_id && ['SEALED', 'SEAL_REVIEW'].includes(p.state)) ?? []
  const mine = atDock.filter(p => p.order_id === ship?.order_id), others = atDock.filter(p => p.order_id !== ship?.order_id)
  const loaded = pkgs?.items.filter(p => ship?.loaded_package_ids.includes(p.id)) ?? []
  const dispatcher = can('dispatcher')
  const open = ship?.status === 'OPEN'
  const tamper = (t: string) => forgeToken(t, p => { p.order = 'ord_9999' })

  const picker = (
    <label className="flex items-center gap-2 text-[14px] font-semibold text-ink-2">Truck
      <select value={shipId} onChange={e => { setShipId(e.target.value); setDecision(null); scan.reset(); close.reset(); move.reset() }}
        className="h-10 max-w-[320px] rounded-lg border border-line-strong bg-panel px-2.5 text-[14.5px] font-normal text-ink outline-none focus:border-accent">
        {ships?.items.map(s => <option key={s.id} value={s.id}>{s.code} · {s.dock} · {STATUS[s.status] ?? s.status}</option>)}
      </select></label>
  )

  const crate = (p: PkgView, foreign = false) => {
    const seal = sealState(p)
    const contained = p.units.some(u => u.eligibility.blockers.some(b => b.code === 'CONTAINMENT_ACTIVE'))
    return (
      <li key={p.id} data-testid={`crate-${p.label}`} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3">
        <div className="min-w-0 flex-1">
          <p className="flex flex-wrap items-center gap-2"><Id className="text-[15px] font-semibold">{p.label}</Id>
            <span className="text-[13.5px] text-ink-2">{plural(p.unit_ids.length, 'unit')}</span>
            {foreign && <Tag>{orders?.items.find(o => o.id === p.order_id)?.order_no}</Tag>}
            {p.held && <Tag tone="block">Held</Tag>}{contained && <Tag tone="hold">Change point</Tag>}</p>
          <p className="mt-0.5">{seal.tag}</p>
        </div>
        <div className="flex gap-2">
          <Button size="sm" className="max-sm:h-11 max-sm:px-4" disabled={!dispatcher} onClick={() => setRecheck(p)}>Seal check{seal.fresh ? ' ✓' : ''}</Button>
          <Button size="sm" variant="primary" className="max-sm:h-11 max-sm:px-5" disabled={!dispatcher || !open} loading={scan.isPending && scan.variables?.token === p.token} onClick={() => doScan(p.token!)}>Scan</Button>
        </div>
      </li>
    )
  }

  if (shipsError) return <div data-ui="v2"><Page title="Dock & trucks"><Restricted>Couldn't load the trucks. Check the connection; nothing was changed.</Restricted><div className="mt-3"><Button onClick={() => refetch()}>Try again</Button></div></Page></div>
  if (!ships) return <div data-ui="v2"><Page title="Dock & trucks"><Panel><SkeletonRows rows={6} cols={4} /></Panel></Page></div>
  if (!ships.items.length) return <div data-ui="v2"><Page title="Dock & trucks"><Panel><EmptyState title="No trucks are assigned to a dock">When planning creates a shipment for an order, its truck appears here with the crates to load.</EmptyState></Panel></Page></div>

  return (
    <div data-ui="v2" className="-mx-4 -my-6 lg:-mx-8 lg:-my-8">
      <Page title={ship ? `${ship.dock} · ${ship.code}` : 'Dock & trucks'} actions={picker}
        sub={ship && <>Truck <Id>{ship.vehicle_no}</Id>{order ? <> to {order.destination} · order <Id>{order.order_no}</Id></> : null}</>}>
        {!dispatcher && <div className="mb-5"><Restricted>Loading is recorded by dispatchers. You can follow this truck here.</Restricted></div>}

        {ship && (
          <Panel className="mb-6">
            <div className="grid gap-5 p-5 md:grid-cols-[1fr_auto] md:items-center">
              <div>
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <p className="flex items-center gap-2 text-[15px] font-semibold"><Truck size={17} aria-hidden />{STATUS[ship.status] ?? ship.status}</p>
                  <p className="tnum text-[15px]"><b>{ship.loaded_units}</b> of {ship.expected_units} units loaded · {plural(ship.loaded_package_ids.length, 'package')}</p>
                </div>
                <div className="mt-2 h-3 overflow-hidden rounded-full bg-sunk" role="progressbar" aria-label="Units loaded" aria-valuenow={ship.loaded_units} aria-valuemax={ship.expected_units}>
                  <div className="h-full rounded-full bg-ink transition-[width] duration-200" style={{ width: `${Math.min(100, (ship.loaded_units / Math.max(1, ship.expected_units)) * 100)}%` }} />
                </div>
                {loaded.length > 0 && <p className="mt-2 text-[13.5px] text-ink-2">On the truck: {loaded.map((p, i) => <span key={p.id}>{i ? ', ' : ''}<Id>{p.label}</Id></span>)}</p>}
                {ship.movements.length > 0 && <p className="mt-1 text-[13.5px] text-ink-2">{ship.movements.map((m, i) => <span key={i}>{i ? ' · ' : ''}{m.type === 'DEPARTED' ? 'Left' : m.type === 'DELIVERED' ? 'Delivered' : 'Checkpoint'} {m.location} {ago(m.occurred_at)}</span>)}</p>}
              </div>
              {dispatcher && (
                <div className="w-full md:w-[260px]">
                  {ship.status === 'OPEN' && <><Button variant="primary" className="w-full" loading={close.isPending} onClick={() => close.mutate(undefined)}>Close manifest</Button>
                    <p className="mt-1.5 text-[12.5px] text-muted">Closing checks every crate again. No crates can be added after.</p></>}
                  {ship.status === 'CLOSED' && <HoldButton label="Record departure" holdingLabel="Keep holding to record departure…" onConfirm={() => move.mutate('DEPARTED')} />}
                  {ship.status === 'IN_TRANSIT' && <Button className="w-full" loading={move.isPending} onClick={() => move.mutate('DELIVERED')}>Record delivery</Button>}
                </div>
              )}
            </div>
            {(close.error || move.error) && <div className="border-t border-line p-4"><Refusal error={close.error || move.error} what={close.error ? 'close the manifest' : 'record that'} /></div>}
          </Panel>
        )}

        {ship && <Reconciliation ship={ship} />}

        <div className="grid gap-6 xl:grid-cols-[1.15fr_1fr]">
          <div className="min-w-0 space-y-6">
            {dispatcher && (
              <Panel className="p-5">
                <ScanField big label="Scan the crate label" placeholder="Scan the QR on the crate label" disabled={!open} onSubmit={v => doScan(v)}
                  hint={open ? 'A handheld scanner types the label code here and presses Enter.' : 'This truck\'s manifest is closed, so scanning is off.'} />
              </Panel>
            )}
            <Panel title={`Crates for this order (${mine.length})`} aside={<span className="text-[13px] text-ink-2">Sealed, waiting at the dock</span>}>
              {mine.length ? <ul className="divide-y divide-line">{mine.map(p => crate(p))}</ul>
                : <p className="px-4 py-5 text-[14px] text-ink-2">No sealed crates for this order are waiting. Packing seals them at the bench; they appear here when ready.</p>}
            </Panel>
            <details className="group rounded-xl border border-dashed border-line-strong bg-panel">
              <summary className="flex cursor-pointer list-none items-center justify-between px-4 py-3 text-[14px] font-semibold text-ink-2">
                Demo tools · try to break the gate <ChevronDown size={16} className="transition-transform duration-200 group-open:rotate-180" aria-hidden /></summary>
              <div className="space-y-3 border-t border-line p-4">
                <p className="text-[13px] text-ink-2">For demonstrations and testing. Each sends a real scan that the gate judges like any other.</p>
                <div className="grid gap-2 sm:grid-cols-2">
                  <Button disabled={!dispatcher || !mine[0]} onClick={() => doScan(tamper(mine[0].token!))}>Forged QR (order edited)</Button>
                  <Button disabled={!dispatcher || !lastEvent} onClick={() => lastEvent && doScan(lastEvent.token, lastEvent.id)}>Network retry (same event)</Button>
                  <Button disabled={!dispatcher || !loaded[0]} onClick={() => doScan(loaded[0].token!)}>Re-scan loaded package</Button>
                  <Button disabled={!dispatcher || !others[0]} onClick={() => doScan(others[0].token!)}>Wrong-order package</Button>
                </div>
                <form className="flex gap-2" onSubmit={e => { e.preventDefault(); if (paste.trim()) doScan(paste.trim()) }}>
                  <input value={paste} onChange={e => setPaste(e.target.value)} placeholder="Paste any AQ1.… token" aria-label="Label token"
                    className="h-10 flex-1 rounded-lg border border-line-strong bg-panel px-3 font-mono text-[13px] text-ink outline-none focus:border-accent" />
                  <Button disabled={!dispatcher || !paste.trim()}>Scan</Button>
                </form>
                {others.length > 0 && <div><p className="mb-1 text-[13px] font-semibold text-ink-2">Crates for other orders at the dock</p><ul className="divide-y divide-line rounded-lg border border-line">{others.map(p => crate(p, true))}</ul></div>}
              </div>
            </details>
          </div>

          <div className="min-w-0 space-y-6">
            <div className="xl:sticky xl:top-20">
              {scan.error ? <Band tone="block" word="Not recorded" instruction="Keep the crate where it is and scan it again."
                why={(scan.error as { message?: string }).message ?? 'The scan didn\'t reach the server.'} />
                : decision ? <Decision d={decision} vehicle={ship?.vehicle_no} />
                : <Panel><p className="px-5 py-8 text-center text-[14.5px] text-ink-2">Scan a crate. The result appears here at once: load it, or keep it off the truck and why.</p></Panel>}
            </div>
            <Panel title={`Scans at this dock · ${ship?.code ?? ''}`}>
              <ul className="max-h-96 divide-y divide-line overflow-y-auto">
                {ship?.scans?.map(s => {
                  const ok = s.decision === 'ACCEPTED', lead = ok ? null : leadReason(s.reasons)
                  return <li key={s.scan_id + s.decided_at}><button onClick={() => setDecision(s)} className={cx('flex w-full items-center gap-3 px-4 py-2.5 text-left hover:bg-sunk', decision?.scan_id === s.scan_id && 'bg-accent-soft')}>
                    <Id className="min-w-0 max-w-[45%] shrink truncate font-semibold">{s.package_label ?? 'unknown'}</Id>
                    <span className={cx('min-w-0 flex-1 truncate text-right text-[14px] font-semibold sm:text-left', ok ? 'text-ink-2' : lead?.tone === 'hold' ? 'text-hold' : 'text-block')}>{ok ? 'Loaded' : lead?.title ?? 'Blocked'}</span>
                    <span className="tnum text-[12.5px] text-muted">{fmtTime(s.decided_at)}</span></button></li>
                })}
                {!ship?.scans?.length && <li className="px-4 py-5 text-[14px] text-ink-2">Every scan is recorded here, refused ones included.</li>}
              </ul>
            </Panel>
          </div>
        </div>
      </Page>
      <Modal open={!!recheck} onClose={() => setRecheck(null)} title={`Seal recheck · ${recheck?.label}`}>{recheck && <div data-ui="v2" className="bg-transparent"><SealRecheck pkg={recheck} onClose={() => setRecheck(null)} /></div>}</Modal>
    </div>
  )
}
