/* Global Find: turn a typed or scanned code into the page that shows it. Every target is confirmed against the
   server before navigating, so a mistyped code never opens an empty page. Lookups use existing endpoints only:
   /units/{key}, /packages/{key}, /shipments/{key} (id or code), and the /lots, /heats and /shipments lists. */
import type { Heat, Lot, Package, Shipment, Unit } from '../api/types'

export type Get = <T>(path: string) => Promise<T>
export type FindResult =
  | { kind: 'found'; to: string; what: string }
  | { kind: 'label' }                  // a signed AQ1 label: it is scanned at a station, not looked up here
  | { kind: 'none'; q: string }

const notFound = (e: unknown) => (e as { status?: number })?.status === 404
async function one<T>(get: Get, path: string): Promise<T | null> {
  try { return await get<T>(path) } catch (e) { if (notFound(e)) return null; throw e }
}
const VEHICLE = /^[A-Z]{2}-?\d{1,2}-?[A-Z]{1,3}-?\d{3,4}$/    // Indian registration, e.g. WB-04-BC-1186

export async function resolveFind(raw: string, get: Get): Promise<FindResult> {
  const q = raw.trim()
  const Q = q.toUpperCase()
  if (!q) return { kind: 'none', q }
  if (Q.startsWith('AQ1.')) return { kind: 'label' }
  const enc = encodeURIComponent

  if (Q.startsWith('PKG-')) {
    const p = await one<Package>(get, `/packages/${enc(Q)}`)
    if (p) return { kind: 'found', to: `/trace?q=${enc(p.label)}`, what: `Package ${p.label}` }
  }
  if (Q.startsWith('SHP-')) {
    const s = await one<Shipment>(get, `/shipments/${enc(Q)}`)
    if (s) return { kind: 'found', to: `/dispatch?shipment=${enc(s.id)}`, what: `Shipment ${s.code}` }
  }
  if (Q.startsWith('L-')) {
    const lot = (await get<{ items: Lot[] }>('/lots')).items.find(l => l.lot_code.toUpperCase() === Q)
    if (lot) return { kind: 'found', to: `/lots/${enc(lot.id)}`, what: `Lot ${lot.lot_code}` }
  }
  if (Q.startsWith('H-')) {
    const heat = (await get<{ items: Heat[] }>('/heats')).items.find(h => h.heat_code.toUpperCase() === Q)
    if (heat) return { kind: 'found', to: `/trace?q=${enc(heat.heat_code)}`, what: `Material heat ${heat.heat_code}` }
  }
  if (VEHICLE.test(Q.replace(/\s+/g, ''))) {   // typed with spaces, hyphens or neither
    const norm = (v: string) => v.toUpperCase().replace(/[^A-Z0-9]/g, '')
    const s = (await get<{ items: Shipment[] }>('/shipments')).items.find(x => norm(x.vehicle_no) === norm(Q))
    if (s) return { kind: 'found', to: `/dispatch?shipment=${enc(s.id)}`, what: `Truck ${s.vehicle_no}` }
  }
  // Serials (and unit ids) last: anything else that names a unit.
  const u = await one<Unit>(get, `/units/${enc(q)}`) ?? (q !== Q ? await one<Unit>(get, `/units/${enc(Q)}`) : null)
  if (u) return { kind: 'found', to: `/units/${enc(u.id)}`, what: `Unit ${u.serial}` }
  return { kind: 'none', q }
}
