import { expect, test } from '@playwright/test'
import sharp from 'sharp'

const fixtureUrl = '/tests/fixtures/rc7-harness.html'

function preferences(scheme = 'dark') {
  return {
    version: 2,
    enabled: true,
    scheme,
    sessionFlowStyle: 'flow',
      texture: 'full',
    glass: 'standard',
    motion: 'reduced',
    density: 'tactical',
    panelOpen: true,
  }
}

async function enable(page, scheme = 'dark') {
  await page.goto(fixtureUrl)
  await page.evaluate(value => localStorage.setItem('dsh.ui.prts.v1', JSON.stringify(value)), preferences(scheme))
  await page.reload()
  await page.waitForFunction(() => document.documentElement.hasAttribute('data-dsh-prts'))
  const activeScheme = await page.locator('html').getAttribute('data-prts-scheme')
  if (activeScheme !== scheme) {
    await page.locator('[data-prts-scheme-toggle]').click()
    await expect(page.locator('html')).toHaveAttribute('data-prts-scheme', scheme)
  }
  await expect(page.locator('[data-prts-facility-face][data-prts-facility-vector]')).toHaveCount(2)
  await expect(page.locator('[data-prts-facility-spine][data-prts-facility-vector]')).toHaveCount(2)
}

for (const scheme of ['dark', 'light']) {
  test(`@facility-vector keeps workspace silhouettes bottom-aligned across compact height changes in ${scheme} mode`, async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 })
    await enable(page, scheme)
    await page.mouse.move(900, 100)
    await page.addStyleTag({ content: `
      html[data-dsh-prts] [data-prts-workspace-row] [data-prts-facility-layer="surface"] { fill: #000; }
      html[data-dsh-prts] [data-prts-workspace-row] [data-prts-facility-layer="outline"] { stroke: none; }
      html[data-dsh-prts] [data-prts-facility-silhouette] { fill: #fff; opacity: 1; }
      html[data-dsh-prts] [data-prts-silhouette-layer="near"] { opacity: 1; }
      html[data-dsh-prts] [data-prts-silhouette-layer="far"] { opacity: 0; }
    ` })
    const row = page.locator('[data-prts-workspace-row]')
    const face = row.locator('[data-prts-facility-face]')
    await expect(face.locator('[data-prts-silhouette-layer="near"]')).toHaveCSS('opacity', '1')
    for (const viewportHeight of [820, 600, 821, 900, 820, 900]) {
      const height = viewportHeight <= 820 ? 32 : 36
      await page.setViewportSize({ width: 1440, height: viewportHeight })
      await expect(row).toHaveCSS('height', `${height}px`)
      await expect.poll(() => face.evaluate(node => node.querySelector('svg').viewBox.baseVal.height)).toBe(height)
      const image = await sharp(await face.screenshot()).ensureAlpha().raw().toBuffer({ resolveWithObject: true })
      const offset = ((height - 3) * image.info.width + 20) * image.info.channels
      expect([...image.data.subarray(offset, offset + 3)]).toEqual([255, 255, 255])
      const geometry = await face.evaluate(node => {
        const svg = node.querySelector('svg')
        const scene = svg.querySelector('[data-prts-facility-silhouette]')
        const outline = svg.querySelector('[data-prts-facility-layer="outline"]')
        const clip = svg.querySelector('[data-prts-facility-clip]')
        const relative = svg.getCTM().inverse().multiply(scene.getCTM())
        return {
          clip: clip.getAttribute('d'), outline: outline.getAttribute('d'),
          transform: [relative.a, relative.b, relative.c, relative.d, relative.e, relative.f],
        }
      })
      expect(geometry.clip).toBe(geometry.outline)
      expect(geometry.transform).toEqual([1, 0, 0, 1, 0, 0])
    }
  })
}

