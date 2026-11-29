import { useEffect, useMemo, useRef, useState } from 'react'
import { ArrowDownUp, Network } from 'lucide-react'
import type { Ctx } from '../main'
import { CONTAINMENT, HEATS, LOTS, PACKAGES, UNITS, type Unit } from '../data'
import { Button, Drawer, EmptyState, ErrorState, Id, Page, Panel, QualityWord, SkeletonRows, Tag, cx } from '../ui'

const VIEWS = [
  { id: 'all', label: 'All units', test: (_: Unit) => true },
  { id: 'await', label: 'Awaiting inspection', test: (u: Unit) => u.quality === 'UNINSPECTED' },
  { id: 'hold', label: 'On hold', test: (u: Unit) => u.quality === 'HOLD' },
  { id: 'reject', label: 'Rejected', test: (u: Unit) => u.quality === 'REJECT' },
  { id: 'contained', label: 'Held by change point', test: (u: Unit) => u.contained },
  { id: 'ready', label: 'Passed, not packed', test: (u: Unit) => u.quality === 'PASS' && !u.pkg && !u.contained },
  { id: 'shipped', label: 'Shipped', test: (u: Unit) => u.where === 'In transit' || u.where === 'Delivered' },
] as const
type SortKey = 'serial' | 'quality' | 'inspected'
const ROW = 44

