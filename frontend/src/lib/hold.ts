/** Hold-to-confirm for irreversible actions (execute a recall, record a departure). The action fires only after the
 *  control is held for HOLD_MS; releasing earlier cancels it. Kept free of the DOM so it can be unit-tested; the CSS
 *  fill in design/v2.css uses the same duration. */
export const HOLD_MS = 1600

export interface Hold { start(): void; cancel(): void; readonly active: boolean }

export function createHold(onConfirm: () => void, ms = HOLD_MS,
  timers: { set: (f: () => void, ms: number) => unknown; clear: (h: unknown) => void } = { set: (f, d) => setTimeout(f, d), clear: h => clearTimeout(h as number) }): Hold {
  let handle: unknown = null
  return {
    start() {
      if (handle !== null) return                      // a held key repeats keydown; one hold is one timer
      handle = timers.set(() => { handle = null; onConfirm() }, ms)
    },
    cancel() {
      if (handle === null) return
      timers.clear(handle); handle = null
    },
    get active() { return handle !== null },
  }
}