test('@facility-vector only paints missing vector fallbacks and one drag insertion edge', async ({ page }) => {
  await enable(page)
  await page.addStyleTag({ content: '.fixture_dropBefore::before { content: ""; }' })
  const result = await page.locator('[data-prts-session-row]').evaluate(row => {
    const face = row.querySelector('[data-prts-facility-face]')
    const state = () => [
      getComputedStyle(row, '::before').content,
      getComputedStyle(face, '::after').content,
      getComputedStyle(row, '::after').content,
    ]
    const ready = state()
    row.removeAttribute('data-prts-spine-vector')
    const missingSpine = state()
    row.setAttribute('data-prts-spine-vector', '')
    face.removeAttribute('data-prts-facility-vector')
    const missingFace = state()
    face.setAttribute('data-prts-facility-vector', '')
    row.classList.add('fixture_dropBefore')
    return { ready, missingSpine, missingFace, inserting: state() }
  })
  expect(result).toEqual({
    ready: ['none', 'none', 'none'],
    missingSpine: ['""', 'none', 'none'],
    missingFace: ['none', '""', 'none'],
    inserting: ['none', 'none', '""'],
  })
})

test('@facility-vector keeps one closed path through native sidebar width changes', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await enable(page)
  const frame = page.locator('[data-prts-region="frame"]')
  const face = page.locator('[data-prts-workspace-row] [data-prts-facility-face]')

  for (const width of [344, 280, 148]) {
    await frame.evaluate((node, next) => { node.style.gridTemplateColumns = `${next}px minmax(0px, 1fr) 0px` }, width)
    await expect.poll(() => frame.evaluate(node => getComputedStyle(node).gridTemplateColumns.split(' ')[0])).toBe(`${width}px`)
    await expect.poll(() => frame.evaluate(node => node.style.getPropertyValue('--prts-native-sessions-column'))).toBe('')
    await expect(face).toHaveAttribute('data-prts-facility-vector', '')
    const geometry = await face.evaluate(node => {
      const paths = Array.from(node.querySelectorAll('[data-prts-facility-layer]')).map(path => path.getAttribute('d'))
      return {
        viewBox: node.querySelector('[data-prts-facility-svg]').getAttribute('viewBox'),
        paths,
        clip: getComputedStyle(node).clipPath,
        fallback: getComputedStyle(node, '::after').content,
      }
    })
    expect(geometry.viewBox.startsWith('0 0 ')).toBe(true)
    expect(geometry.paths).toHaveLength(3)
    expect(new Set(geometry.paths).size).toBe(1)
    expect(geometry.paths[0].startsWith('M ')).toBe(true)
    expect(geometry.paths[0].endsWith(' Z')).toBe(true)
    expect(geometry.clip).toBe('none')
    expect(geometry.fallback).toBe('none')
  }

  // Restore the reference card width before the independent status/visual checks.
  await frame.evaluate(node => { node.style.gridTemplateColumns = '287px minmax(0px, 1fr) 0px' })

  const row = page.locator('[data-prts-workspace-row]')
  const nearLayer = row.locator('[data-prts-silhouette-layer="near"]')
  await expect(row.locator('[data-prts-row-projection]')).toHaveCount(0)
  await expect(row.locator('[data-prts-silhouette-layer]')).toHaveCount(2)
  await expect(nearLayer).toHaveCSS('animation-name', 'none')
  await expect(row.locator('[data-prts-silhouette-layer="far"]')).toHaveCSS('animation-duration', '22.4s')

  await page.locator('html').evaluate(node => { node.dataset.prtsMotion = 'full' })
  await expect(nearLayer).toHaveCSS('animation-duration', '6.4s')
  const offset = () => nearLayer.evaluate(node => new DOMMatrix(getComputedStyle(node).transform).e)
  let last = 0
  for (let i = 0; i < 2; i++) {
    await row.hover()
    await expect(nearLayer).toHaveCSS('animation-name', 'prts-silhouette-drift')
    await expect.poll(offset).toBeLessThan(last - 6)
    const moving = await offset()
    await page.mouse.move(900, 500)
    await expect(nearLayer).toHaveCSS('animation-name', 'none')
    await expect(nearLayer).toHaveCSS('will-change', 'auto')
    await expect.poll(offset).toBeLessThanOrEqual(moving)
    last = await offset()
    await page.waitForTimeout(120)
    expect(await offset()).toBe(last)
  }
  await row.hover()
  const buttons = page.locator('[data-prts-workspace-actions] button')
  await expect(buttons).toHaveCount(2)
  await expect(buttons.first()).toHaveAttribute('data-prts-facility-vector', '')
  await expect(buttons.first()).toHaveCSS('clip-path', 'none')
  await expect(buttons.first()).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)')

  const session = page.locator('[data-prts-session-row]')
  const sessionFace = session.locator('[data-prts-facility-face]')
  const statusUnderlay = session.locator('[data-prts-session-status-underlay]')
  const idleIndicator = session.locator('[data-prts-session-idle-indicator]')
  const pickup = session.locator('[data-prts-session-pickup]')
  const pickupBars = session.locator('[data-prts-session-pickup-bar]')
  const pickupBar = pickupBars.nth(5)
  const lifeline = session.locator('[data-prts-session-lifeline]')
  const lifelineFilaments = session.locator('[data-prts-session-lifeline-filament]')
  const lifelineFilament = session.locator('[data-prts-session-lifeline-filament="core"] [data-prts-session-lifeline-layer="body"]')
  await expect(sessionFace).toHaveAttribute('data-prts-facility-texture', 'pickup')
  await expect(session).toHaveAttribute('data-prts-session-state', 'ongoing')
  await expect(statusUnderlay).toHaveAttribute('transform', 'translate(3 2)')
  await expect(statusUnderlay).toHaveAttribute('d', /^M 1\.5 0\.5 L /)
  await expect(statusUnderlay).toHaveCSS('fill', 'rgb(92, 205, 219)')
  await expect(statusUnderlay).toHaveCSS('opacity', '1')
  await expect(idleIndicator).toHaveCSS('opacity', '0')
  await expect(statusUnderlay).toHaveCSS('animation-name', 'none')
  await expect(page.locator('[data-prts-session-summary-trigger="ongoing"] [data-prts-session-summary-count]')).toHaveText('1')
  await page.locator('[data-prts-session-summary-trigger="ongoing"]').hover()
  await expect(page.locator('[data-prts-session-summary-popover="ongoing"]')).toBeVisible()
  await expect(page.locator('[data-prts-session-summary-item="fixture-session"]')).toContainText('P.R.T.S. 皮肤验收')
  await expect(page.locator('[data-prts-session-summary-item="fixture-session"] [data-prts-session-summary-signal]')).toHaveCSS('color', 'rgb(92, 205, 219)')
  await expect(session.locator('[data-prts-row-projection]')).toHaveCount(0)
  await expect(pickupBars).toHaveCount(11)
  await expect(pickup).toHaveCSS('opacity', '0')
  await expect(pickupBar).toHaveCSS('animation-name', 'none')
  await expect(lifeline).toHaveCSS('opacity', '0.98')
  await expect(lifelineFilaments).toHaveCount(3)
  await expect(session.locator('[data-prts-session-lifeline-layer]')).toHaveCount(9)
  await expect(lifelineFilament).toHaveAttribute('d', /^M /)
  await expect(lifeline).toHaveAttribute('data-prts-lifeline-baseline', /.+/)
  await expect(session.locator('[data-prts-session-lifeline-mask]')).toHaveCount(0)
  await expect(lifelineFilament).toHaveCSS('animation-name', 'none')
  await expect(session.locator('[data-prts-row-title]')).toHaveCSS('font-weight', '700')
  await expect(session.locator('[data-prts-session-time]')).toHaveCSS('opacity', '0')
  await expect(session.locator('[data-prts-facility-spine]')).toHaveCSS('transform', 'matrix(0.25, 0, 0, 1, 0, 0)')
  const runningPath = await lifelineFilament.getAttribute('d')
  await expect.poll(() => lifelineFilament.getAttribute('d')).not.toBe(runningPath)

  await page.mouse.move(1200, 800) // Leave the status popover before targeting the row beneath it.
  await session.hover()
  await expect(pickup).toHaveCSS('opacity', '0.58')
  await expect(session.locator('[data-prts-session-time]')).toHaveCSS('opacity', '0')
  await expect(pickupBar).toHaveCSS('animation-name', 'prts-session-pickup-sample')
  await expect(lifeline).toHaveCSS('opacity', '0')
  await expect.poll(async () => {
    const path = await lifelineFilament.getAttribute('d')
    const values = path.match(/-?\d+(?:\.\d+)?/g).map(Number)
    const yCoordinates = values.filter((_value, index) => index % 2 === 1)
    return new Set(yCoordinates).size
  }).toBe(1)
  const hoveredPath = await lifelineFilament.getAttribute('d')
  await page.waitForTimeout(140)
  expect(await lifelineFilament.getAttribute('d')).toBe(hoveredPath)

  await page.mouse.move(900, 500)
  await expect(pickup).toHaveCSS('opacity', '0')
  await expect(pickupBar).toHaveCSS('animation-name', 'none')
  await expect(lifeline).toHaveCSS('opacity', '0.98')
  await expect.poll(() => lifelineFilament.getAttribute('d')).not.toBe(hoveredPath)

  await session.evaluate(node => node.setAttribute('aria-selected', 'false'))
  await expect(lifeline).toHaveCSS('opacity', '0')
  await expect(lifelineFilament).toHaveCSS('animation-name', 'none')
  await session.evaluate(node => node.setAttribute('aria-selected', 'true'))
  await expect(lifeline).toHaveCSS('opacity', '0.98')

  await page.locator('html').evaluate(node => { node.dataset.prtsMotion = 'reduced' })
  await expect(statusUnderlay).toHaveCSS('animation-name', 'none')
  await session.hover()
  await expect(pickup).toHaveCSS('opacity', '0.58')
  await expect(pickupBar).toHaveCSS('animation-name', 'none')
  await expect(lifelineFilament).toHaveCSS('animation-name', 'none')
  const reducedPath = await lifelineFilament.getAttribute('d')
  await page.waitForTimeout(140)
  expect(await lifelineFilament.getAttribute('d')).toBe(reducedPath)

  const surface = sessionFace.locator('[data-prts-facility-layer="surface"]')
  const sign = session.locator('[data-state="ongoing"]')
  const signaledPath = await surface.getAttribute('d')
  await sign.evaluate(node => node.removeAttribute('data-state'))
  await expect(session).not.toHaveAttribute('data-prts-session-state')
  await expect(sessionFace.locator('[data-prts-facility-svg]')).toHaveAttribute('data-prts-session-notch', '')
  await expect(statusUnderlay).toHaveCSS('opacity', '0')
  await expect(idleIndicator).toHaveCSS('opacity', '1')
  await expect(idleIndicator).toHaveCSS('fill', 'rgb(104, 116, 122)')
  await expect.poll(() => surface.getAttribute('d')).toBe(signaledPath)
  await expect(surface).toHaveAttribute('d', /81 0\.5 L 87\.75 5 L 124\.25 5 L 131 0\.5/)
  await expect(session).toHaveScreenshot('session-idle-indicator-dark.png')

})

