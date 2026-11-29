import { describe, expect, it } from 'vitest'
import type { Role } from '../api/types'
import { ALL_PAGES, isActive, navFor } from './nav'

const ROLES: Role[] = ['operator', 'dispatcher', 'quality_engineer', 'quality_manager', 'admin']

describe('navigation by job', () => {
  it.each(ROLES)('%s keeps every page reachable', r => {
    const { primary, more } = navFor([r])
    expect([...primary, ...more].map(i => i.to).sort()).toEqual(ALL_PAGES.map(i => i.to).sort())
    expect(new Set(primary.map(i => i.to)).size).toBe(primary.length)
    expect(primary.length).toBeLessThanOrEqual(8)
  })
  it('leads each role with its own work', () => {
    expect(navFor(['operator']).primary.map(i => i.label)).toEqual(['Overview', 'Inspect', 'Pack', 'Find a part'])
    expect(navFor(['dispatcher']).primary.map(i => i.to)).toContain('/dispatch')
    expect(navFor(['quality_manager']).primary.map(i => i.to)).toContain('/recalls')
  })
  it('merges several roles without duplicates', () => {
    const { primary } = navFor(['operator', 'dispatcher'])
    expect(primary.filter(i => i.to === '/lots')).toHaveLength(1)
    expect(primary.map(i => i.to)).toEqual(expect.arrayContaining(['/inspect', '/packing', '/dispatch', '/scanner']))
  })
  it('matches the current page precisely', () => {
    expect(isActive('/', '/')).toBe(true)
    expect(isActive('/', '/lots')).toBe(false)
    expect(isActive('/lots', '/lots/lot_1')).toBe(true)
    expect(isActive('/recalls', '/recalls-old')).toBe(false)
  })
})
