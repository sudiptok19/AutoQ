/* Generated prototype data. Deterministic, labelled "Prototype data" on every screen, and shaped like the real
   API (QualityStatus, PackageState, ShipmentStatus, gate names). It exists to show the interface at realistic
   volume; no number here is a real measurement. */

export type Role = 'operator' | 'dispatcher' | 'quality_engineer' | 'quality_manager'
export type Quality = 'UNINSPECTED' | 'PASS' | 'HOLD' | 'REJECT'
export type Where = 'Not packed' | 'In package' | 'On truck' | 'In transit' | 'Delivered'

export interface Heat { code: string; grade: string; supplier: string; received: string }
export interface Lot { code: string; line: string; heat: string; planned: number; created: string }
export interface Unit {
  serial: string; lot: string; heat: string; line: string; quality: Quality; score: number | null
  inspectedAt: string | null; pkg: string | null; shipment: string | null; where: Where; contained: boolean
}
export interface Pkg { label: string; order: string; units: string[]; state: 'OPEN' | 'SEALED' | 'SEAL_REVIEW' | 'LOADED' | 'IN_TRANSIT' | 'DELIVERED'; seal: 'INTACT' | 'SUSPICIOUS' | null; shipment: string | null }
export interface Shipment { code: string; order: string; vehicle: string; dock: string; customer: string; status: 'OPEN' | 'CLOSED' | 'IN_TRANSIT' | 'DELIVERED'; expected: number }

let seed = 20261130
const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648)

export const PEOPLE: Record<Role, { name: string; username: string; title: string; place: string }> = {
  operator: { name: 'Ravi Kumar', username: 'op.ravi', title: 'Operator', place: 'Line 2 · inspection & packing' },
  dispatcher: { name: 'Kiran Das', username: 'disp.kiran', title: 'Dispatcher', place: 'Docks 1–3' },
  quality_engineer: { name: 'Ananya Sen', username: 'qe.ananya', title: 'Quality engineer', place: 'Lines 1–3' },
  quality_manager: { name: 'Farhan Ali', username: 'qm.farhan', title: 'Quality manager', place: 'Plant' },
}

export const HEATS: Heat[] = [
  { code: 'H-7781', grade: 'SG 500/7', supplier: 'Shree Forgings Pvt Ltd', received: '24 Nov' },
  { code: 'H-7790', grade: 'SG 500/7', supplier: 'Shree Forgings Pvt Ltd', received: '26 Nov' },
  { code: 'H-7812', grade: 'SG 450/10', supplier: 'Bharat Precision Castings & Forgings (Pune Unit II)', received: '27 Nov' },
  { code: 'H-7820', grade: 'SG 500/7', supplier: 'Shree Forgings Pvt Ltd', received: '29 Nov' },
]

const LOT_DEFS: [string, string, string, number, string][] = [
  ['L-2611-A', 'Line 2', 'H-7781', 48, '26 Nov'], ['L-2611-B', 'Line 1', 'H-7781', 48, '26 Nov'],
  ['L-2711-A', 'Line 2', 'H-7790', 160, '27 Nov'], ['L-2711-B', 'Line 3', 'H-7790', 160, '27 Nov'],
  ['L-2811-A', 'Line 1', 'H-7812', 180, '28 Nov'], ['L-2811-B', 'Line 2', 'H-7812', 180, '28 Nov'],
  ['L-2911-A', 'Line 3', 'H-7820', 200, '29 Nov'], ['L-3011-A', 'Line 2', 'H-7820', 220, '30 Nov'],
]
export const LOTS: Lot[] = LOT_DEFS.map(([code, line, heat, planned, created]) => ({ code, line, heat, planned, created }))

export const SHIPMENTS: Shipment[] = [
  { code: 'SHP-0001', order: 'SO-1001', vehicle: 'HR-55-AK-2093', dock: 'Dock 1', customer: 'Gurugram assembly plant', status: 'DELIVERED', expected: 8 },
  { code: 'SHP-0002', order: 'SO-1001', vehicle: 'WB-02-AK-4471', dock: 'Dock 2', customer: 'Gurugram assembly plant', status: 'IN_TRANSIT', expected: 8 },
  { code: 'SHP-0003', order: 'SO-1004', vehicle: 'WB-04-BC-1186', dock: 'Dock 3', customer: 'Manesar assembly plant', status: 'OPEN', expected: 24 },
  { code: 'SHP-0004', order: 'SO-1006', vehicle: 'MH-12-QT-2210', dock: 'Dock 1', customer: 'Kolkata service parts', status: 'OPEN', expected: 16 },
]

export const UNITS: Unit[] = []
export const PACKAGES: Pkg[] = []