test('@facility-vector keeps the status overview and hover list inside the workspace rail', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await enable(page)
  await page.evaluate(() => {
    window.__PRTS_FIXTURE_RUNTIME__.sessionList.set({
      current: 'fixture-session',
      ids: ['fixture-session', 'fixture-done'],
      byId: {
        'fixture-session': {
          id: 'fixture-session',
          displayTitle: 'P.R.T.S. 皮肤验收',
          running: true,
        },
        'fixture-done': {
          id: 'fixture-done',
          displayTitle: '凹槽状态信号验收',
          completed: true,
        },
      },
      jobsBySession: {
        'fixture-session': [{ id: 'fixture-job', status: 'running' }],
      },
    })
  })

  const section = page.locator('[data-slot="sidebar.workspaces"]')
  const done = page.locator('[data-prts-session-summary-trigger="done"]')
  await expect(done.locator('[data-prts-session-summary-count]')).toHaveText('1')
  await done.hover()
  const popover = page.locator('[data-prts-session-summary-popover="done"]')
  await expect(popover).toBeVisible()
  const doneSignal = page.locator('[data-prts-session-summary-item="fixture-done"] [data-prts-session-summary-signal]')
  await expect(doneSignal).toHaveCSS('color', await done.evaluate(node => getComputedStyle(node).color))
  await done.click()
  await page.mouse.move(900, 500)
  await expect(popover).toBeHidden()
  await page.keyboard.press('Shift+Tab')
  const ongoingPopover = page.locator('[data-prts-session-summary-popover="ongoing"]')
  await expect(ongoingPopover).toBeVisible()
  await page.keyboard.press('Tab')
  await expect(ongoingPopover).toBeVisible()
  await page.evaluate(() => document.activeElement?.blur())
  await expect(ongoingPopover).toBeHidden()
  await done.hover()
  await expect(popover).toBeVisible()
  const bounds = await Promise.all([
    page.locator('[data-prts-region="sessions"]').boundingBox(),
    popover.boundingBox(),
  ])
  expect(bounds[1].x).toBeGreaterThanOrEqual(bounds[0].x)
  expect(bounds[1].x + bounds[1].width).toBeLessThanOrEqual(bounds[0].x + bounds[0].width)
  const triggerBox = await done.boundingBox()
  const item = page.locator('[data-prts-session-summary-item="fixture-done"]')
  const itemBox = await item.boundingBox()
  const hoverX = triggerBox.x + triggerBox.width / 2
  await page.mouse.move(hoverX, triggerBox.y + triggerBox.height + 2)
  await page.waitForTimeout(200)
  await expect(popover).toBeVisible()
  await page.mouse.move(hoverX, bounds[1].y + 3)
  await page.waitForTimeout(200)
  await expect(popover).toBeVisible()
  await page.mouse.move(itemBox.x + itemBox.width / 2, itemBox.y + itemBox.height / 2)
  await page.waitForTimeout(200)
  await expect(item).toBeVisible()
  await page.mouse.click(itemBox.x + itemBox.width / 2, itemBox.y + itemBox.height / 2)
  await expect.poll(() => page.evaluate(() => window.__PRTS_FIXTURE_RUNTIME__.openedSessionIds)).toEqual(['fixture-done'])
  await page.mouse.move(900, 500)
  await expect(popover).toBeHidden()
  await done.hover()
  await expect(popover).toHaveCSS('opacity', '1')
  await expect(section).toHaveScreenshot('session-status-overview-dark.png')
})

