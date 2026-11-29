/* Development-only gallery of the v2 design system (registered only when import.meta.env.DEV). It shows every
   component in each tone and state, so a batch can be reviewed visually before pages adopt it. */
import { useState } from 'react'
import { Band, Button, Drawer, EmptyState, ErrorState, HoldButton, Id, Page, Panel, QualityWord, Restricted, ScanField, SkeletonRows, Tag, Term } from '../components/v2'
import { describeReason, REASONS } from '../lib/reasons'

const SWATCHES: [string, string, string][] = [
  ['ground', 'bg-ground', 'Page ground'], ['panel', 'bg-panel', 'Panels'], ['sunk', 'bg-sunk', 'Recessed areas'], ['rail', 'bg-rail', 'Navigation rail'],
  ['block-strong', 'bg-block-strong', 'Stop: must not move'], ['hold-strong', 'bg-hold-strong', 'Waiting on a person'],
  ['pass-strong', 'bg-pass-strong', 'Authorised, at the decision only'], ['prov-strong', 'bg-prov-strong', 'Provisional, not confirmed'], ['accent', 'bg-accent', 'Links, focus, selection'],
]
const SAMPLE = ['SIG_INVALID', 'SEAL_SUSPICIOUS', 'SCORE_ABOVE_HOLD', 'CONTAINMENT_ACTIVE', 'PROVISIONAL_PENDING', 'WRONG_ORDER']

export default function DesignSystem() {
  const [dark, setDark] = useState(false)
  const [drawer, setDrawer] = useState(false)
  const [confirmed, setConfirmed] = useState(0)
  const [scanned, setScanned] = useState<string | null>(null)
  return (
    <div data-ui="v2" data-theme={dark ? 'dark' : undefined} className="min-h-screen">
      <Page title="Design system v2" sub="Development only. Every component in each tone and state."
        actions={<Button onClick={() => setDark(d => !d)}>{dark ? 'Light' : 'Dark'} (control room)</Button>}>
        <div className="space-y-8">
          <Panel title="Colour by meaning">
            <ul className="grid gap-3 p-4 sm:grid-cols-3">{SWATCHES.map(([n, cls, use]) => (
              <li key={n} className="flex items-center gap-3"><span className={`size-10 shrink-0 rounded-lg border border-line ${cls}`} aria-hidden /><span><Id className="font-semibold">{n}</Id><span className="block text-[13.5px] text-ink-2">{use}</span></span></li>
            ))}</ul>
          </Panel>

          <Panel title="Type">
            <div className="space-y-2 p-4">
              <p className="text-[28px] font-bold tracking-tight">Page title 28 · Atkinson Hyperlegible Next</p>
              <p className="text-[20px] font-semibold">Section 20</p><p className="text-[16px]">Body 16: what to do next, in plain words.</p>
              <p className="text-[14px] text-ink-2">Supporting 14</p>
              <p className="text-[18px]"><Id>BRK-2611A-0041 · PKG-0080 · H-7781 · 0O 1lI 5S 8B</Id> <span className="text-[14px] text-ink-2">identifiers in Mono: confusable characters stay distinct</span></p>
            </div>
          </Panel>

          <Panel title="Buttons and hold-to-confirm">
            <div className="grid gap-6 p-4 lg:grid-cols-2">
              <div className="flex flex-wrap items-center gap-2">
                <Button variant="primary" size="lg">Inspect next unit</Button><Button variant="primary">Primary</Button><Button>Secondary</Button>
                <Button variant="ghost">Ghost</Button><Button variant="danger">Danger</Button><Button loading>Saving</Button><Button disabled>Disabled</Button>
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <HoldButton label="Record departure" onConfirm={() => setConfirmed(c => c + 1)} />
                <HoldButton tone="block" label="Execute recall of H-7781" onConfirm={() => setConfirmed(c => c + 1)} />
                <HoldButton label="Record departure" disabled reason="Close the manifest first." onConfirm={() => {}} />
                <p className="self-center text-[14px] text-ink-2" aria-live="polite">Confirmed {confirmed} time{confirmed === 1 ? '' : 's'}</p>
              </div>
            </div>
          </Panel>

          <section className="space-y-4">
            <h2 className="text-[20px] font-semibold">Instruction band</h2>
            <Band tone="pass" word="Load" instruction="Load PKG-0003 onto truck WB-04-BC-1186." why="All 11 checks passed. 8 units added to the manifest." evidence={<p>Gate checks would list here.</p>} actions={<Button variant="primary" size="sm">Next crate</Button>} />
            <Band tone="block" word="Keep off the truck" instruction="Move this crate to the quarantine cage and call Quality." why="The label was changed after it was printed." evidence={<p>Label signature · SIG_INVALID</p>} />
            <Band tone="hold" word="HOLD" instruction="Put it in the amber HOLD tray. Don't pack it." why="The check wasn't confident. A quality engineer will look at the photo." />
            <Band tone="prov" word="Provisional load" instruction="You can load it, but the truck must not leave until this phone syncs." why="The phone is offline; the server hasn't checked this crate." />
            <Band tone="retake" compact word="Retake the photo" instruction="Hold the part still and take the photo again." why="The on-device check found the photo blurry. Nothing was recorded." />
          </section>

          <Panel title="Reason codes, as workers read them" aside={<span className="text-[13.5px] text-ink-2">{Object.keys(REASONS).length} codes covered</span>}>
            <ul className="grid gap-3 p-4 lg:grid-cols-2">{SAMPLE.map(c => { const r = describeReason(c); return (
              <li key={c}><Band compact tone={r.tone} word={r.title} instruction={r.instruction} why={r.why} evidence={<Id>{c}</Id>} /></li>
            ) })}</ul>
          </Panel>

          <Panel title="Status words and tags">
            <div className="flex flex-wrap items-center gap-4 p-4">
              <QualityWord q="PASS" /><QualityWord q="HOLD" /><QualityWord q="REJECT" /><QualityWord q="UNINSPECTED" />
              <Tag>Ready</Tag><Tag tone="hold">Held</Tag><Tag tone="block">Keep off · seal</Tag><Tag tone="pass">On truck</Tag><Tag tone="prov">Waiting to sync</Tag><Tag tone="accent">Selected</Tag>
              <span>Detected by a <Term explain="A cumulative-sum chart: it adds up small upward shifts until they cross a limit.">CUSUM</Term> check</span>
            </div>
          </Panel>

          <Panel title="Scan field">
            <div className="max-w-xl p-4"><ScanField big label="Scan the crate label" placeholder="PKG-0003" onSubmit={setScanned} />
              {scanned && <p className="mt-2 text-[14px]" aria-live="polite">Submitted <Id>{scanned}</Id></p>}</div>
          </Panel>

          <div className="grid gap-6 lg:grid-cols-2">
            <Panel title="Loading"><SkeletonRows rows={4} cols={4} /></Panel>
            <Panel title="Empty"><EmptyState title="Nothing is waiting on you" action={<Button>Open the station</Button>}>New work appears here as the line produces it.</EmptyState></Panel>
            <div className="space-y-3"><ErrorState what="this truck's manifest" onRetry={() => {}} /><Restricted>Only a Quality Manager can execute a recall.</Restricted></div>
            <Panel title="Drawer"><div className="p-4"><Button onClick={() => setDrawer(true)}>Open unit details</Button></div></Panel>
          </div>
        </div>
      </Page>
      <Drawer open={drawer} onClose={() => setDrawer(false)} title={<Id>BRK-2611A-0041</Id>}><p>Unit story, timeline and evidence render here.</p></Drawer>
    </div>
  )
}
