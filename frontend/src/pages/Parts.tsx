/* Parts & profiles: what each line inspects. Operators never choose a part type: they pick a lot, and the lot's part
   decides which golden reference and thresholds judge the capture. This screen sets that chain up:
   part → inspection profile per camera station → golden reference → calibration → lots. */
import { useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { Camera, Check, Circle, FlaskConical, Layers, Plus, Ruler, SlidersHorizontal, Upload } from 'lucide-react'
import { api, evidenceSrc } from '../api/client'
import { useAct, useGet } from '../api/hooks'
import type { Heat, InspectionProfile, Line, Lot, Part } from '../api/types'
import { useAuth } from '../auth/auth'
import { Button, Card, CardHeader, Empty, ErrorBox, Field, Honesty, Input, Modal, Mono, PageHeader, Pill, Select, Spinner, Textarea, cx, fmtDateTime } from '../components/ui'
import { StackBar } from '../components/domain'
import { FAMILY_LABEL, PartGlyph, partFamily, type PartFamily } from '../components/PartGlyph'

const pct = (v?: number) => (v == null ? '—' : v.toFixed(2))

export default function Parts() {
  const { id } = useParams(); const nav = useNavigate(); const { can } = useAuth()
  const { data: parts } = useGet<{ items: Part[] }>('/parts')
  const { data: lines } = useGet<{ items: Line[] }>('/lines')
  const { data: lots } = useGet<{ items: Lot[] }>('/lots')
  const { data: profs } = useGet<{ items: InspectionProfile[] }>('/inspection-profiles')
  const [newPart, setNewPart] = useState(false)
  const [newLot, setNewLot] = useState(false)
  const part = parts?.items.find(p => p.id === (id ?? parts.items[0]?.id))
  const partLots = lots?.items.filter(l => l.part_id === part?.id) ?? []
  const stations = (lines?.items ?? []).map(ln => ({ line: ln, prof: profs?.items.find(p => p.part_id === part?.id && p.station_id === ln.station_id) }))
  const ready = (p: Part) => (lines?.items ?? []).filter(ln => profs?.items.some(x => x.part_id === p.id && x.station_id === ln.station_id && x.calibrated)).length

  return (
    <div>
      <PageHeader eyebrow="Catalog → profile → lot" title="Parts & profiles"
        description="What each line inspects. Operators pick a lot; the lot's part decides which golden reference and thresholds judge every capture."
        actions={<Button variant="primary" disabled={!can('admin')} title={can('admin') ? undefined : 'Only an admin can add parts'} onClick={() => setNewPart(true)}><Plus size={15} /> New part</Button>} />

      <div className="grid gap-6 xl:grid-cols-[340px_1fr]">
        <Card>
          <CardHeader eyebrow="Catalog" title={`Parts (${parts?.items.length ?? 0})`} />
          {!parts ? <Spinner /> : <ul className="space-y-2 px-3 pb-3">
            {parts.items.map(p => {
              const n = ready(p), total = lines?.items.length ?? 0
              return (
                <li key={p.id}>
                  <button onClick={() => nav(`/parts/${p.id}`)} aria-current={p.id === part?.id}
                    className={cx('flex w-full items-center gap-3 rounded-2xl px-3 py-2.5 text-left transition-colors hover:bg-surface/80', p.id === part?.id && 'bg-surface shadow-[var(--glass-shadow)] ring-1 ring-accent/30')}>
                    <span className="grid size-14 shrink-0 place-items-center rounded-xl bg-surface-2/80"><PartGlyph name={p.name} size={48} /></span>
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center gap-2"><Mono className="font-semibold">{p.part_number}</Mono><span className="text-[11px] text-muted">rev {p.drawing_rev}</span></span>
                      <span className="block truncate text-[13px]">{p.name}</span>
                      <span className={cx('mt-0.5 block text-[11.5px]', n === total && total > 0 ? 'text-pass' : 'text-hold')}>{n === total && total > 0 ? 'Ready on every line' : `Ready on ${n} of ${total} lines`}</span>
                    </span>
                  </button>
                </li>
              )
            })}
          </ul>}
        </Card>

        {!part ? <Card><Empty icon={<Layers size={20} />} title="No parts yet">An admin adds the first part with “New part”.</Empty></Card> : (
          <div className="space-y-6">
            <Card>
              <div className="grid gap-5 p-5 sm:grid-cols-[180px_1fr] sm:items-center">
                <div className="studio-glow mx-auto grid aspect-square w-full max-w-[200px] place-items-center rounded-3xl bg-surface/70 sm:max-w-none"><PartGlyph name={part.name} size={160} /></div>
                <div>
                  <div className="eyebrow">{FAMILY_LABEL[partFamily(part.name)]} · illustration</div>
                  <h2 className="display mt-1 text-[30px] leading-tight">{part.name}</h2>
                  <div className="mt-1 flex flex-wrap items-center gap-2"><Mono className="text-[14px] font-semibold">{part.part_number}</Mono><span className="text-[12.5px] text-muted">drawing rev {part.drawing_rev}</span>{part.is_a_part && <Pill tone="hold" title="Safety-critical part: tighter sampling and review">A-PART</Pill>}</div>
                  <div className="mt-4 grid gap-2 sm:grid-cols-3">
                    {[['Lots', partLots.length], ['Units made', partLots.reduce((s, l) => s + Object.values(l.counts).reduce((a, b) => a + b, 0), 0)], ['Sample size', part.default_sample_size ?? '—']].map(([k, v]) => (
                      <div key={String(k)} className="rounded-2xl bg-surface/70 px-4 py-3"><div className="eyebrow">{k}</div><div className="num mt-1 text-[18px]">{v}</div></div>
                    ))}
                  </div>
                </div>
              </div>
            </Card>

            <Card>
              <CardHeader eyebrow="How this part is judged" title="Inspection profiles by station"
                right={<span className="hidden text-[11.5px] text-muted sm:inline">Each change makes a new revision; past inspections keep theirs.</span>} />
              <ul className="space-y-3 px-5 pb-5">
                {stations.map(({ line, prof }) => <StationRow key={line.id} part={part} line={line} prof={prof} />)}
              </ul>
            </Card>

            <Card>
              <CardHeader eyebrow="Production" title={`Lots of ${part.part_number}`}
                right={<Button size="sm" disabled={!can('admin', 'operator', 'quality_engineer', 'quality_manager')} onClick={() => setNewLot(true)}><Plus size={14} /> Start a lot</Button>} />
              {partLots.length === 0 ? <div className="px-5 pb-5 text-[13px] text-muted">No lots yet. Start one to put this part on a line.</div> :
                <ul className="divide-y divide-line/60">{partLots.map(l => (
                  <li key={l.id}><Link to={`/lots/${l.id}`} className="flex items-center gap-4 px-5 py-3 hover:bg-surface/60">
                    <Mono className="w-28 font-semibold">{l.lot_code}</Mono>
                    <span className="w-16 text-[12px] text-muted">{lines?.items.find(x => x.id === l.line_id)?.name}</span>
                    <span className="flex-1"><StackBar parts={[{ value: l.counts.PASS, color: 'var(--pass)', label: 'PASS' }, { value: l.counts.HOLD, color: 'var(--hold)', label: 'HOLD' }, { value: l.counts.REJECT, color: 'var(--reject)', label: 'REJECT' }, { value: l.counts.UNINSPECTED, color: 'var(--line-strong)', label: 'UNINSPECTED' }]} height={6} /></span>
                    <span className="hidden w-32 text-right text-[11.5px] text-muted sm:block">{fmtDateTime(l.created_at)}</span>
                  </Link></li>
                ))}</ul>}
            </Card>
          </div>
        )}
      </div>

      <NewPartModal open={newPart} onClose={() => setNewPart(false)} onCreated={p => { setNewPart(false); nav(`/parts/${p.id}`) }} />
      {part && <NewLotModal open={newLot} part={part} onClose={() => setNewLot(false)} />}
    </div>
  )
}

/* One camera station for this part: profile → golden → calibration, as a three-step checklist. */
function StationRow({ part, line, prof }: { part: Part; line: Line; prof?: InspectionProfile }) {
  const { can } = useAuth()
  const { data: full } = useGet<InspectionProfile>(prof ? `/inspection-profiles/${prof.id}` : null)
  const p = full ?? prof
  const [cal, setCal] = useState(false)
  const create = useAct(() => api.post<InspectionProfile>('/inspection-profiles', { part_id: part.id, station_id: line.station_id }))
  const golden = useAct((file: File) => { const f = new FormData(); f.set('image', file, file.name); return api.post<InspectionProfile>(`/inspection-profiles/${prof!.id}/golden`, f) })
  const qe = can('quality_engineer', 'quality_manager')
  const src = evidenceSrc(p?.reference_url ?? null)
  const steps: [string, boolean][] = [['Profile', !!p], ['Golden', !!p?.reference_sha256], ['Calibrated', !!p?.calibrated]]
  const c = p?.thresholds?.calibration

  return (
    <li className={cx('rounded-2xl bg-surface/70 p-4', p?.calibrated ? 'ring-1 ring-pass/25' : 'ring-1 ring-hold/25')}>
      <div className="flex flex-wrap items-start gap-4">
        <div className="grid size-20 shrink-0 place-items-center overflow-hidden rounded-xl bg-surface-2">
          {src ? <img src={src} alt={`Golden reference for ${part.part_number} at ${line.name}`} className="size-full object-cover" /> : <Camera size={20} className="text-muted" aria-hidden />}
        </div>
        <div className="min-w-[240px] flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[15px] font-medium">{line.name}</span><Mono className="text-[11.5px] text-muted">{line.station_id}</Mono>
            {p && <Mono className="text-[11.5px] text-muted">rev {p.calibration_version} · {p.method_version}</Mono>}
            {p && !p.calibrated && <Honesty kind="uncalibrated" />}
          </div>
          <ol className="mt-2 flex flex-wrap gap-1.5" aria-label="Setup steps">
            {steps.map(([label, done]) => (
              <li key={label} className={cx('inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11.5px]', done ? 'bg-pass/10 text-pass' : 'bg-surface-2 text-muted')}>
                {done ? <Check size={12} /> : <Circle size={10} />}{label}
              </li>
            ))}
          </ol>
          <p className="mt-2 text-[12px] text-muted">
            {!p ? 'Not set up: lots of this part on this line cannot be inspected to PASS.'
              : !p.reference_sha256 ? 'Upload a photo of a known-good part to compare against.'
              : !p.calibrated ? 'Every inspection here fails safe to HOLD until a quality manager calibrates the thresholds.'
              : <>HOLD at score ≥ <span className="num text-ink">{pct(p.thresholds?.hold)}</span> · REJECT at ≥ <span className="num text-ink">{pct(p.thresholds?.reject)}</span>{c && <> · measured on {c.samples} samples ({c.false_accepts} false accepts) by {c.by}</>}</>}
          </p>
        </div>
        <div className="ml-auto flex flex-wrap items-center gap-2">
          {!p ? <Button size="sm" variant="primary" disabled={!qe} title={qe ? undefined : 'Quality engineer or manager'} loading={create.isPending} onClick={() => create.mutate(undefined)}><Plus size={14} /> Create profile</Button> : <>
            <label className={cx('inline-flex h-8 cursor-pointer items-center gap-2 whitespace-nowrap rounded-full border border-[var(--glass-edge)] bg-[var(--glass-strong)] px-3 text-xs font-medium shadow-[var(--glass-shadow)] hover:bg-surface', (!qe || golden.isPending) && 'pointer-events-none opacity-40')}
              title={qe ? 'Upload a new golden reference (makes an uncalibrated revision)' : 'Quality engineer or manager'}>
              <Upload size={14} /> {p.reference_sha256 ? 'Replace golden' : 'Upload golden'}
              <input type="file" accept="image/jpeg,image/png" className="sr-only" disabled={!qe} onChange={e => { const file = e.target.files?.[0]; e.target.value = ''; if (file) golden.mutate(file) }} />
            </label>
            <Button size="sm" variant={p.reference_sha256 && !p.calibrated ? 'primary' : 'secondary'} disabled={!can('quality_manager') || !p.reference_sha256}
              title={!can('quality_manager') ? 'Quality manager only' : !p.reference_sha256 ? 'Upload a golden first' : undefined} onClick={() => setCal(true)}><SlidersHorizontal size={14} /> Calibrate</Button>
          </>}
        </div>
      </div>
      {(create.error || golden.error) && <div className="mt-3"><ErrorBox error={create.error ?? golden.error} /></div>}
      {p && <CalibrateModal open={cal} prof={p} where={`${part.part_number} · ${line.name}`} onClose={() => setCal(false)} />}
    </li>
  )
}

function CalibrateModal({ open, prof, where, onClose }: { open: boolean; prof: InspectionProfile; where: string; onClose: () => void }) {
  const [hold, setHold] = useState(String(prof.thresholds?.hold ?? 0.45))
  const [reject, setReject] = useState(String(prof.thresholds?.reject ?? 0.7))
  const [reason, setReason] = useState('')
  const [file, setFile] = useState<File | null>(null)
  const [counts, setCounts] = useState<Record<string, number> | null | 'bad'>(null)
  useEffect(() => { if (!file) return setCounts(null); file.text().then(t => { try { const j = JSON.parse(t); setCounts({ samples: j.samples, false_accepts: j.false_accepts, false_rejects: j.false_rejects, unverifiable: j.unverifiable }) } catch { setCounts('bad') } }) }, [file])
  const h = Number(hold), r = Number(reject), valid = 0 < h && h < r && r <= 1
  const act = useAct(() => { const f = new FormData(); f.set('hold', hold); f.set('reject', reject); f.set('reason', reason); f.set('evaluation', file!, file!.name); return api.post<InspectionProfile>(`/inspection-profiles/${prof.id}/calibrate`, f) })
  return (
    <Modal open={open} onClose={onClose} title={<span className="flex items-center gap-2"><SlidersHorizontal size={16} className="text-accent" /> Calibrate {where}</span>} width={560}>
      <div className="space-y-4">
        <p className="text-[13px] text-ink-2">Thresholds apply to the anomaly score (not a probability). They must be backed by a held-out evaluation report, which is stored as evidence with this revision.</p>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="HOLD at score ≥"><Input type="number" step="0.01" min="0.01" max="0.99" value={hold} onChange={e => setHold(e.target.value)} /></Field>
          <Field label="REJECT at score ≥"><Input type="number" step="0.01" min="0.02" max="1" value={reject} onChange={e => setReject(e.target.value)} /></Field>
        </div>
        <div aria-hidden className="relative h-3 overflow-hidden rounded-full bg-pass/25">
          {valid && <><span className="absolute inset-y-0 bg-hold/50" style={{ left: `${h * 100}%`, right: `${100 - r * 100}%` }} /><span className="absolute inset-y-0 right-0 bg-reject/55" style={{ left: `${r * 100}%` }} /></>}
        </div>
        {!valid && <p className="text-[12px] text-reject">Need 0 &lt; HOLD &lt; REJECT ≤ 1.</p>}
        <Field label="Evaluation report (JSON)" hint="samples, false_accepts, false_rejects, unverifiable — from the held-out evaluation run">
          <Input type="file" accept="application/json,.json" onChange={e => setFile(e.target.files?.[0] ?? null)} />
        </Field>
        {counts === 'bad' ? <p className="text-[12px] text-reject">That file is not valid JSON.</p> : counts && (
          <div className="grid grid-cols-4 gap-2">{Object.entries(counts).map(([k, v]) => <div key={k} className="rounded-xl bg-surface-2/80 px-3 py-2"><div className="text-[10.5px] text-muted">{k.replace('_', ' ')}</div><div className="num text-[15px]">{v ?? '—'}</div></div>)}</div>
        )}
        <Field label="Reason"><Textarea value={reason} onChange={e => setReason(e.target.value)} placeholder="e.g. Recalibrated after new fixture lighting; 120 held-out captures." /></Field>
        {act.error && <ErrorBox error={act.error} />}
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={onClose}>Cancel</Button>
          <Button variant="primary" disabled={!valid || !file || counts === 'bad' || !reason.trim()} loading={act.isPending} onClick={() => act.mutate(undefined, { onSuccess: onClose })}>Publish revision {prof.calibration_version + 1}</Button>
        </div>
      </div>
    </Modal>
  )
}

const EXAMPLES: [PartFamily, string][] = [['bracket', 'Suspension bracket'], ['gear', 'Spur gear 32T'], ['shaft', 'Drive shaft'], ['flange', 'Wheel hub flange'], ['bearing', 'Bearing outer ring'], ['fastener', 'Hex flange bolt M10'], ['housing', 'Water pump housing'], ['spring', 'Valve spring']]

function NewPartModal({ open, onClose, onCreated }: { open: boolean; onClose: () => void; onCreated: (p: Part) => void }) {
  const [f, setF] = useState({ part_number: '', name: '', drawing_rev: 'A', default_sample_size: '5', is_a_part: false })
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) => setF({ ...f, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value })
  const act = useAct(() => api.post<Part>('/parts', { ...f, default_sample_size: Number(f.default_sample_size) }))
  const fam = partFamily(f.name)
  return (
    <Modal open={open} onClose={onClose} title="New part" width={620}>
      <div className="grid gap-5 sm:grid-cols-[1fr_150px]">
        <div className="space-y-3">
          <Field label="Part number" hint="Letters, digits, . _ -"><Input autoFocus value={f.part_number} onChange={set('part_number')} placeholder="PN-52300" className="font-mono" /></Field>
          <Field label="Name"><Input value={f.name} onChange={set('name')} placeholder="Spur gear 32T" /></Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Drawing rev"><Input value={f.drawing_rev} onChange={set('drawing_rev')} /></Field>
            <Field label="Sample size"><Input type="number" min={1} max={500} value={f.default_sample_size} onChange={set('default_sample_size')} /></Field>
          </div>
          <label className="flex items-center gap-2 text-[13px]"><input type="checkbox" checked={f.is_a_part} onChange={set('is_a_part')} className="size-4 accent-[var(--accent)]" /> Safety-critical (A-part)</label>
        </div>
        <div className="mx-auto w-[150px] text-center">
          <div className="grid aspect-square place-items-center rounded-2xl bg-surface-2/70"><PartGlyph family={fam} size={130} /></div>
          <div className="mt-1.5 text-[11.5px] text-muted">{FAMILY_LABEL[fam]}</div>
        </div>
      </div>
      <div className="mt-4 border-t border-line/60 pt-3">
        <div className="mb-2 flex items-center gap-1.5 text-[11.5px] text-muted"><Ruler size={12} /> The illustration is picked from the name. Try one:</div>
        <div className="flex flex-wrap gap-1.5">{EXAMPLES.map(([k, n]) => (
          <button key={k} type="button" onClick={() => setF({ ...f, name: n })} className={cx('inline-flex items-center gap-1.5 rounded-full bg-surface-2/80 py-0.5 pl-0.5 pr-2.5 text-[11.5px] hover:bg-surface', fam === k && 'ring-1 ring-accent/40')}>
            <PartGlyph family={k} size={24} />{FAMILY_LABEL[k]}
          </button>
        ))}</div>
      </div>
      <p className="mt-4 flex items-center gap-1.5 text-[12px] text-muted"><FlaskConical size={12} /> A new part can't PASS anywhere until a profile is created, given a golden and calibrated.</p>
      {act.error && <div className="mt-3"><ErrorBox error={act.error} /></div>}
      <div className="mt-4 flex justify-end gap-2">
        <Button variant="ghost" onClick={onClose}>Cancel</Button>
        <Button variant="primary" disabled={!f.part_number || !f.name || !f.drawing_rev} loading={act.isPending} onClick={() => act.mutate(undefined, { onSuccess: p => { setF({ part_number: '', name: '', drawing_rev: 'A', default_sample_size: '5', is_a_part: false }); onCreated(p) } })}>Create part</Button>
      </div>
    </Modal>
  )
}