test('@facility-vector includes sessions waiting for an answer in the status overview', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await enable(page)
  await page.evaluate(() => {
    const runtime = window.__PRTS_FIXTURE_RUNTIME__
    runtime.sessionList.set({
      ids: ['fixture-session', 'fixture-question'],
      byId: {
        'fixture-session': { id: 'fixture-session', displayTitle: '后台执行', running: true },
        'fixture-question': { id: 'fixture-question', displayTitle: '请选择下一步', running: true },
      },
    })
    runtime.sessionStatus.set(new Map([
      ['fixture-session', { running: true }],
      ['fixture-question', { running: true, pendingInteraction: { kind: 'question' } }],
    ]))
  })

  const warning = page.locator('[data-prts-session-summary-trigger="warning"]')
  await expect(warning.locator('[data-prts-session-summary-count]')).toHaveText('1')
  await expect(page.locator('[data-prts-session-summary-trigger="ongoing"] [data-prts-session-summary-count]')).toHaveText('1')
  await warning.hover()
  const popover = page.locator('[data-prts-session-summary-popover="warning"]')
  await expect(popover).toBeVisible()
  const item = popover.locator('[data-prts-session-summary-item="fixture-question"]')
  await expect(item).toHaveAttribute('aria-label', '请选择下一步，待回答')
  const [railBox, popoverBox] = await Promise.all([
    page.locator('[data-prts-region="sessions"]').boundingBox(),
    popover.boundingBox(),
  ])
  expect(popoverBox.x).toBeGreaterThanOrEqual(railBox.x)
  expect(popoverBox.x + popoverBox.width).toBeLessThanOrEqual(railBox.x + railBox.width)
  await item.click()
  await expect.poll(() => page.evaluate(() => window.__PRTS_FIXTURE_RUNTIME__.openedSessionIds)).toEqual(['fixture-question'])
})

