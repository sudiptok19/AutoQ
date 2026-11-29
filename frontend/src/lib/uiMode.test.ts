import { describe, expect, it } from 'vitest'
import { resolveUiMode } from './uiMode'

describe('classic fallback switch', () => {
  it('defaults to the redesign', () => expect(resolveUiMode('', null)).toBe('v2'))
  it('honours ?ui=classic and ?ui=v2 over what was stored', () => {
    expect(resolveUiMode('?ui=classic', 'v2')).toBe('classic')
    expect(resolveUiMode('?ui=v2', 'classic')).toBe('v2')
  })
  it('remembers the last choice for the tab', () => expect(resolveUiMode('?page=2', 'classic')).toBe('classic'))
  it('ignores unknown values', () => {
    expect(resolveUiMode('?ui=retro', 'nonsense')).toBe('v2')
    expect(resolveUiMode('', null, 'classic')).toBe('classic')
  })
})
