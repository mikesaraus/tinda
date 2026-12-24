import { test, expect } from './helpers'

test('app is installable: icons load and Chrome reports no installability errors', async ({ page }) => {
  await page.goto('./')
  const manifest = await (await page.request.get('manifest.webmanifest')).json()
  const sizes = manifest.icons.map((i: { sizes: string }) => i.sizes)
  expect(sizes).toEqual(expect.arrayContaining(['192x192', '512x512']))
  expect(manifest.icons.some((i: { purpose?: string }) => i.purpose === 'maskable')).toBe(true)
  for (const src of [...manifest.icons.map((i: { src: string }) => i.src), 'apple-touch-icon-180x180.png', 'favicon.ico']) {
    expect((await page.request.get(src)).ok(), src).toBe(true)
  }
  await expect.poll(() => page.evaluate(async () => !!(await navigator.serviceWorker.getRegistration()))).toBe(true)
  const cdp = await page.context().newCDPSession(page)
  const { installabilityErrors } = await cdp.send('Page.getInstallabilityErrors')
  expect(installabilityErrors).toEqual([])
})

test('the app still opens offline after the first visit', async ({ page, context }) => {
  await page.goto('./')
  await expect.poll(() => page.evaluate(async () => !!(await navigator.serviceWorker.ready).active)).toBe(true)
  await page.reload() // let the service worker take control
  await context.setOffline(true)
  await page.reload()
  await expect(page.getByRole('link', { name: /Sell/ }).first()).toBeVisible()
  await context.setOffline(false)
})
