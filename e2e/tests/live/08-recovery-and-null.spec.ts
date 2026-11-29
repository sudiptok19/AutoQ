import { expect, test, type Browser, type Page } from '@playwright/test'
import { REVIEW_PDF, signIn } from '../helpers'

// Ported from Astra's independent acceptance (datasets/acceptance/final45-browser.spec.cjs, candidate c729a05), adapted to
// run last in the shared story database: it picks an OPEN shipment from what the earlier specs left behind.

async function api(page: Page, path: string, init: { method?: string; body?: unknown } = {}) {
  return page.evaluate(async ({ path, init }) => {
    const h: Record<string, string> = { Authorization: 'Bearer ' + localStorage.getItem('autoq-token') }
    if (init.body !== undefined) h['Content-Type'] = 'application/json'
    const r = await fetch('/api/v1' + path, { method: init.method ?? 'GET', headers: h, body: init.body === undefined ? undefined : JSON.stringify(init.body) })
    return { status: r.status, body: await r.json() }
  }, { path, init })
}

const record = (tag: string) => ({ ...REVIEW_PDF, name: `recount-${tag}.pdf`, buffer: Buffer.from(`%PDF-1.4\n% ${tag} ${Date.now()}\n%%EOF\n`) })

/** Tick both places counted and each crate found. Labels are matched exactly: the field label wraps these checkboxes. */
async function counted(page: Page, crates: string[]) {
  const box = (text: string) => page.locator('label').filter({ hasText: new RegExp(`^${text}$`) }).locator('input[type=checkbox]')
  for (const t of ['Truck', 'Staging lane', ...crates]) await box(t).check()
}

async function openShipment(page: Page) {
  const items = (await api(page, '/shipments')).body.items as { id: string; code: string; status: string }[]
  const ship = items.find(s => s.status === 'OPEN')
  expect(ship, 'an OPEN shipment left by the story').toBeTruthy()
  return ship!
}

// Earlier specs leave their pages open, and every one refetches on each live event: the UI's live refresh is given
// longer than the default here. Pages this spec opens are closed when each test ends.
const LIVE = { timeout: 45_000 }
const opened: { close(): Promise<void> }[] = []
test.beforeEach(() => { test.setTimeout(120_000) })
test.afterEach(async () => { await Promise.all(opened.splice(0).map(c => c.close())) })
async function page(browser: Browser, opts = {}) {
  const ctx = await browser.newContext(opts)
  opened.push(ctx)
  return ctx.newPage()
}

async function startRecovery(browser: Browser, tag: string) {
  const dispatcher = await page(browser)
  await signIn(dispatcher, 'disp.kiran', '/dispatch')
  const ship = await openShipment(dispatcher)
  const issued = await api(dispatcher, `/offline/snapshot?shipment_id=${ship.id}&device_id=dev-e2e-${tag}`)
  expect(issued.status).toBe(200)
  const qm = await page(browser)
  await signIn(qm, 'qm.farhan', '/dispatch')
  await qm.getByRole('combobox').first().selectOption(ship.id)
  return { dispatcher, qm, ship, sid: issued.body.snapshot_id as string }
}

test('recovery: a lost recount upload is retried without a second request, and settles once', async ({ browser }) => {
  const { dispatcher, qm, ship, sid } = await startRecovery(browser, 'retry')
  let requests = 0, attempts = 0
  qm.on('request', r => { if (r.method() === 'POST' && r.url().endsWith(`/${sid}/recover`)) requests++ })
  await qm.route(`**/offline/snapshots/${sid}/recovery-record`, route => (++attempts === 1 ? route.abort('failed') : route.continue()))
  await qm.getByRole('button', { name: 'Recover lost device…' }).first().click()
  await qm.getByPlaceholder(/Phone dropped/).fill('E2E: rehearsal device is unavailable')
  await qm.locator('input[type=file]').setInputFiles(record('retry'))
  await counted(qm, ((await api(dispatcher, `/shipments/${ship.id}`)).body.loaded_packages as { label: string }[]).map(p => p.label))
  await qm.getByRole('button', { name: 'Recover and attach recount' }).click()
  const retry = qm.getByRole('button', { name: 'Attach record and settle' })
  await expect(retry).toBeEnabled()
  const pending = (await api(dispatcher, `/shipments/${ship.id}`)).body
  expect(pending.offline_authorizations_open.map((x: any) => x.snapshot_id)).toContain(sid)
  const resp = qm.waitForResponse(r => r.url().endsWith(`/${sid}/recovery-record`))
  await retry.click()
  expect((await resp).status()).toBe(200)
  const settled = (await api(dispatcher, `/shipments/${ship.id}`)).body
  expect(settled.offline_authorizations_open.map((x: any) => x.snapshot_id)).not.toContain(sid)
  expect(settled.open_physical_tasks.filter((x: any) => x.type === 'DEVICE_RECONCILIATION')).toHaveLength(0)
  expect({ requests, attempts }).toEqual({ requests: 1, attempts: 2 })
})