// Units. Older lots are fully inspected; the newest lot is mid-inspection on Line 2.
for (const lot of LOTS) {
  const tag = lot.code.replace('L-', '').replace('-', '')
  const inspectedUpTo = lot.code === 'L-3011-A' ? 113 : lot.code === 'L-2911-A' ? 200 : lot.planned
  for (let i = 1; i <= lot.planned; i++) {
    const inspected = i <= inspectedUpTo
    const r = rnd()
    const quality: Quality = !inspected ? 'UNINSPECTED' : r < 0.022 ? 'HOLD' : r < 0.032 ? 'REJECT' : 'PASS'
    const score = inspected ? +(quality === 'PASS' ? 0.04 + rnd() * 0.3 : quality === 'HOLD' ? 0.46 + rnd() * 0.2 : 0.71 + rnd() * 0.2).toFixed(2) : null
    const hour = 6 + Math.floor((i / lot.planned) * 10)
    UNITS.push({
      serial: `BRK-${tag}-${String(i).padStart(4, '0')}`, lot: lot.code, heat: lot.heat, line: lot.line, quality, score,
      inspectedAt: inspected ? `${lot.created}, ${String(hour).padStart(2, '0')}:${String(Math.floor(rnd() * 60)).padStart(2, '0')}` : null,
      pkg: null, shipment: null, where: 'Not packed',
      // A 4M change point on Line 2 (machine change at 11:40 today) holds the last 40 units made after it.
      contained: lot.code === 'L-3011-A' && i > 73 && i <= 113,
    })
  }
}

// Packages from H-7781 (8 units each): two delivered, one in transit, three at the plant (for the recall story).
function pack(label: string, order: string, units: Unit[], state: Pkg['state'], shipment: string | null, seal: Pkg['seal'] = 'INTACT') {
  const where: Where = state === 'DELIVERED' ? 'Delivered' : state === 'IN_TRANSIT' ? 'In transit' : state === 'LOADED' ? 'On truck' : 'In package'
  units.forEach(u => { u.pkg = label; u.shipment = shipment; u.where = where })
  PACKAGES.push({ label, order, units: units.map(u => u.serial), state, seal: state === 'OPEN' ? null : seal, shipment })
}
const passOf = (lot: string) => UNITS.filter(u => u.lot === lot && u.quality === 'PASS' && !u.pkg)
const a = passOf('L-2611-A'), b = passOf('L-2611-B')
pack('PKG-0001', 'SO-1001', a.slice(0, 8), 'DELIVERED', 'SHP-0001')
pack('PKG-0002', 'SO-1001', a.slice(8, 16), 'IN_TRANSIT', 'SHP-0002')
pack('PKG-0003', 'SO-1004', a.slice(16, 24), 'SEALED', null)
pack('PKG-0004', 'SO-1004', a.slice(24, 32), 'LOADED', 'SHP-0003')
pack('PKG-0005', 'SO-1004', a.slice(32, 40), 'SEALED', null, 'SUSPICIOUS')
pack('PKG-0006', 'SO-1004', b.slice(0, 8), 'LOADED', 'SHP-0003')
pack('PKG-0007', 'SO-1006', b.slice(8, 14), 'OPEN', null)
let n = 8
for (const lot of ['L-2711-A', 'L-2711-B', 'L-2811-A']) {
  const pool = passOf(lot)
  for (let i = 0; i + 8 <= pool.length && i < 96; i += 8) pack(`PKG-${String(n++).padStart(4, '0')}`, 'SO-1008', pool.slice(i, i + 8), 'SEALED', null)
}

export const unitBySerial = (s: string) => UNITS.find(u => u.serial.toLowerCase() === s.trim().toLowerCase())
export const pkgByLabel = (l: string) => PACKAGES.find(p => p.label.toLowerCase() === l.trim().toLowerCase())

export const CONTAINMENT = {
  id: 'CP-04', category: 'Machine', line: 'Line 2', what: 'Spindle replaced on VMC-2 (unplanned)', short: 'the spindle change on VMC-2', at: 'Today 11:40', by: 'qe.ananya',
  held: UNITS.filter(u => u.contained).length, firstPiece: { done: 1, required: 5 },
}

export const DRIFT = { line: 'Line 2', method: 'gd-0.3', since: 'Inspection #94 · 10:52', note: 'Anomaly scores are rising while parts still pass individually.' }

export const HOLDS = UNITS.filter(u => u.quality === 'HOLD').slice(0, 9).map((u, i) => ({ ...u, waiting: ['12 min', '38 min', '1 h 05', '2 h', '3 h', '5 h', '6 h', '7 h', '1 day'][i] }))

export const SHIFT = { start: '06:00', now: '13:20', inspected: UNITS.filter(u => u.lot === 'L-3011-A' && u.quality !== 'UNINSPECTED').length }
