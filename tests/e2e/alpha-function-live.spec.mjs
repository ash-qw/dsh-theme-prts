import { test, expect, request } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { createServer, request as httpRequest } from 'node:http'
import { request as httpsRequest } from 'node:https'

// Opt in: the persistence test changes one preference and restores it in finally.
const state = process.env.PRTS_FUNCTION_STATE
const origin = process.env.PRTS_LIVE_URL || 'http://127.0.0.1:3080'
test.use({ storageState: state || undefined, locale: 'zh-CN', actionTimeout: 15_000, navigationTimeout: 20_000 })
test.beforeEach(() => {
  test.skip(!state, 'Requires an authenticated Alpha.3 host and permission to test settings persistence')
  test.setTimeout(90_000)
})

async function instrument(page) {
  const expected = (await readFile(new URL('../../lib/client.js', import.meta.url), 'utf8')).trimEnd()
  await page.route(url => url.pathname === '/plugins/' && decodeURIComponent(url.search).includes('@ash-qw/dsh-theme-prts/client.js'), async route => {
    const response = await route.fetch()
    const source = await response.text()
    expect(source.includes(expected), 'Host must serve the current client build').toBe(true)
    const body = source.replace('function applyPrtsPlugin(ctx, environment) {',
      'function applyPrtsPlugin(ctx, environment) { environment.window.__prtsFunctionCtx = ctx;')
    await route.fulfill({ response, body })
  })
}

async function ready(page) {
  await page.waitForFunction(() => window.__prtsFunctionCtx?.get('configForms')?.get('theme-prts').getSnapshot()?.status === 'ready')
  await page.locator('[data-prts-startup]').waitFor({ state: 'hidden' })
}

async function openSettings(page, entry) {
  const expand = page.getByRole('button', { name: '打开侧边栏', exact: true })
  if (await page.locator('[data-sidebar-collapsed]').count()) await expand.click()
  await page.locator('[data-slot="sidebar.settings"] button').click()
  await page.getByRole('menuitem', { name: '设置', exact: true }).click()
  const shell = page.locator('[data-shortcut-modal="settings"]')
  await shell.locator('nav').getByRole('button', { name: entry === 'navigation' ? 'P.R.T.S.' : '插件管理', exact: true }).click()
  if (entry === 'plugin') {
    await page.locator('[data-plugin-package="@ash-qw/dsh-theme-prts"]').getByRole('button', { name: '查看 @ash-qw/dsh-theme-prts', exact: true }).click()
    await page.locator('[data-plugin-detail]').getByRole('button', { name: '配置 @ash-qw/dsh-theme-prts', exact: true }).click()
  }
  return page.locator('[data-prts-plugin-settings]:visible')
}

for (const width of [1440, 390]) test(`both settings entries persist and reload at ${width}px @live-alpha-functions`, async ({ page }) => {
  const errors = []
  page.on('pageerror', error => errors.push(error.message))
  await page.setViewportSize({ width, height: 1000 })
  await instrument(page)
  await page.goto(origin)
  await ready(page)
  const read = () => page.evaluate(() => window.__prtsFunctionCtx.get('configForms').get('theme-prts').getSnapshot().value.bootAnimation)
  const original = await read()
  try {
    for (const entry of ['navigation', 'plugin']) {
      const panel = await openSettings(page, entry)
      const before = await read()
      await panel.getByRole('switch', { name: '播放启动动画', exact: true }).click()
      await expect.poll(read).toBe(!before)
      await expect(panel).not.toContainText('正在保存')
      await expect(panel.getByRole('alert')).toHaveCount(0)
      await page.reload()
      await ready(page)
      expect(await read()).toBe(!before)
      const restoredPanel = await openSettings(page, entry)
      await expect(restoredPanel.getByRole('switch', { name: '播放启动动画', exact: true })).toHaveAttribute('aria-checked', String(!before))
      const close = page.locator('[data-shortcut-modal="settings"]').getByRole('button', { name: '关闭', exact: true })
      if (await close.isVisible()) await close.click()
    }
    expect(errors).toEqual([])
  } finally {
    await page.evaluate(async original => {
      const form = window.__prtsFunctionCtx.get('configForms').get('theme-prts')
      const snapshot = form.getSnapshot()
      if (snapshot.value.bootAnimation !== original && await form.mutate([{ op: 'set', path: ['bootAnimation'], value: original }], snapshot.revision) !== true) throw Error('Failed to restore bootAnimation')
    }, original)
    await expect.poll(read).toBe(original)
  }
})