function NewLotModal({ open, part, onClose }: { open: boolean; part: Part; onClose: () => void }) {
  const { can } = useAuth(); const nav = useNavigate()
  const { data: lines } = useGet<{ items: Line[] }>('/lines')
  const { data: heats } = useGet<{ items: Heat[] }>('/heats')
  const usable = heats?.items.filter(h => !h.held) ?? []
  const [f, setF] = useState({ lot_code: '', line_id: '', heat_id: '', planned_qty: '20', units: '10' })
  useEffect(() => { if (open) setF(x => ({ ...x, line_id: x.line_id || lines?.items[0]?.id || '', heat_id: x.heat_id || usable[0]?.id || '' })) }, [open, lines, heats])
  const serialize = can('operator', 'admin')
  const act = useAct(async () => {
    const lot = await api.post<Lot>('/lots', { lot_code: f.lot_code, part_id: part.id, line_id: f.line_id, heat_ids: [f.heat_id], planned_qty: Number(f.planned_qty) })
    if (serialize && Number(f.units) > 0) await api.post(`/lots/${lot.id}/units`, { count: Number(f.units) })
    return lot
  })
  return (
    <Modal open={open} onClose={onClose} title={<span className="flex items-center gap-2"><PartGlyph name={part.name} size={28} /> Start a lot of {part.part_number}</span>}>
      <div className="space-y-3">
        <Field label="Lot code"><Input autoFocus className="font-mono" value={f.lot_code} onChange={e => setF({ ...f, lot_code: e.target.value })} placeholder="L-2612-A" /></Field>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Line"><Select value={f.line_id} onChange={e => setF({ ...f, line_id: e.target.value })}>{lines?.items.map(l => <option key={l.id} value={l.id}>{l.name} · {l.station_id}</option>)}</Select></Field>
          <Field label="Material heat" hint={heats && usable.length < heats.items.length ? 'Quarantined heats are hidden' : undefined}>
            <Select value={f.heat_id} onChange={e => setF({ ...f, heat_id: e.target.value })}>{usable.map(h => <option key={h.id} value={h.id}>{h.heat_code} · {h.material_grade}</option>)}</Select>
          </Field>
          <Field label="Planned quantity"><Input type="number" min={1} value={f.planned_qty} onChange={e => setF({ ...f, planned_qty: e.target.value })} /></Field>
          <Field label="Serialize now" hint={serialize ? 'Units get serials L-code-0001…' : 'Operators serialize units'}><Input type="number" min={0} max={500} disabled={!serialize} value={serialize ? f.units : '0'} onChange={e => setF({ ...f, units: e.target.value })} /></Field>
        </div>
        {act.error && <ErrorBox error={act.error} />}
        <div className="flex justify-end gap-2 pt-1">
          <Button variant="ghost" onClick={onClose}>Cancel</Button>
          <Button variant="primary" disabled={!f.lot_code || !f.line_id || !f.heat_id} loading={act.isPending} onClick={() => act.mutate(undefined, { onSuccess: lot => { onClose(); setF({ ...f, lot_code: '' }); nav(`/lots/${lot.id}`) } })}>Start lot</Button>
        </div>
      </div>
    </Modal>
  )
}