test('@facility-vector keeps a pending session title aligned with idle rows', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await enable(page)
  const row = page.locator('[data-prts-session-row]')
  await row.evaluate(node => {
    const oldStatus = node.querySelector(':scope > [data-state]')
    const slot = document.createElement('span')
    slot.setAttribute('data-test-pending-slot', '')
    slot.style.width = '16px'
    slot.style.display = 'flex'
    oldStatus.replaceWith(slot)
    node.querySelector('.sessionTime').setAttribute('aria-hidden', 'true')
  })
  const idleTitleX = (await row.locator('[data-prts-row-title]').boundingBox()).x
  await row.evaluate(node => {
    const slot = node.querySelector('[data-test-pending-slot]')
    slot.style.paddingLeft = '8px'
    slot.innerHTML = '<span data-state="warning" aria-hidden="true">!</span><span>Waiting for answer</span>'
  })

  await expect(row).toHaveAttribute('data-prts-session-state', 'warning')
  await expect(row.locator('.sessionTime')).toHaveAttribute('data-prts-session-time', '')
  await expect(row.locator('[data-test-pending-slot]')).not.toHaveAttribute('data-prts-session-time', '')
  await expect.poll(async () => (await row.locator('[data-prts-row-title]').boundingBox()).x).toBe(idleTitleX)
})

