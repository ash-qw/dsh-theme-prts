import { chromium } from 'playwright'
import { pathToFileURL } from 'node:url'
import { resolve } from 'node:path'
import assert from 'node:assert/strict'

const file = pathToFileURL(resolve(process.argv[2] || 'artifacts/motion-lab.html')).href
const browser = await chromium.launch()
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 960 } })
  const errors = []
  page.on('pageerror', e => errors.push(String(e)))
  page.on('request', request => { if (/^https?:/.test(request.url())) errors.push(request.url()) })
  await page.goto(file)
  const button = name => page.getByRole('button', { name, exact: true })
  const idle = () => page.waitForFunction(() => document.querySelector('#state').textContent === '空闲对照中')
  const count = () => page.evaluate(() => document.getAnimations().filter(a => a.playState === 'running').length)
  await idle()
  assert.equal(await page.locator('.sample').count(), 12)
  assert.equal(await count(), 12)
  const changes = await page.evaluate(async () => {
    const nodes = [...document.querySelectorAll('.sample')].map(card =>
      card.querySelector('[data-prts-sand-frames], [data-prts-session-lifeline-layer="body"], [data-prts-electricity-strand="0"]'))
    const previous = [], changed = nodes.map(() => 0)
    const start = performance.now()
    do {
      await new Promise(requestAnimationFrame)
      nodes.forEach((node, i) => {
        const style = getComputedStyle(node)
        const value = node.tagName === 'SPAN' ? style.transform : style.d
        if (previous[i] !== value && previous[i]) changed[i]++
        previous[i] = value
      })
    } while (performance.now() - start < 2400)
    return changed.map(n => +(1000 * n / (performance.now() - start)).toFixed(1))
  })
  console.log('Visual changes per second, A–D for each row', changes)
  for (let i = 0; i < changes.length; i += 4) {
    assert.equal(changes[i + 3], 0, 'D still changing')
    assert.ok(changes[i] > changes[i + 1])
    for (const fps of changes.slice(i + 1, i + 3)) assert.ok(fps > 8 && fps < 14)
  }
  await button('暂停').click()
  await page.waitForTimeout(100)
  assert.equal(await count(), 0)
  const paths = () => page.locator('[data-prts-session-lifeline-layer="body"]').evaluateAll(nodes => nodes.map(n => n.getAttribute('d')))
  const before = await paths()
  await page.waitForTimeout(240)
  assert.deepEqual(await paths(), before)
  await button('继续播放').click()
  await button('恢复活跃').click()
  await page.waitForFunction(() => document.querySelector('#state').textContent === '全速播放中')
  assert.equal(await count(), 16)
  await page.locator('#duration').fill('0.4')
  await page.locator('#fps').fill('10')
  await page.locator('#speed').fill('0.75')
  await button('重播过渡').click()
  await idle()
  assert.match(await page.locator('.header .meta').nth(2).textContent(), /10 FPS · 0.75×/)
  await button('会话流线').click()
  assert.equal(await count(), 0)
  await button('电弧脉冲').click()
  await page.waitForFunction(() => document.getAnimations().filter(a => a.playState === 'running').length === 9)
  if (await page.locator('#report').isVisible()) {
    await button('GPU 忙碌').click()
    assert.equal(await page.locator('.reading').count(), 4)
    assert.match(await page.locator('#scope').textContent(), /已改变/)
    assert.match(await page.locator('.value').first().textContent(), /%/)
  }
  await button('恢复默认').click()
  await button('全部动效').click()
  for (const width of [1440, 1151, 980, 801, 700, 390, 320]) {
    await page.setViewportSize({ width, height: 900 })
    assert.ok(await page.evaluate(() => document.body.scrollWidth <= innerWidth &&
      [...document.querySelectorAll('.sample')].every(card => card.getBoundingClientRect().width <= card.parentElement.clientWidth + 1)),
    'Overflow at ' + width)
  }
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.reload()
  await page.waitForTimeout(300)
  assert.equal(await count(), 0)
  assert.deepEqual(errors, [])
  console.log('Pause, wake, replay, rate controls, filtering, layout and reduced motion OK')
} finally {
  await browser.close()
}
