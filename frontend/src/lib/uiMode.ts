/* Which interface a redesigned page renders. Until the redesign is signed off, every rebuilt page keeps its classic
   version one switch away: `?ui=classic` (or `?ui=v2` to return), remembered for the browser tab. */
export type UiMode = 'v2' | 'classic'
const KEY = 'autoq-ui'

export function resolveUiMode(search: string, stored: string | null, fallback: UiMode = 'v2'): UiMode {
  const asked = new URLSearchParams(search).get('ui')
  if (asked === 'classic' || asked === 'v2') return asked
  return stored === 'classic' || stored === 'v2' ? stored : fallback
}

export function useUiMode(): UiMode {
  let stored: string | null = null
  try { stored = sessionStorage.getItem(KEY) } catch { /* storage blocked: fall back to the default */ }
  const mode = resolveUiMode(window.location.search, stored)
  try { if (mode !== stored) sessionStorage.setItem(KEY, mode) } catch { /* not persisted; the URL still works */ }
  return mode
}