test('asset APIs require authentication and SSE reconnects @live-alpha-functions', async ({ page, context }) => {
  // Preserve the browser authority: DSH signs cookies for a specific Host.
  const headers = { host: new URL(origin).host }
  const anonymous = await request.newContext({ extraHTTPHeaders: headers })
  const remote = process.env.PRTS_LIVE_REMOTE_URL || origin
  const cookies = await context.cookies(origin)
  const authenticated = { ...headers, cookie: cookies.map(c => `${c.name}=${c.value}`).join('; ') }
  const admitted = await request.newContext({ extraHTTPHeaders: authenticated })
  const streams = new Set()
  // Relay only this test's streams, so we can cut established connections.
  // Chromium offline emulation does not reliably close existing SSE sockets.
  const relay = createServer((req, res) => {
    if (req.url === '/') { res.writeHead(200, { 'content-type': 'text/html' }); res.end('<!doctype html><title>SSE probe</title>'); return }
    if (!/^\/prts-theme-api\/(emblems|avatars|backgrounds)\/events$/.test(req.url)) { res.writeHead(404); res.end(); return }
    const send = remote.startsWith('https:') ? httpsRequest : httpRequest
    const upstream = send(remote + req.url, { headers: authenticated }, response => {
      res.writeHead(response.statusCode, response.headers)
      response.pipe(res)
    })
    streams.add(res)
    upstream.on('error', () => res.destroy())
    res.on('close', () => { streams.delete(res); upstream.destroy() })
    upstream.end()
  })
  await new Promise(resolve => relay.listen(0, '127.0.0.1', resolve))
  try {
    for (const kind of ['emblems', 'avatars', 'backgrounds']) {
      const endpoint = `/prts-theme-api/${kind}`
      const before = await (await admitted.get(remote + endpoint + '/configuration')).json()
      expect(Number.isInteger(before.revision)).toBe(true)
      for (const path of ['/configuration', '/events']) {
        expect((await anonymous.get(remote + endpoint + path)).status()).toBe(401)
        expect((await anonymous.get(remote + endpoint + path, { headers: { authorization: 'Bearer prts-invalid-test-credential' } })).status()).toBe(401)
      }
      expect((await admitted.post(remote + endpoint + '/configuration', { data: {} })).status()).toBe(403)
      expect(await (await admitted.get(remote + endpoint + '/configuration')).json()).toEqual(before)
    }
    await page.goto(`http://127.0.0.1:${relay.address().port}/`)
    await page.evaluate(() => {
      window.__prtsStreams = ['emblems', 'avatars', 'backgrounds'].map(kind => {
        const source = new EventSource(`/prts-theme-api/${kind}/events`)
        const events = []
        let errors = 0
        source.onmessage = event => events.push(JSON.parse(event.data))
        source.onerror = () => errors++
        return { source, events, get errors() { return errors } }
      })
    })
    await page.waitForFunction(() => window.__prtsStreams.every(s => s.events.length === 1))
    expect(streams.size).toBe(3)
    for (const stream of streams) stream.destroy()
    await page.waitForFunction(() => window.__prtsStreams.every(s => s.errors > 0))
    await page.waitForFunction(() => window.__prtsStreams.every(s => s.events.length >= 2), undefined, { timeout: 20_000 })
    expect(await page.evaluate(() => window.__prtsStreams.every(s => s.events.every(e => e.revision === s.events[0].revision)))).toBe(true)
  } finally {
    await page.evaluate(() => window.__prtsStreams?.forEach(s => s.source.close()))
    relay.closeAllConnections()
    await new Promise(resolve => relay.close(resolve))
    await anonymous.dispose()
    await admitted.dispose()
  }
  expect(await page.evaluate(() => window.__prtsStreams.every(s => s.source.readyState === EventSource.CLOSED))).toBe(true)
})

