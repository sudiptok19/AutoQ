import { describe, expect, it } from 'vitest'
import { resolveFind, type Get } from './find'

class Http extends Error { constructor(public status: number) { super(`HTTP ${status}`) } }
const DATA: Record<string, unknown> = {
  '/packages/PKG-0005': { id: 'pkg_5', label: 'PKG-0005' },
  '/shipments/SHP-0003': { id: 'shp_3', code: 'SHP-0003', vehicle_no: 'WB-04-BC-1186' },
  '/shipments': { items: [{ id: 'shp_3', code: 'SHP-0003', vehicle_no: 'WB-04-BC-1186' }] },
  '/lots': { items: [{ id: 'lot_a', lot_code: 'L-2611-A' }] },
  '/heats': { items: [{ id: 'heat_1', heat_code: 'H-7781' }] },
  '/units/BRK-2611A-0041': { id: 'unit_41', serial: 'BRK-2611A-0041' },
}
const calls: string[] = []
const get: Get = async <T,>(path: string) => { calls.push(path); if (path in DATA) return DATA[path] as T; throw new Http(404) }

describe('global Find', () => {
  it('opens each kind of code on its page', async () => {
    expect(await resolveFind('BRK-2611A-0041', get)).toEqual({ kind: 'found', to: '/units/unit_41', what: 'Unit BRK-2611A-0041' })
    expect(await resolveFind('pkg-0005', get)).toMatchObject({ kind: 'found', to: '/trace?q=PKG-0005' })
    expect(await resolveFind('SHP-0003', get)).toMatchObject({ kind: 'found', to: '/dispatch?shipment=shp_3' })
    expect(await resolveFind('l-2611-a', get)).toMatchObject({ kind: 'found', to: '/lots/lot_a' })
    expect(await resolveFind('H-7781', get)).toMatchObject({ kind: 'found', to: '/trace?q=H-7781' })
  })
  it('finds a truck by its registration, however it is spaced', async () => {
    expect(await resolveFind('wb04bc1186', get)).toMatchObject({ kind: 'found', what: 'Truck WB-04-BC-1186' })
    expect(await resolveFind('WB 04 BC 1186', get)).toMatchObject({ kind: 'found', to: '/dispatch?shipment=shp_3' })
  })
  it('tries a lower-case serial in upper case', async () => {
    expect(await resolveFind('brk-2611a-0041', get)).toMatchObject({ kind: 'found', to: '/units/unit_41' })
  })
  it('says plainly when nothing matches, and never opens an empty page', async () => {
    expect(await resolveFind('PKG-9999', get)).toEqual({ kind: 'none', q: 'PKG-9999' })
    expect(await resolveFind('   ', get)).toEqual({ kind: 'none', q: '' })
  })
  it('recognises a signed label instead of looking it up', async () => {
    calls.length = 0
    expect(await resolveFind('AQ1.eyJ0eXAiOiJQS0cifQ.sig', get)).toEqual({ kind: 'label' })
    expect(calls).toEqual([])
  })
  it('surfaces a server failure instead of reporting "not found"', async () => {
    const down: Get = async () => { throw new Http(503) }
    await expect(resolveFind('BRK-2611A-0041', down)).rejects.toThrow('HTTP 503')
  })
})