function Select({ label, value, onChange, options }: { label: string; value: string; onChange: (v: string) => void; options: [string, string][] }) {
  return (
    <label className="flex flex-col gap-1 text-[13px] font-semibold text-ink-2">{label}
      <select value={value} onChange={e => onChange(e.target.value)} className="h-10 rounded-lg border border-line-strong bg-panel px-2.5 text-[14.5px] font-normal text-ink outline-none focus:border-accent">
        {options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
      </select>
    </label>
  )
}

function UnitStory({ u, go }: { u: Unit; go: Ctx['go'] }) {
  const heat = HEATS.find(h => h.code === u.heat)!
  const pkg = PACKAGES.find(p => p.label === u.pkg)
  const step = (done: boolean, title: React.ReactNode, detail?: React.ReactNode) => (
    <li className="relative pb-5 pl-7 last:pb-0">
      <span className={cx('absolute left-0 top-1 size-3.5 rounded-full border-2', done ? 'border-ink bg-ink' : 'border-line-strong bg-panel')} aria-hidden />
      <p className={cx('font-semibold', !done && 'text-muted')}>{title}</p>{detail && <p className="text-[13.5px] text-ink-2">{detail}</p>}
    </li>
  )
  const plain = u.contained ? `Held: made after ${CONTAINMENT.short} (change point ${CONTAINMENT.id}). It can't be packed or shipped until Quality clears the change point.`
    : u.quality === 'HOLD' ? 'On hold: the vision check wasn\'t confident. It stays in the amber tray until a quality engineer reviews it.'
    : u.quality === 'REJECT' ? 'Rejected: it failed inspection and must stay in the red reject bin. It can never be packed.'
    : u.quality === 'UNINSPECTED' ? 'Made, not yet inspected. It can\'t be packed until it passes inspection.'
    : u.where === 'Not packed' ? 'Passed inspection and ready to pack.' : `Passed inspection. Now: ${u.where.toLowerCase()}${pkg ? ` (${pkg.label})` : ''}.`
  return (
    <div className="space-y-5">
      <div><QualityWord q={u.quality} />{u.contained && <span className="ml-2"><Tag tone="hold">Change point {CONTAINMENT.id}</Tag></span>}<p className="mt-2 text-[15px]">{plain}</p></div>
      <ol className="border-t border-line pt-4">
        {step(true, <>Material heat <Id>{heat.code}</Id> · {heat.grade}</>, `${heat.supplier} · received ${heat.received}`)}
        {step(true, <>Made in lot <Id>{u.lot}</Id> on {u.line}</>)}
        {step(u.quality !== 'UNINSPECTED', u.quality === 'UNINSPECTED' ? 'Inspection' : <>Inspected · <QualityWord q={u.quality} /></>, u.inspectedAt ?? 'Not yet')}
        {step(!!u.pkg, u.pkg ? <>Packed in <Id>{u.pkg}</Id></> : 'Packing', u.pkg ? `Order ${pkg?.order}` : undefined)}
        {step(u.where === 'On truck' || u.where === 'In transit' || u.where === 'Delivered', u.shipment ? <>Shipment <Id>{u.shipment}</Id> · {u.where.toLowerCase()}</> : 'Dispatch')}
      </ol>
      <div className="flex flex-wrap gap-2 border-t border-line pt-4">
        <Button size="sm" onClick={() => go('trace', { q: u.heat })}><Network size={14} />Trace heat {u.heat}</Button>
        {u.pkg && <Button size="sm" onClick={() => go('materials', { q: u.pkg! })}>Units in {u.pkg}</Button>}
      </div>
      {u.score !== null && (
        <details className="rounded-lg border border-line px-4 py-3 text-[13.5px]">
          <summary className="cursor-pointer font-semibold">Evidence</summary>
          <dl className="mt-3 grid grid-cols-2 gap-y-1.5"><dt className="text-ink-2">Anomaly score</dt><dd className="tnum">{u.score} <span className="text-ink-2">(not a probability)</span></dd>
            <dt className="text-ink-2">Hold at</dt><dd className="tnum">0.45</dd><dt className="text-ink-2">Reject at</dt><dd className="tnum">0.70</dd>
            <dt className="text-ink-2">Method</dt><dd>gd-0.3 · synthetic fixture</dd></dl>
        </details>
      )}
    </div>
  )
}

export default function Materials({ state, params, go }: Ctx) {
  const [q, setQ] = useState(params.q ?? params.serial ?? '')
  const [view, setView] = useState<string>('all')
  const [line, setLine] = useState('any'), [heat, setHeat] = useState('any'), [lot, setLot] = useState('any')
  const [group, setGroup] = useState<'none' | 'lot' | 'heat'>('none')
  const [sort, setSort] = useState<SortKey>('serial')
  const [open, setOpen] = useState<Unit | null>(null)
  const [scroll, setScroll] = useState(0)
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => { setQ(params.q ?? params.serial ?? ''); setOpen(params.serial ? UNITS.find(u => u.serial === params.serial) ?? null : null) }, [params.q, params.serial])

  type Row = { u?: Unit; head?: string; n?: number }
  const rows = useMemo((): Row[] => {
    const term = q.trim().toLowerCase()
    const test = VIEWS.find(v => v.id === view)!.test
    let list = UNITS.filter(u => test(u) && (line === 'any' || u.line === line) && (heat === 'any' || u.heat === heat) && (lot === 'any' || u.lot === lot)
      && (!term || [u.serial, u.lot, u.heat, u.pkg ?? '', u.shipment ?? ''].some(f => f.toLowerCase().includes(term))))
    const rank = { REJECT: 0, HOLD: 1, UNINSPECTED: 2, PASS: 3 }
    list = [...list].sort((a, b) => sort === 'quality' ? rank[a.quality] - rank[b.quality] : sort === 'inspected' ? (b.inspectedAt ?? '').localeCompare(a.inspectedAt ?? '') : a.serial.localeCompare(b.serial))
    if (group === 'none') return list.map(u => ({ u }))
    const out: Row[] = []
    const keyOf = (u: Unit) => group === 'lot' ? `${u.lot} · ${u.line}` : `${u.heat} · ${HEATS.find(h => h.code === u.heat)?.supplier}`
    const groups = new Map<string, Unit[]>()
    list.forEach(u => groups.set(keyOf(u), [...(groups.get(keyOf(u)) ?? []), u]))
    groups.forEach((us, k) => { out.push({ head: k, n: us.length }); us.forEach(u => out.push({ u })) })
    return out
  }, [q, view, line, heat, lot, group, sort])
  const unitCount = rows.filter(r => r.u).length
  const height = 560, first = Math.max(0, Math.floor(scroll / ROW) - 6), last = Math.min(rows.length, first + Math.ceil(height / ROW) + 12)
  const clear = () => { setQ(''); setView('all'); setLine('any'); setHeat('any'); setLot('any') }
  const filtered = q || view !== 'all' || line !== 'any' || heat !== 'any' || lot !== 'any'

  return (
    <Page title="Materials" sub={<>Every unit from material heat to customer. {UNITS.length.toLocaleString('en-IN')} units across {LOTS.length} lots.</>}>
      <div className="mb-4 flex flex-wrap gap-2" role="tablist" aria-label="Saved views">
        {VIEWS.map(v => {
          const c = UNITS.filter(v.test).length
          return <button key={v.id} role="tab" aria-selected={view === v.id} onClick={() => setView(v.id)}
            className={cx('press h-9 rounded-full border px-3.5 text-[14px] font-semibold', view === v.id ? 'border-ink bg-ink text-white' : 'border-line-strong bg-panel text-ink hover:border-ink-2')}>
            {v.label} <span className={cx('tnum ml-1 font-normal', view === v.id ? 'text-white/75' : 'text-muted')}>{c.toLocaleString('en-IN')}</span></button>
        })}
      </div>
      <Panel>
        <div className="grid gap-3 border-b border-line p-4 sm:grid-cols-[2fr_1fr_1fr_1fr_1fr]">
          <label className="flex flex-col gap-1 text-[13px] font-semibold text-ink-2">Search or scan
            <input value={q} onChange={e => setQ(e.target.value)} placeholder="Serial, lot, heat, package or shipment" spellCheck={false}
              className="h-10 rounded-lg border border-line-strong bg-panel px-3 font-mono text-[14.5px] font-normal text-ink outline-none focus:border-accent" /></label>
          <Select label="Line" value={line} onChange={setLine} options={[['any', 'All lines'], ['Line 1', 'Line 1'], ['Line 2', 'Line 2'], ['Line 3', 'Line 3']]} />
          <Select label="Material heat" value={heat} onChange={setHeat} options={[['any', 'All heats'], ...HEATS.map(h => [h.code, h.code] as [string, string])]} />
          <Select label="Lot" value={lot} onChange={setLot} options={[['any', 'All lots'], ...LOTS.map(l => [l.code, l.code] as [string, string])]} />
          <Select label="Group by" value={group} onChange={v => setGroup(v as typeof group)} options={[['none', 'No grouping'], ['lot', 'Lot'], ['heat', 'Material heat']]} />
        </div>
        <div className="flex items-center justify-between px-4 py-2.5 text-[13.5px] text-ink-2">
          <span aria-live="polite">Showing <b className="tnum text-ink">{unitCount.toLocaleString('en-IN')}</b> of {UNITS.length.toLocaleString('en-IN')} units</span>
          {filtered && <button onClick={clear} className="press font-semibold text-accent">Clear filters</button>}
        </div>

        {state === 'loading' ? <SkeletonRows rows={10} cols={5} /> : state === 'error' ? <div className="p-4"><ErrorState what="units" onRetry={() => {}} /></div>
          : state === 'empty' ? <EmptyState title="No units recorded yet">Units appear here as soon as a lot starts production. Start by receiving a material heat and creating a lot.</EmptyState>
          : unitCount === 0 ? <EmptyState title="No units match" action={<Button onClick={clear}>Clear filters</Button>}>Nothing matches <b>{q || 'these filters'}</b>. Check the code on the label, or widen the filters.</EmptyState>
          : (
            <div role="table" aria-rowcount={unitCount} className="text-[14.5px]">
              <div role="row" className="grid grid-cols-[1.4fr_1fr_0.8fr_0.7fr_1.3fr_1.2fr] gap-3 border-y border-line bg-ground/60 px-4 py-2 text-[13px] font-semibold text-ink-2">
                {(['Serial', 'Lot', 'Heat', 'Line', 'Inspection', 'Where now'] as const).map((h, i) => {
                  const key: SortKey | null = i === 0 ? 'serial' : i === 4 ? 'quality' : null
                  return <span role="columnheader" key={h}>{key ? <button onClick={() => setSort(key)} className={cx('press inline-flex items-center gap-1', sort === key && 'text-ink')}>{h}<ArrowDownUp size={12} /></button> : h}</span>
                })}
              </div>
              <div ref={box} onScroll={e => setScroll(e.currentTarget.scrollTop)} className="overflow-y-auto" style={{ height }}>
                <div style={{ height: rows.length * ROW, position: 'relative' }}>
                  {rows.slice(first, last).map((r, i) => {
                    const top = (first + i) * ROW
                    if (r.head) return <div key={'h' + r.head} className="absolute inset-x-0 flex items-center gap-2 bg-sunk px-4 font-semibold" style={{ top, height: ROW }}><Id>{r.head}</Id><span className="tnum font-normal text-ink-2">{r.n} units</span></div>
                    const u = r.u!
                    return (
                      <button role="row" key={u.serial} onClick={() => setOpen(u)} style={{ top, height: ROW }}
                        className={cx('absolute inset-x-0 grid grid-cols-[1.4fr_1fr_0.8fr_0.7fr_1.3fr_1.2fr] items-center gap-3 border-b border-line px-4 text-left hover:bg-ground', open?.serial === u.serial && 'bg-accent-soft')}>
                        <Id className="font-semibold">{u.serial}</Id><Id>{u.lot}</Id><Id>{u.heat}</Id><span>{u.line}</span>
                        <span className="flex items-center gap-2"><QualityWord q={u.quality} />{u.contained && <Tag tone="hold">Held</Tag>}</span>
                        <span className="truncate">{u.where}{u.pkg && <span className="text-ink-2"> · <Id>{u.pkg}</Id></span>}</span>
                      </button>
                    )
                  })}
                </div>
              </div>
            </div>
          )}
      </Panel>
      <Drawer open={!!open} onClose={() => setOpen(null)} title={open && <Id>{open.serial}</Id>}>{open && <UnitStory u={open} go={go} />}</Drawer>
    </Page>
  )
}
