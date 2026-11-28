const { createRequire } = require('node:module')
const { join } = require('node:path')
const { expect, test } = createRequire(join(process.env.AUTOQ_ACCEPTANCE_CHECKOUT, 'e2e', 'package.json'))('@playwright/test')

async function signIn(page, role, path) {
  await page.goto('/')
  await page.getByRole('button', { name: role }).click()
  await expect(page.locator('header').getByText(role === 'disp.kiran' ? 'Kiran Das' : 'Farhan Ali', { exact: true })).toBeAttached()
  await page.goto(path)
}

async function api(page, path, method = 'GET') {
  return page.evaluate(async ({ path, method }) => {
    const resp = await fetch('/api/v1' + path, { method, headers: { Authorization: 'Bearer ' + localStorage.getItem('autoq-token') } })
    return { status: resp.status, body: await resp.json() }
  }, { path, method })
}

test.use({ actionTimeout: 15_000 })

function fixtureRecord(tag) {
  // A minimal PDF generated for the isolated test run. The upload is a test attestation only.
  return { name: 'synthetic-recount.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4\n% ' + tag + '\n1 0 obj\n<< /Type /Catalog >>\nendobj\n%%EOF\n') }
}

for (const fault of ['before receipt', 'after commit']) {
  test('recovery UI resolves attachment interruption ' + fault, async ({ browser }) => {
    const dispatcher = await (await browser.newContext()).newPage()
    await signIn(dispatcher, 'disp.kiran', '/dispatch')
    const shipment = (await api(dispatcher, '/shipments')).body.items.find(s => s.code === 'SHP-0004')
    expect(shipment.loaded_units).toBe(0)
    const issued = await api(dispatcher, '/offline/snapshot?shipment_id=' + shipment.id + '&device_id=dev-final-ui-' + fault.split(' ')[0])
    expect(issued.status).toBe(200)
    const sid = issued.body.snapshot_id

    const reviewer = await (await browser.newContext()).newPage()
    await signIn(reviewer, 'qm.farhan', '/dispatch')
    await reviewer.getByRole('combobox').first().selectOption(shipment.id)
    let requests = 0
    reviewer.on('request', request => {
      if (request.method() === 'POST' && request.url().endsWith('/' + sid + '/recover')) requests++
    })
    let attempts = 0
    let committedAttachment = false
    await reviewer.route('**/offline/snapshots/' + sid + '/recovery-record', async route => {
      attempts++
      if (attempts > 1) return route.continue()
      if (fault === 'after commit') {
        const upstream = await route.fetch()
        committedAttachment = upstream.status() === 200
      }
      return route.abort('failed')
    })
    await reviewer.getByRole('button', { name: 'Recover lost device…' }).click()
    await reviewer.getByPlaceholder(/Phone dropped/).fill('SYNTHETIC TEST: rehearsal device is unavailable')
    await reviewer.locator('input[type=file]').setInputFiles(fixtureRecord(fault))
    await reviewer.locator('label').filter({ hasText: /^Truck$/ }).locator('input[type=checkbox]').check()
    await reviewer.locator('label').filter({ hasText: /^Staging lane$/ }).locator('input[type=checkbox]').check()
    await reviewer.getByRole('button', { name: 'Recover and attach recount' }).click()
    const retry = reviewer.getByRole('button', { name: 'Attach record and settle' })
    if (fault === 'before receipt') {
      await expect(retry).toBeEnabled()
      const pending = (await api(dispatcher, '/shipments/' + shipment.id)).body
      expect(pending.offline_authorizations_open.map(x => x.snapshot_id)).toContain(sid)
      expect(pending.open_physical_tasks.filter(x => x.type === 'DEVICE_RECONCILIATION')).toHaveLength(1)

      const response = reviewer.waitForResponse(r => r.url().endsWith('/' + sid + '/recovery-record'))
      await retry.click()
      expect((await response).status()).toBe(200)
      await expect(retry).toHaveCount(0)
    } else {
      await expect.poll(() => committedAttachment).toBe(true)
      await expect(reviewer.getByRole('button', { name: 'Attach recount record…' })).toHaveCount(0)
      await expect(reviewer.getByRole('button', { name: 'Recover and attach recount' })).toHaveCount(0)
      await expect(retry).toHaveCount(0)
    }
    const settled = (await api(dispatcher, '/shipments/' + shipment.id)).body
    expect(settled.offline_authorizations_open.map(x => x.snapshot_id)).not.toContain(sid)
    expect(settled.open_physical_tasks.filter(x => x.type === 'DEVICE_RECONCILIATION')).toHaveLength(0)
    expect(requests).toBe(1)
    expect(attempts).toBe(fault === 'before receipt' ? 2 : 1)
  })
}

test('scanner keeps explicit v1 null offline authority through the wire and never loads it', async ({ browser }) => {
  const phone = await (await browser.newContext({ viewport: { width: 412, height: 915 } })).newPage()
  await signIn(phone, 'disp.kiran', '/scanner')
  const shipment = (await api(phone, '/shipments')).body.items.find(s => s.code === 'SHP-0005')
  expect(shipment.loaded_units).toBe(0)
  await phone.getByRole('navigation').getByRole('button', { name: 'Setup', exact: true }).click()
  await phone.getByRole('button', { name: /SHP-0005/ }).click()
  await phone.getByRole('button', { name: /Download signed snapshot/ }).click()
  await expect(phone.getByText(/Snapshot verified/)).toBeVisible()
  const row = await phone.evaluate(async shipId => {
    const store = await import('/src/scanner/store.ts')
    const snapshot = await store.getSnapshot(shipId)
    const label = snapshot.demo_labels.find(x => x.label === 'PKG-0007')
    return store.appendScan({
      token: label.token, shipment_id: shipId, scanned_at: new Date().toISOString(),
      local_decision: 'PROVISIONAL_ACCEPT', local_reasons: [], local_checks: [],
      package_id: label.id, package_label: label.label, units: 2, status: 'PENDING',
      snapshot_id: null,
    })
  }, shipment.id)
  expect(row.snapshot_id).toBeNull()
  expect(row.chain_version ?? 1).toBe(1)
  await phone.getByRole('navigation').getByRole('button', { name: /^Queue/ }).click()
  await phone.reload()
  await phone.getByRole('navigation').getByRole('button', { name: /^Queue/ }).click()
  const sent = phone.waitForResponse(r => r.url().endsWith('/api/v1/sync/scans'))
  await phone.getByRole('button', { name: /Sync 1 event/ }).click()
  const response = await sent
  const submission = response.request().postDataJSON().events[0]
  const result = (await response.json()).results[0]
  const now = (await api(phone, '/shipments/' + shipment.id)).body
  expect({ declaration: submission.snapshot_id, outcome: result.outcome, loaded: now.loaded_units })
    .toEqual({ declaration: null, outcome: 'CONFLICT', loaded: 0 })
})
