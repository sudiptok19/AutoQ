import { Link } from 'react-router-dom'
import { Activity, PackageX, PauseCircle, ShieldAlert, Truck, CheckCircle2 } from 'lucide-react'
import { useGet } from '../api/hooks'
import type { Containment, DashboardSummary, Heat, Lot, Shipment, FourMEvent } from '../api/types'
import { Card, CardHeader, Empty, Honesty, PageHeader, Pill, Stat, Status, ago, Mono, Dot, cx } from '../components/ui'
import { FactoryTwin } from '../components/FactoryTwin'
import { StackBar } from '../components/domain'

export default function Overview() {
  const { data: s } = useGet<DashboardSummary>('/dashboard/summary', { refetchInterval: 5000 })
  const { data: lots } = useGet<{ items: Lot[] }>('/lots')
  const { data: conts } = useGet<{ items: Containment[] }>('/containments')
  const { data: evs } = useGet<{ items: FourMEvent[] }>('/four-m-events')
  const { data: ships } = useGet<{ items: (Shipment & { loaded_units: number; expected_units: number })[] }>('/shipments')
  const { data: heats } = useGet<{ items: Heat[] }>('/heats')
  const active = conts?.items.filter(c => c.status === 'ACTIVE') ?? []
  const u = s?.units_by_status

  const stages = [
    { label: 'Material heats', value: heats?.items.length ?? '—', to: '/lots', hint: `${heats?.items.filter(h => h.held).length ?? 0} held` },
    { label: 'Units produced', value: u ? u.UNINSPECTED + u.PASS + u.HOLD + u.REJECT : '—', to: '/lots', hint: `${u?.UNINSPECTED ?? 0} awaiting inspection` },
    { label: 'Inspected PASS', value: u?.PASS ?? '—', to: '/inspect', hint: `${u?.HOLD ?? 0} hold · ${u?.REJECT ?? 0} reject` },
    { label: 'Dispatch-eligible', value: s?.dispatch_eligible_units ?? '—', to: '/packing', hint: 'unshipped, all gates clear' },
    { label: 'Open shipments', value: s?.open_shipments ?? '—', to: '/dispatch', hint: 'at dock' },
  ]

  return (
    <div>
      <PageHeader title="Control room"
        description="Live state of every serialized unit from material heat to consignee. Every number below is computed from recorded events." />

      <div className="mb-6 grid gap-5 xl:grid-cols-[1.4fr_1fr]">
        <Card className="flex flex-col overflow-hidden p-5">
          <div className="flex items-start justify-between gap-3">
            <div><div className="eyebrow">Factory twin · Line 1 &amp; Line 2</div><div className="mt-0.5 text-[16px] font-medium tracking-tight">Heat → Machining → Inspection → Packing → Dock</div></div>
            <Honesty kind="synthetic">ILLUSTRATIVE</Honesty>
          </div>
          <FactoryTwin className="mx-auto mt-2 max-w-[720px]" hotspots={[
            { station: 'heat', label: <>{heats?.items.length ?? '—'} heats · {heats?.items.filter(h => h.held).length ?? 0} held</>, tone: heats?.items.some(h => h.held) ? 'reject' : 'accent', dy: -6 },
            { station: 'inspection', label: <>PASS {u?.PASS ?? '—'} · HOLD {u?.HOLD ?? '—'}</>, tone: u?.HOLD ? 'hold' : 'pass', dy: -10 },
            { station: 'packing', label: <>{s?.dispatch_eligible_units ?? '—'} dispatch-eligible</>, tone: s?.held_packages ? 'hold' : 'pass', side: 'left', dy: 52 },
            { station: 'dock', label: <>{s?.open_shipments ?? '—'} open shipment{s?.open_shipments === 1 ? '' : 's'}</>, tone: 'info', dy: -14 },
          ]} />
          <div className="mt-auto grid grid-cols-2 gap-2 pt-3 sm:grid-cols-5">
            {stages.map((st, i) => (
              <Link key={st.label} to={st.to} className="group rounded-2xl bg-surface/70 px-3 py-2.5 transition-colors duration-[120ms] hover:bg-surface">
                <div className="flex items-center gap-1.5"><span className="num text-[10px] text-accent">{String(i + 1).padStart(2, '0')}</span><span className="truncate text-[11.5px] text-muted">{st.label}</span></div>
                <div className="display mt-1 text-[24px] leading-none tabular-nums">{st.value}</div>
                <div className="mt-1 truncate text-[10.5px] text-muted">{st.hint}</div>
              </Link>
            ))}
          </div>
        </Card>

        <div className="grid content-start gap-5 sm:grid-cols-2">
          <Stat label="First-pass yield" value={s?.first_pass_yield != null ? <>{Math.round(s.first_pass_yield * 100)}<span className="text-[20px] text-muted">%</span></> : '—'} tone="accent" icon={<CheckCircle2 size={15} />} sub="PASS ÷ inspections recorded" />
          <Stat label="Units on HOLD" value={u?.HOLD ?? '—'} tone={u?.HOLD ? 'hold' : 'neutral'} icon={<PauseCircle size={15} />} sub="awaiting quality-engineer review" />
          <Stat label="Held / seal-review packages" value={s?.held_packages ?? '—'} tone={s?.held_packages ? 'reject' : 'neutral'} icon={<PackageX size={15} />} sub="cannot pass the dispatch gate" />
          <Stat label="Active 4M containments" value={s?.active_containments ?? '—'} tone={s?.active_containments ? 'hold' : 'pass'} icon={<ShieldAlert size={15} />} sub={s?.active_containments ? 'release blocked on affected units' : 'no open change points'} />
          <Card className="p-5 sm:col-span-2">
            <div className="flex items-center justify-between"><span className="eyebrow">Drift monitor</span><Activity size={15} className="text-muted" /></div>
            <div className="mt-2 flex items-end justify-between gap-3">
              <div><span className={cx('display text-[40px] leading-none tabular-nums', s?.open_alerts ? 'text-hold' : '')}>{s?.open_alerts ?? '—'}</span><span className="ml-2 text-[12.5px] text-muted">open drift alert{s?.open_alerts === 1 ? '' : 's'}</span></div>
              <Link to="/spc" className="text-[12px] text-accent hover:underline">Open monitor →</Link>
            </div>
            <div className="mt-2 flex items-center gap-2 text-[11.5px] text-muted">CUSUM on anomaly scores <Honesty kind="not-probability" /></div>
          </Card>
        </div>
      </div>

      <div className="grid gap-5 xl:grid-cols-[1.4fr_1fr]">
        <div className="space-y-5">
          <Card>
            <CardHeader eyebrow="Dispatch gate" title="Recent load decisions" right={<Link to="/dispatch" className="text-[12px] text-accent hover:underline">Open dock →</Link>} />
            {!s?.recent_scans.length ? <Empty icon={<Truck size={20} />} title="No scans yet">Scan a sealed package at Dock 3 to see the gate decide.</Empty> :
              <ul className="divide-y divide-line">
                {s.recent_scans.map(sc => (
                  <li key={sc.scan_id} className="flex items-center gap-3 px-4 py-2.5">
                    <Status value={sc.decision} />
                    <Mono className="w-20">{sc.package_label ?? 'unknown'}</Mono>
                    <span className="min-w-0 flex-1 truncate text-[12.5px] text-muted">{sc.reasons.length ? sc.reasons.map(r => r.code).join(' · ') : 'all 11 gates passed'}</span>
                    <span className="text-[11.5px] text-muted">{ago(sc.decided_at)}</span>
                  </li>
                ))}
              </ul>}
          </Card>

          <Card>
            <CardHeader eyebrow="Genealogy" title="Production lots" right={<Link to="/lots" className="text-[12px] text-accent hover:underline">All lots →</Link>} />
            <div className="divide-y divide-line">
              {lots?.items.map(l => {
                const total = l.counts.PASS + l.counts.HOLD + l.counts.REJECT + l.counts.UNINSPECTED
                return (
                  <Link to={`/lots/${l.id}`} key={l.id} className="grid grid-cols-[110px_1fr_auto] items-center gap-4 px-4 py-3 hover:bg-surface-2">
                    <div><Mono className="font-semibold">{l.lot_code}</Mono><div className="text-[11px] text-muted">{total} units</div></div>
                    <StackBar parts={[{ value: l.counts.PASS, color: 'var(--pass)', label: 'PASS' }, { value: l.counts.HOLD, color: 'var(--hold)', label: 'HOLD' }, { value: l.counts.REJECT, color: 'var(--reject)', label: 'REJECT' }, { value: l.counts.UNINSPECTED, color: 'var(--line-strong)', label: 'UNINSPECTED' }]} />
                    <div className="flex gap-1.5">{l.held && <Pill tone="reject">QUARANTINED</Pill>}{l.containment_ids.length > 0 && <Pill tone="hold">CONTAINED</Pill>}</div>
                  </Link>
                )
              })}
            </div>
          </Card>
        </div>

        <div className="space-y-5">
          <Card>
            <CardHeader eyebrow="Change points" title="4M containment" right={<Link to="/containment" className="text-[12px] text-accent hover:underline">Manage →</Link>} />
            {!active.length ? <Empty icon={<ShieldAlert size={20} />} title="No active containment">Log a Man / Machine / Material / Method change to trigger deterministic containment.</Empty> :
              <ul className="divide-y divide-line">{active.map(c => {
                const ev = evs?.items.find(e => e.id === c.event_id)
                return (
                  <li key={c.id} className="px-4 py-3">
                    <div className="flex items-center gap-2"><Dot tone="hold" pulse /><Mono className="font-semibold">{ev?.code}</Mono><Pill tone="hold">{ev?.category}</Pill><span className="ml-auto text-[11.5px] text-muted">{ago(c.created_at)}</span></div>
                    <div className="mt-1 text-[12.5px] text-ink-2">{ev?.description}</div>
                    <div className="mt-2 flex flex-wrap gap-3 text-[11.5px] text-muted">
                      <span><span className="num text-ink">{c.affected_unit_ids.length}</span> units held</span>
                      {c.obligations.map(o => <span key={o.type}><span className="num text-ink">{o.completed}/{o.required}</span> {o.type === 'FULL_INSPECT_FIRST_N' ? 'first-piece' : 'rechecks'}</span>)}
                    </div>
                  </li>
                )
              })}</ul>}
          </Card>

          <Card>
            <CardHeader eyebrow="Movement" title="Shipments" />
            <ul className="divide-y divide-line">
              {ships?.items.map(sh => (
                <li key={sh.id} className="flex items-center gap-3 px-4 py-2.5">
                  <Mono className="w-20 font-semibold">{sh.code}</Mono>
                  <div className="min-w-0 flex-1"><div className="truncate text-[12.5px]">{sh.vehicle_no} · {sh.dock}</div><div className="text-[11px] text-muted">{sh.movements.at(-1)?.location ?? 'At dock'} {sh.movements.length ? `· ${ago(sh.movements.at(-1)!.occurred_at)}` : ''}</div></div>
                  <span className="num text-[11.5px] text-muted">{sh.loaded_units}/{sh.expected_units}</span>
                  <Status value={sh.status} />
                </li>
              ))}
            </ul>
          </Card>
        </div>
      </div>
    </div>
  )
}