test('recovery: a crate the recount did not find blocks the truck until a quality engineer resolves it', async ({ browser }) => {
  const { dispatcher, qm, ship, sid } = await startRecovery(browser, 'missing')
  const manifest = ((await api(dispatcher, `/shipments/${ship.id}`)).body.loaded_packages as { label: string }[]).map(x => x.label).sort()
  test.skip(manifest.length === 0, 'needs a crate on the open shipment')
  const [missing, ...found] = manifest
  await qm.getByRole('button', { name: 'Recover lost device…' }).first().click()
  await qm.getByPlaceholder(/Phone dropped/).fill('E2E: rehearsal device is unavailable')
  await qm.locator('input[type=file]').setInputFiles(record('missing'))
  await counted(qm, found)
  await expect(qm.getByText(`Not found:`)).toBeVisible()
  await expect(qm.getByRole('button', { name: 'Recover and attach recount' })).toBeDisabled()   // cannot be filed as a match
  await qm.getByRole('combobox').last().selectOption('DISCREPANCY_SEGREGATED')
  await qm.getByPlaceholder(/PKG-0007 found in staging/).fill(`${missing} not on the truck or in staging`)
  const resp = qm.waitForResponse(r => r.url().endsWith(`/${sid}/recovery-record`))
  await qm.getByRole('button', { name: 'Recover and attach recount' }).click()
  const body = await (await resp).json()
  expect(body.cargo_reconciled).toBe(false)
  await expect(qm.getByText('MISSING', { exact: true })).toBeVisible(LIVE)
  expect((await api(dispatcher, `/shipments/${ship.id}/close`, { method: 'POST' })).status).toBe(409)

  const qe = await page(browser)
  await signIn(qe, 'qe.ananya', '/dispatch')
  await qe.getByRole('combobox').first().selectOption(ship.id)
  await qe.getByRole('button', { name: 'Resolve missing crate…' }).click()
  await qe.getByPlaceholder(/Crate pulled from the truck/).fill('Searched yard and cage: not found; off the manifest')
  await qe.getByRole('button', { name: 'Record disposition', exact: true }).click()
  await expect(qe.getByText('MISSING', { exact: true })).toHaveCount(0, LIVE)
  const after = (await api(dispatcher, `/shipments/${ship.id}`)).body
  expect((after.loaded_packages as { label: string }[]).map(x => x.label).sort()).toEqual(found)
})

test('scanner keeps an explicit v1 null on the wire and never loads it', async ({ browser }) => {
  const phone = await page(browser, { viewport: { width: 412, height: 915 } })
  await signIn(phone, 'disp.kiran', '/scanner')
  const ship = await openShipment(phone)
  const before = (await api(phone, `/shipments/${ship.id}`)).body.loaded_units
  await phone.getByRole('navigation').getByRole('button', { name: 'Setup', exact: true }).click()
  await phone.getByRole('button', { name: new RegExp(ship.code) }).click()
  await phone.getByRole('button', { name: /Download signed snapshot/ }).click()
  await expect(phone.getByText(/Snapshot verified/)).toBeVisible()
  // The download adopted the plant's current writer. Model an entry a phone still on the v1 writer queued: put the
  // writer back to 1 in its store. The signed snapshot stays cached, which is the authority the bug substituted for the null.
  const row = await phone.evaluate(async shipId => {
    await new Promise<void>((ok, fail) => {
      const open = indexedDB.open('autoq-scanner')
      open.onerror = () => fail(open.error)
      open.onsuccess = () => {
        const tx = open.result.transaction('meta', 'readwrite')
        tx.objectStore('meta').put(1, 'chain_writer')
        tx.oncomplete = () => { open.result.close(); ok() }
        tx.onerror = () => fail(tx.error)
      }
    })
    const path = '/src/scanner/store.ts'                    // served by the app's dev server, not resolved by tsc
    const store = await import(/* @vite-ignore */ path)
    const snap = await store.getSnapshot(shipId)
    const label = snap!.demo_labels[0]
    return store.appendScan({
      token: label.token, shipment_id: shipId, scanned_at: new Date().toISOString(), local_decision: 'PROVISIONAL_ACCEPT',
      local_reasons: [], local_checks: [], package_id: label.id, package_label: label.label, units: 1, status: 'PENDING', snapshot_id: null,
    } as any)
  }, ship.id)
  expect(row.snapshot_id).toBeNull()
  expect(row.chain_version ?? 1).toBe(1)
  await phone.reload()
  await phone.getByRole('navigation').getByRole('button', { name: /^Queue/ }).click()
  const sent = phone.waitForResponse(r => r.url().endsWith('/api/v1/sync/scans'))
  await phone.getByRole('button', { name: /Sync \d+ event/ }).click()
  const response = await sent
  const submitted = response.request().postDataJSON().events.find((e: any) => e.client_event_id === row.client_event_id)
  const result = (await response.json()).results.find((r: any) => r.client_event_id === row.client_event_id)
  const now = (await api(phone, `/shipments/${ship.id}`)).body.loaded_units
  expect({ declaration: submitted.snapshot_id, outcome: result.outcome, loaded: now }).toEqual({ declaration: null, outcome: 'CONFLICT', loaded: before })
})