test('@facility-vector keeps the native pinned marker inside the session face', async ({ page }) => {
  await enable(page)
  const row = page.locator('[data-prts-session-row]')
  await row.evaluate(node => {
    node.setAttribute('aria-selected', 'false')
    const pin = document.createElement('span')
    pin.className = 'fixture_pinIndicator'
    pin.setAttribute('aria-label', 'Pinned')
    pin.style.cssText = 'display:flex;flex:0 0 16px;width:16px;height:16px'
    node.insertBefore(pin, node.querySelector('[data-prts-session-actions]'))
  })

  const geometry = await row.evaluate(node => {
    const box = selector => node.querySelector(selector).getBoundingClientRect()
    const face = box('[data-prts-facility-face]')
    const title = box('[data-prts-row-title]')
    const time = box('[data-prts-session-time]')
    const pin = box('[aria-label="Pinned"]')
    return { faceRight: face.right, titleRight: title.right, timeLeft: time.left, timeRight: time.right, pinLeft: pin.left, pinRight: pin.right }
  })
  expect(geometry.pinRight).toBeLessThanOrEqual(geometry.faceRight - 4)
  expect(geometry.pinLeft).toBeGreaterThanOrEqual(geometry.timeRight + 8)
  expect(geometry.timeLeft).toBeGreaterThanOrEqual(geometry.titleRight)
})

for (const scheme of ['dark', 'light']) {
  for (const dpr of [1, 2]) {
    test(`@facility-vector has continuous facility strokes at DPR ${dpr} in ${scheme} mode`, async ({ browser }) => {
      const context = await browser.newContext({
        viewport: { width: 1440, height: 900 },
        deviceScaleFactor: dpr,
        reducedMotion: 'reduce',
      })
      const page = await context.newPage()
      await enable(page, scheme)
      await page.locator('[data-prts-workspace-row]').hover()
      const nearLayer = page.locator('[data-prts-workspace-row] [data-prts-silhouette-layer="near"]')
      await expect(nearLayer).toHaveCSS('animation-name', 'none')
      await expect(nearLayer).toHaveCSS('fill', scheme === 'light' ? 'rgb(63, 77, 86)' : 'rgb(243, 246, 247)')
      await expect(nearLayer).toHaveCSS('opacity', scheme === 'light' ? '0.5' : '0.52')
      await expect(page.locator('[data-prts-workspace-actions] button').first()).toHaveAttribute('data-prts-facility-vector', '')
      await expect(page.locator('[role="tree"][aria-label="Sessions"]')).toHaveScreenshot(`facility-vector-${scheme}-dpr${dpr}.png`)
      await context.close()
    })
  }
}

