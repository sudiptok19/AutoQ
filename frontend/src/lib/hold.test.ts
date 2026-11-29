import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createHold, HOLD_MS } from './hold'

describe('hold to confirm', () => {
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => vi.useRealTimers())

  it('fires only after the full hold', () => {
    const fn = vi.fn(), h = createHold(fn)
    h.start(); vi.advanceTimersByTime(HOLD_MS - 1)
    expect(fn).not.toHaveBeenCalled()
    vi.advanceTimersByTime(1)
    expect(fn).toHaveBeenCalledOnce()
    expect(h.active).toBe(false)
  })
  it('releasing early cancels, and nothing fires later', () => {
    const fn = vi.fn(), h = createHold(fn)
    h.start(); vi.advanceTimersByTime(HOLD_MS / 2); h.cancel()
    vi.advanceTimersByTime(HOLD_MS * 2)
    expect(fn).not.toHaveBeenCalled()
  })
  it('a repeating keydown does not restart or stack the hold', () => {
    const fn = vi.fn(), h = createHold(fn)
    h.start(); vi.advanceTimersByTime(HOLD_MS - 200); h.start(); h.start()
    vi.advanceTimersByTime(200)
    expect(fn).toHaveBeenCalledOnce()
  })
})
