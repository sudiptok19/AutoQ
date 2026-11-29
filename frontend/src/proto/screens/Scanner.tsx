import { useState } from 'react'
import { CameraOff, Check, CloudOff, RefreshCw, Wifi } from 'lucide-react'
import type { Ctx } from '../main'
import { PACKAGES } from '../data'
import { Band, Button, Id, Page, Restricted, cx } from '../ui'

type Entry = { pkg: string; units: number; status: 'confirmed' | 'waiting' | 'conflict' | 'refused'; note?: string }
const EXPECTED = 24, BASE = 16

export default function Scanner({ role, state, online }: Ctx) {
  const [tab, setTab] = useState<'scan' | 'queue'>('scan')
  const [last, setLast] = useState<{ tone: 'pass' | 'block' | 'prov'; word: string; instruction: string; why: string } | null>(null)
  const [queue, setQueue] = useState<Entry[]>([])
  const [manual, setManual] = useState('')
  const confirmed = BASE + queue.filter(e => e.status === 'confirmed').reduce((a, e) => a + e.units, 0)
  const waiting = queue.filter(e => e.status === 'waiting')
  const conflicts = queue.filter(e => e.status === 'conflict')

  const scan = (label: string) => {
    const p = PACKAGES.find(x => x.label === label.trim().toUpperCase())
    if (!p || label === 'FORGED') {
      // A label that fails its signature is refused on the phone too, online or offline: blocking never waits for the server.
      setLast({ tone: 'block', word: 'Keep off the truck', instruction: 'Move it to the quarantine cage and call Quality.', why: 'The label failed its signature check on this phone.' })
      setQueue(q => [{ pkg: label.toUpperCase(), units: 0, status: 'refused', note: 'Label failed its signature check' }, ...q]); return
    }
    if (online) {
      if (p.seal === 'SUSPICIOUS') { setLast({ tone: 'block', word: 'Keep off the truck', instruction: 'Leave it in the quarantine cage. Quality is reviewing the seal.', why: 'The seal looked tampered at the last check.' }); return }
      setLast({ tone: 'pass', word: 'Load', instruction: `Load ${p.label} onto the truck.`, why: 'The server checked it and added it to the manifest.' })
      setQueue(q => [{ pkg: p.label, units: p.units.length, status: 'confirmed' }, ...q])
    } else {
      setLast({ tone: 'prov', word: 'Provisional load', instruction: 'You can load it, but the truck must not leave until this phone syncs and the server confirms every crate.', why: 'The phone is offline. It checked the label against its saved copy of the order, not the live server.' })
      setQueue(q => [{ pkg: p.label, units: p.units.length, status: 'waiting' }, ...q])
    }
  }
  const sync = () => {
    setQueue(q => q.map(e => e.status !== 'waiting' ? e : PACKAGES.find(p => p.label === e.pkg)?.seal === 'SUSPICIOUS'
      ? { ...e, status: 'conflict', note: 'Seal flagged while the phone was offline' } : { ...e, status: 'confirmed' }))
    setLast(null); setTab('queue')
  }

  if (role !== 'dispatcher') return <Page title="Phone scanner"><Restricted>The dock scanner is used by dispatchers on their phones.</Restricted></Page>

  return (
    <div className="flex justify-center px-4 py-6">
      <div className="w-full max-w-[390px] overflow-hidden rounded-[28px] border border-line-strong bg-ground shadow-[0_10px_40px_-16px_rgba(20,24,30,0.35)]">
        <header className="flex items-center justify-between border-b border-line bg-panel px-4 py-3">
          <div><p className="text-[16px] font-bold">Dock 3 · <Id>WB-04-BC-1186</Id></p><p className="text-[13px] text-ink-2">Order SO-1004 · Manesar</p></div>
          <span className={cx('inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[13px] font-semibold', online ? 'bg-sunk text-ink-2' : 'bg-prov-soft text-prov')}>{online ? <Wifi size={14} /> : <CloudOff size={14} />}{online ? 'Online' : 'Offline'}</span>
        </header>

        <div className="space-y-4 p-4">
          <div className="rounded-xl border border-line bg-panel px-4 py-3">
            <p className="tnum text-[15px]"><b>{confirmed}</b> of {EXPECTED} units confirmed on the truck</p>
            {waiting.length > 0 && <p className="mt-1 text-[14px] font-semibold text-prov">{waiting.length} {waiting.length === 1 ? 'scan' : 'scans'} waiting to sync · don't let the truck leave</p>}
            {conflicts.length > 0 && <p className="mt-1 text-[14px] font-semibold text-block">{conflicts.length} crate to take off the truck</p>}
          </div>

          {tab === 'scan' ? (
            <>
              {state === 'error' ? (
                <div className="rounded-xl border border-line bg-panel p-4">
                  <p className="flex items-center gap-2 font-semibold"><CameraOff size={18} />Camera is blocked</p>
                  <p className="mt-1 text-[14px] text-ink-2">Allow the camera for this site in the browser settings, then reload. Or type the code printed under the QR.</p>
                  <form className="mt-3 flex gap-2" onSubmit={e => { e.preventDefault(); if (manual) { scan(manual); setManual('') } }}>
                    <input value={manual} onChange={e => setManual(e.target.value)} placeholder="PKG-0003" className="h-12 flex-1 rounded-lg border border-line-strong px-3 font-mono text-[16px]" />
                    <Button variant="primary" size="lg" type="submit">Check</Button>
                  </form>
                </div>
              ) : (
                <div className="relative flex aspect-square items-center justify-center rounded-xl bg-[#1d2227]">
                  <div className="absolute inset-[18%] rounded-2xl border-2 border-white/70" aria-hidden />
                  <p className="relative px-10 text-center text-[15px] text-white/85">Point at the QR on the crate label</p>
                </div>
              )}
              <div className="flex flex-wrap gap-2 text-[13px]"><span className="w-full text-ink-2">Prototype scans:</span>
                {[['PKG-0003', 'Ready crate'], ['PKG-0005', 'Seal flagged'], ['FORGED', 'Altered label']].map(([c, l]) =>
                  <button key={c} onClick={() => scan(c)} className="press h-11 flex-1 rounded-lg border border-line-strong bg-panel px-3 font-semibold">{l}</button>)}
              </div>
              {last && <Band compact tone={last.tone} word={last.word} instruction={last.instruction} why={last.why} />}
            </>
          ) : (
            <ul className="divide-y divide-line overflow-hidden rounded-xl border border-line bg-panel">
              {queue.length === 0 ? <li className="px-4 py-6 text-[14px] text-ink-2">Scans from this phone appear here.</li> : queue.map((e, i) => (
                <li key={i} className="px-4 py-3">
                  <div className="flex items-center justify-between"><Id className="font-semibold">{e.pkg}</Id>
                    <span className={cx('inline-flex items-center gap-1 text-[13.5px] font-semibold', e.status === 'confirmed' ? 'text-pass' : e.status === 'waiting' ? 'text-prov' : 'text-block')}>
                      {e.status === 'confirmed' ? <><Check size={14} strokeWidth={3} />Confirmed</> : e.status === 'waiting' ? 'Waiting to sync' : e.status === 'conflict' ? 'Take off the truck' : 'Refused'}</span></div>
                  {e.status === 'conflict' && <p className="mt-1 text-[14px] text-block"><b>Unload {e.pkg} now</b> and move it to the quarantine cage. {e.note}.</p>}
                  {e.status === 'refused' && <p className="mt-1 text-[13.5px] text-ink-2">{e.note}. It was never loaded.</p>}
                </li>
              ))}
            </ul>
          )}

          {online && waiting.length > 0 && <Button variant="primary" size="lg" className="w-full" onClick={sync}><RefreshCw size={18} />Sync {waiting.length} {waiting.length === 1 ? 'scan' : 'scans'} now</Button>}
          {!online && waiting.length > 0 && <p className="text-[13.5px] text-prov">The phone syncs as soon as it's back online. Switch "Scanner offline" off in the prototype bar to reconnect.</p>}
        </div>

        <nav className="grid grid-cols-2 border-t border-line bg-panel">
          {(['scan', 'queue'] as const).map(t => <button key={t} onClick={() => setTab(t)} className={cx('press h-14 text-[15px] font-semibold', tab === t ? 'text-ink' : 'text-muted')}>
            {t === 'scan' ? 'Scan' : `Scans${waiting.length ? ` · ${waiting.length} to sync` : ''}`}</button>)}
        </nav>
      </div>
    </div>
  )
}