for (const width of [1440, 390]) test(`real Native and PTC preview results render at ${width}px @live-alpha-functions`, async ({ page }) => {
  const output = process.env.PRTS_TOOL_OUTPUT
  const target = process.env.PRTS_FUNCTION_SESSION
  test.skip(!output || !target, 'Requires output from alpha-host-tools.mjs and a session ID for isolated browser replay')
  const records = JSON.parse(await readFile(join(output, 'records.json'), 'utf8'))
  const cursor = records.at(-1).event.seq
  const errors = []
  page.on('pageerror', error => errors.push(error.message))
  await page.setViewportSize({ width, height: 1000 })
  await instrument(page)
  await page.route(/\/prts-theme-api\/emblems\/draft\/[a-zA-Z0-9-]+\/preview\.png$/, async route => {
    const id = new URL(route.request().url()).pathname.split('/').at(-2)
    await route.fulfill({ contentType: 'image/png', body: await readFile(join(output, id + '.png')) })
  })
  let streamId, followed = false
  await page.routeWebSocket(/.*/, socket => {
    const server = socket.connectToServer()
    socket.onMessage(message => {
      const packet = JSON.parse(message.toString())
      const req = packet.payload?.args?.request
      if (packet.endpoint === 'session/follow' && req?.address?.sessionId === target) {
        streamId = packet.streamId
        req.activate = false
        return server.send(JSON.stringify(packet))
      }
      server.send(message)
    })
    server.onMessage(message => {
      const packet = JSON.parse(message.toString())
      if (streamId !== undefined && packet.streamId === streamId && packet.value?.type === 'snapshot') {
        packet.value = { ...packet.value, records, cursor, hasMore: false,
          projections: { ...packet.value.projections, asOfSeq: cursor, values: { ...packet.value.projections?.values, turnOutline: [], turnProcessRanges: [] } } }
        followed = true
        return socket.send(JSON.stringify(packet))
      }
      socket.send(message)
    })
  })
  await page.goto(origin)
  await ready(page)
  await page.evaluate(id => window.__prtsFunctionCtx.get('uiWorkspace').openSession(id), target)
  const collapse = page.getByRole('button', { name: '收起侧边栏', exact: true })
  if (width < 640 && await collapse.isVisible()) await collapse.click()
  const conversation = page.locator(`[data-conversation-session="${target}"]`).first()
  const native = conversation.locator('[data-chat-call-id="prts-call-2"] [data-prts-tool-preview]')
  await expect(native).toBeVisible()
  await expect(native.locator('img')).toHaveJSProperty('naturalWidth', 384)
  await expect(native).toContainText('未应用')
  const program = conversation.locator('[data-chat-call-id="prts-call-3"] [data-program-call]').first()
  const toggle = program.locator('[aria-expanded]').first()
  await toggle.click()
  const nested = program.locator('[data-subcalls] [data-prts-tool-preview]')
  await expect(nested).toBeVisible()
  await expect(nested.locator('img')).toHaveJSProperty('naturalWidth', 384)
  await expect(nested).toContainText('PTC 功能验证')
  await expect(nested).toContainText('未应用')
  await toggle.click()
  await expect(nested).toBeHidden()
  await toggle.click()
  await expect(nested).toBeVisible()
  expect(followed).toBe(true)
  expect(errors).toEqual([])
})
