import { test, expect } from '@playwright/test'

const fixture = '/tests/fixtures/rc7-harness.html?native-forms'
const configure = (page, enabled) => page.evaluate(async enabled => {
  const form = window.__PRTS_FIXTURE_RUNTIME__.nativeConfigForm
  return form.mutate([{ op: 'set', path: ['enabled'], value: enabled }], form.getSnapshot().revision)
}, enabled)

async function instrument(page, enabled) {
  await page.addInitScript(enabled => {
    const preferences = { enabled, bootAnimation: false }
    localStorage.setItem('prtsFixtureNativeConfig', JSON.stringify({ revision: 1, value: preferences }))
    localStorage.setItem('dsh.ui.prts.host-cache.v1', JSON.stringify(preferences))
    window.streams = []
    const NativeEventSource = window.EventSource
    window.EventSource = class extends NativeEventSource {
      constructor(...args) { super(...args); window.streams.push(this) }
    }
  }, enabled)
  const requests = []
  page.on('request', request => {
    const path = new URL(request.url()).pathname
    if (path.startsWith('/prts-theme-api/')) requests.push(path)
  })
  return requests
}

const states = page => page.evaluate(() => window.streams.map(stream => stream.readyState))

test('two tabs share the HTTP pool, focus is quiet, disable releases the stream and re-enable catches up', async ({ page, context }) => {
  const first = await instrument(page, true)
  await page.goto(fixture)
  await expect.poll(() => states(page)).toEqual([1])
  const other = await context.newPage()
  const second = await instrument(other, true)
  await other.goto(fixture)
  await expect.poll(() => states(other)).toEqual([1])
  for (const tab of [page, other]) {
    await tab.evaluate(() => window.dispatchEvent(new Event('focus')))
    expect(await tab.evaluate(async () => (await fetch('/__fixture_bootstrap.js')).status)).toBe(200)
  }
  for (const requests of [first, second]) {
    expect(requests.filter(path => path.endsWith('/events') || path.endsWith('/configuration')).sort()).toEqual([
      '/prts-theme-api/avatars/configuration', '/prts-theme-api/backgrounds/configuration',
      '/prts-theme-api/emblems/configuration', '/prts-theme-api/events',
    ])
  }
  expect(await configure(other, false)).toBe(true)
  await expect.poll(() => states(other)).toEqual([2])
  const before = second.length
  await other.evaluate(() => window.dispatchEvent(new Event('focus')))
  const save = await page.evaluate(async () => {
    const response = await fetch('/prts-theme-api/avatars/configuration', {
      method: 'POST', headers: { 'content-type': 'application/json', 'x-prts-request': '1' },
      body: JSON.stringify({ role: 'user', image: document.createElement('canvas').toDataURL().split(',')[1], revision: 0 }),
    })
    return response.status
  })
  expect(save).toBe(200)
  await expect.poll(() => page.evaluate(() => document.documentElement.style.getPropertyValue('--prts-custom-user-avatar'))).toContain('data:image/png')
  expect(second.length).toBe(before)
  expect(await configure(other, true)).toBe(true)
  await expect.poll(() => states(other)).toEqual([2, 1])
  await expect.poll(() => other.evaluate(() => document.documentElement.style.getPropertyValue('--prts-custom-user-avatar'))).toContain('data:image/png')
})

for (const safe of [false, true]) {
  test(`${safe ? 'safe mode' : 'disabled theme'} starts without asset requests or subscriptions`, async ({ page }) => {
    const requests = await instrument(page, safe)
    await page.goto(fixture + (safe ? '&prts-safe=1' : ''))
    await page.evaluate(() => window.dispatchEvent(new Event('focus')))
    expect(await states(page)).toEqual([])
    expect(requests).toEqual([])
    await expect(page.locator('[data-prts-shell]')).toHaveCount(0)
    if (!safe) {
      expect(await configure(page, true)).toBe(true)
      await expect.poll(() => states(page)).toEqual([1])
      await expect(page.locator('[data-prts-shell]')).toHaveCount(1)
    }
  })
}
