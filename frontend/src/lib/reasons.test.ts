import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { describeReason, leadReason, REASONS } from './reasons'

/* Every reason code the backend can emit must have plain-language text. The patterns match how the backend emits
   them: dispatch gate failures, {"code": ...} reasons, AQ1 CryptoError codes, vision failures and HOLD_CODES. */
const BACKEND = fileURLToPath(new URL('../../../backend/app', import.meta.url))
const PATTERNS = [/\.fail\([^,]+,\s*"([A-Z][A-Z_]+)"/g, /"code":\s*"([A-Z][A-Z_]+)"/g, /CryptoError\("([A-Z][A-Z_]+)"/g,
  /(?:failures|reasons)\.append\("([A-Z][A-Z_]+)"\)/g]
const PHONE_ONLY = ['ISSUED_IN_FUTURE']   // decided by the scanner itself (src/lib/token.ts), never sent by the server

function pyFiles(dir: string): string[] {
  return readdirSync(dir).flatMap(f => { const p = join(dir, f); return statSync(p).isDirectory() ? pyFiles(p) : p.endsWith('.py') ? [p] : [] })
}
function backendCodes(): Set<string> {
  const codes = new Set<string>()
  for (const f of pyFiles(BACKEND)) {
    const s = readFileSync(f, 'utf8')
    for (const re of PATTERNS) for (const m of s.matchAll(re)) codes.add(m[1])
    for (const m of s.matchAll(/HOLD_CODES\s*=\s*\{([^}]*)\}/g)) for (const c of m[1].matchAll(/"([A-Z][A-Z_]+)"/g)) codes.add(c[1])
  }
  return codes
}

describe('reason codes in plain language', () => {
  it('cover every code the backend can emit', () => {
    const codes = backendCodes()
    expect(codes.size).toBeGreaterThan(50)   // the scan itself works
    const missing = [...codes].filter(c => !REASONS[c]).sort()
    expect(missing).toEqual([])
  })
  it('cover the phone\'s own checks', () => {
    for (const c of PHONE_ONLY) expect(REASONS[c]).toBeDefined()
  })
  it('give every entry an instruction a worker can act on', () => {
    for (const [code, r] of Object.entries(REASONS)) {
      expect(r.title.length, code).toBeGreaterThan(2)
      expect(r.instruction, code).toMatch(/[.!]$/)
      expect(r.why, code).toMatch(/[.!]$/)
      expect(`${r.title} ${r.instruction} ${r.why}`, code).not.toMatch(/\b[A-Z]{2,}_[A-Z_]+\b/)   // no raw codes in worker-facing text
    }
  })
  it('fails closed on an unknown code and keeps the server\'s words', () => {
    const r = describeReason('SOMETHING_NEW', 'Server said no')
    expect(r.tone).toBe('block')
    expect(r.why).toBe('Server said no')
  })
  it('leads with the most severe reason', () => {
    expect(leadReason([{ code: 'SEAL_RECHECK_REQUIRED' }, { code: 'SIG_INVALID' }])?.title).toBe('Label altered')
    expect(leadReason([])).toBeNull()
  })
})
