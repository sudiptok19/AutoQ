import { expect, test } from '@playwright/test'
import { pickFixture, selectByPrefix, signIn } from '../helpers'

// Runs without any backend: the in-browser mock API that mirrors docs/CONTRACT.md.
test('mock mode is labelled and an inspection passes', async ({ page }) => {
  await signIn(page, 'op.ravi', '/inspect')
  await expect(page.getByText('MOCK API').first()).toBeVisible()
  await expect(page.getByLabel('Serial')).toHaveValue(/.+/)
  await pickFixture(page, 'Good part')
  await page.getByRole('button', { name: 'Inspect', exact: true }).click()
  await expect(page.getByText('Passport issued and signed.')).toBeVisible()
})

test('mock mode previews a recall and labels the query as in-browser', async ({ page }) => {
  await signIn(page, 'qm.farhan', '/trace?q=H-7781')
  await page.getByRole('button', { name: 'Preview impact' }).click()
  await expect(page.getByText('(in-browser mock)')).toBeVisible()
  await expect(page.getByText('Blocked at plant', { exact: true })).toBeVisible()
})

for (const viewport of [{ width: 1440, height: 1000 }, { width: 393, height: 851 }]) {
  test(`signed package QR has a quiet zone and enlarges at ${viewport.width}px`, async ({ page }) => {
    await page.setViewportSize(viewport)
    await signIn(page, 'op.ravi', '/packing')
    await selectByPrefix(page.locator('select').first(), 'SO-1001')
    await page.getByRole('button', { name: /PKG-0003/ }).click()
    const enlarge = page.getByRole('button', { name: 'Enlarge QR' })
    const preview = enlarge.locator('svg')
    await expect(preview).toBeVisible()
    const previewWidth = (await preview.boundingBox())!.width
    expect(previewWidth).toBeGreaterThan(200)
    const modules = await preview.locator('path').last().getAttribute('d')
    expect(modules).toMatch(/^M4 4h7/)

    await enlarge.click()
    const large = page.getByRole('img', { name: 'Signed QR for PKG-0003' })
    await expect(large).toBeVisible()
    await expect(large.locator('path').last()).toHaveAttribute('d', modules!)
    expect((await large.boundingBox())!.width).toBeGreaterThan(previewWidth)

    await page.keyboard.press('Escape')
    await expect(large).toBeHidden()
  })
}