test('@facility-vector keeps notch dimensions fixed during continuous sidebar resizing before paint',async({page})=>{
  await enable(page)
  const errors=[]
  page.on('pageerror',error=>errors.push(error.message))
  const samples=await page.evaluate(async()=>{
    const frame=document.querySelector('[data-prts-region="frame"]')
    const faces=[...document.querySelectorAll('[data-prts-facility-face][data-prts-facility-vector]')]
    const samples=[]
    // Registered after the theme observer: inspect the geometry in the same pre-paint phase.
    const observer=new ResizeObserver(entries=>{
      for(const {target} of entries){
        const svg=target.querySelector('[data-prts-facility-svg]')
        if(!svg?.hasAttribute('data-prts-top-notch'))continue
        const path=svg.querySelector('[data-prts-facility-layer="outline"]')
        const points=path.getAttribute('d').match(/-?\d+(?:\.\d+)?/g).map(Number),matrix=svg.getScreenCTM()
        samples.push({opening:(points[8]-points[2])*matrix.a,depth:(points[5]-points[3])*matrix.d,expectedDepth:svg.hasAttribute('data-prts-session-notch')?4.5:10/3})
      }
    })
    faces.forEach(face=>observer.observe(face))
    for(let i=0;i<32;i++){
      await new Promise(requestAnimationFrame)
      const width=i<16?360-i*9:225+(i-16)*9
      frame.style.gridTemplateColumns=`${width}px minmax(0,1fr) 0px`
    }
    await new Promise(requestAnimationFrame)
    await new Promise(requestAnimationFrame)
    observer.disconnect()
    return samples
  })
  expect(samples.length).toBeGreaterThan(30)
  for(const sample of samples){
    expect(sample.opening).toBeCloseTo(50,1)
    expect(sample.depth).toBeCloseTo(sample.expectedDepth,1)
  }
  expect(errors).toEqual([])
})


test('@facility-vector running SVG markers restore native children when the status changes', async ({ page }) => {
  await enable(page)
  await page.evaluate(() => {
    const row = document.querySelector('[data-prts-session-row]')
    const spinner = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
    spinner.setAttribute('data-state', 'ongoing')
    spinner.innerHTML = '<circle data-fixture-native-running cx="12" cy="12" r="8"></circle>'
    row.querySelector('[data-state]').replaceWith(spinner)
  })
  const spinner = page.locator('[data-prts-session-row] svg[data-state]')
  const native = spinner.locator('[data-fixture-native-running]')
  await expect(spinner).toHaveAttribute('data-prts-running-surface', '')
  await expect(spinner.locator('[data-prts-running-marker]')).toHaveCount(1)
  await expect(native).toHaveCSS('display', 'none')
  await expect(spinner).toHaveCSS('animation-name', 'none')
  await expect(spinner.locator('[data-prts-running-orbit]')).toHaveCSS('mask-image', /data:image\/webp/)
  await spinner.evaluate(node => node.setAttribute('data-state', 'done'))
  await expect(spinner).not.toHaveAttribute('data-prts-running-surface')
  await expect(spinner.locator('[data-prts-running-marker]')).toHaveCount(0)
  await expect(native).not.toHaveCSS('display', 'none')
  await spinner.evaluate(node => node.setAttribute('data-state', 'ongoing'))
  await expect(spinner).toHaveAttribute('data-prts-running-surface', '')
  await expect(spinner.locator('[data-prts-running-marker]')).toHaveCount(1)
  await expect(native).toHaveCSS('display', 'none')
})
