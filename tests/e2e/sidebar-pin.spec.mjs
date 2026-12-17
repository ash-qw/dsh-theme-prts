import { expect, test } from '@playwright/test'
import sharp from 'sharp'

const webp = /data:image\/webp;base64,/
const illustratedPins = {
  chixiao: '陈 · 赤霄',
  amiya: '阿米娅 · 于万千宇宙之中',
  skadi: '斯卡蒂 · 深海',
}

for (const structure of ['legacy', 'nested', 'touch']) {
  test.describe(`session pin indicator (${structure})`, () => {
    test.use({ hasTouch: structure === 'touch' })
    for (const scheme of ['dark', 'light']) for (const width of [287, 148]) {
      test(`keeps the pin on the card at rest, on hover and with the menu open (${scheme}, ${width})`, async ({ page }) => {
        const errors = []
        page.on('pageerror', error => errors.push(error.message))
        await page.emulateMedia({ reducedMotion: 'reduce' })
        const height = { legacy: 36, nested: 48, touch: 32 }[structure]
        await page.addInitScript(height => localStorage.setItem('dsh.ui.prts.v1', JSON.stringify({
          version: 12, enabled: true, motion: 'reduced', bootAnimation: false,
          cardHeightMode: height === 36 ? 'auto' : 'custom', sessionCardHeight: height,
        })), height)
        await page.route('**/tests/fixtures/rc7-harness.html', async route => {
          const response = await route.fetch()
          const indicator = '<span class="fixture_pinIndicator" role="img" aria-label="已置顶" title="已置顶"><svg viewBox="0 0 16 16" width="12" height="12"><path d="M5 1h6l-1 5 3 3H9v6H7V9H3l3-3z" fill="currentColor"/></svg></span>'
          let body = await response.text()
          body = body.replace('<span class="sessionTime">刚刚</span>', structure === 'legacy'
            ? `<span class="sessionTime">刚刚</span>${indicator}`
            : `<span class="fixture_rowResting"><span class="fixture_time fixture_timestamp">刚刚</span><span data-slot="sidebar.session.row.trailing" style="display:contents"></span>${indicator}</span>`)
          if (structure !== 'legacy') {
            body = body.replace('<span><button type="button" aria-label="Session row actions">…</button></span>', '<button type="button" data-context-menu-trigger aria-label="Session row actions">…</button><span><div data-slot="sidebar.workspaces.session.row.action"><button type="button" class="fixture_pinnedAction">Unpin</button></div></span>')
          }
          body = body.replace('</head>', `<style>
            .fixture_rowResting { display:inline-flex; flex:0 0 auto; align-items:center; gap:6px; }
            .fixture_pinIndicator { display:inline-flex; flex:0 0 16px; width:16px; height:20px; align-items:center; justify-content:center; margin-left:6px; }
            .fixture_rowResting .fixture_pinIndicator { margin-left:0; }
            .sessionRow:is(:hover, .menuOpen) .fixture_rowResting { display:none; }
            @media (hover:none) {
              .sessionRow .rowActions { display:inline-flex; }
              .sessionRow .fixture_timestamp, .sessionRow:has(.fixture_pinnedAction) .fixture_pinIndicator { display:none; }
            }
          </style></head>`)
          await route.fulfill({ response, body })
        })
        await page.goto('/tests/fixtures/rc7-harness.html')
        await expect(page.locator('html')).toHaveAttribute('data-dsh-prts', '')
        if (await page.locator('html').getAttribute('data-prts-scheme') !== scheme) {
          await page.locator('[data-prts-scheme-toggle]').click()
        }
        await expect(page.locator('html')).toHaveAttribute('data-prts-scheme', scheme)
        await page.locator('[data-prts-region="frame"]').evaluate((node, width) => {
          node.style.gridTemplateColumns = `${width}px minmax(0px, 1fr) 0px`
        }, width)
        const row = page.locator('[data-prts-session-row]')
        const pin = row.locator('[data-prts-session-pin]')
        const menu = row.locator('[data-prts-session-menu]')
        await expect(page.locator('html')).toHaveAttribute('data-prts-session-pin-style', 'chixiao')
        await expect(row).toHaveCSS('height', `${height}px`)
        await expect(pin).toHaveCount(1)
        await expect(pin).toHaveAccessibleName('已置顶')
        await expect(pin).toHaveAttribute('title', '已置顶')
        await expect(pin.locator('> svg')).toHaveCSS('display', 'none')
        // Reduced motion must move the pin and card together even on the first hover frame.
        const face = row.locator('[data-prts-facility-face]')
        const pinSlot = row.locator(':scope > :is([data-prts-session-resting], [data-prts-session-pin])')
        await expect(pinSlot).toHaveCSS('transition-duration', await face.evaluate(node => getComputedStyle(node).transitionDuration))
        let pinInset
        for (const current of [false, true]) for (const state of ['idle', 'hover', 'menu']) {
          await row.evaluate((node, { current, state }) => {
            node.setAttribute('aria-selected', String(current))
            node.classList.toggle('menuOpen', state === 'menu')
          }, { current, state })
          if (state === 'hover') await row.hover()
          else await page.mouse.move(1100, 800)
          if (state === 'menu') {
            await expect(row).toHaveAttribute('data-prts-row-menu-open', '')
            await expect(menu).toBeVisible()
          }
          await expect(pin).toBeVisible()
          await expect(pin).toHaveCSS('background-image', webp)
          await expect.poll(() => pin.evaluate(node => {
            for (let ancestor = node; ancestor; ancestor = ancestor.parentElement) {
              if (Number(getComputedStyle(ancestor).opacity) === 0) return false
            }
            return true
          })).toBe(true)
          const bounds = await row.evaluate(node => {
            const box = selector => node.querySelector(selector).getBoundingClientRect().toJSON()
            const pin = node.querySelector('[data-prts-session-pin]')
            const blade = getComputedStyle(pin, '::after')
            const contact = getComputedStyle(pin)
            const menu = node.querySelector('[data-prts-session-menu]')
            const rect = menu.getBoundingClientRect()
            return {
              pin: box('[data-prts-session-pin]'), face: box('[data-prts-facility-face]'),
              title: box('[data-prts-row-title]'), menu: rect.toJSON(),
              bladeWidth: parseFloat(blade.width), pivot: parseFloat(blade.transformOrigin),
              marginBottom: parseFloat(blade.marginBottom), translate: blade.translate,
              bottom: parseFloat(blade.bottom), shadowWidth: parseFloat(contact.backgroundSize),
              shadowY: parseFloat(contact.backgroundPositionY),
              menuReachable: !rect.width || menu.contains(document.elementFromPoint(rect.left + 3, rect.top + 4)),
            }
          })
          pinInset ??= bounds.face.right - bounds.pin.right
          expect(bounds.face.right - bounds.pin.right).toBeCloseTo(pinInset, 1)
          expect(bounds.pin.left).toBeGreaterThanOrEqual(bounds.face.left - 0.5)
          expect(bounds.pin.right).toBeLessThanOrEqual(bounds.face.right - 3.5)
          expect(bounds.pin.top).toBeGreaterThanOrEqual(bounds.face.top - 0.5)
          expect(bounds.pin.bottom).toBeLessThanOrEqual(bounds.face.bottom + 0.5)
          expect(bounds.title.width).toBeGreaterThan(0)
          expect(bounds.title.right).toBeLessThanOrEqual(bounds.pin.left + 0.5)
          if (bounds.menu.width) expect(bounds.pin.right).toBeLessThan(bounds.menu.left)
          expect(bounds.menuReachable).toBe(true)
          // A 14px native pin ends 17.85px inside the face and 5.425px below its midline.
          expect(bounds.face.right - bounds.pin.left - bounds.pivot).toBeCloseTo(17.85, 1)
          expect(bounds.pin.bottom - bounds.bottom - bounds.face.top).toBeCloseTo(height / 2 + 5.425, 1)
          expect(bounds.bladeWidth).toBe(width === 148 ? 22 : Math.min(42, height + 2))
          expect(bounds.translate).toBe('none')
          expect(bounds.marginBottom).toBeCloseTo(-bounds.bladeWidth * .1, 1)
          expect(bounds.shadowWidth).toBe(bounds.bladeWidth)
          expect(bounds.shadowY + height * .7).toBeCloseTo(height - bounds.bottom, 1)
        }
        await row.evaluate(node => node.querySelector('[data-prts-session-pin]').remove())
        await expect(pin).toHaveCount(0)
        expect(errors).toEqual([])
      })
    }
  })
}

test('retired pins default to Chi Xiao, share the picker artwork and support the native fallback', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 780 })
  await page.addInitScript(() => {
    if (!localStorage.getItem('prtsFixtureNativeConfig')) {
      localStorage.setItem('prtsFixtureNativeConfig', JSON.stringify({
        revision: 1, value: {
          enabled: true, bootAnimation: false, motion: 'reduced', preferencesInitialized: true,
          sessionPinStyle: 'theresa', cardHeightMode: 'custom', sessionCardHeight: 40,
        },
      }))
    }
  })
  await page.goto('/tests/fixtures/rc7-harness.html?native-forms')
  const root = page.locator('html')
  const row = page.locator('[data-prts-session-row]').first()
  const pin = row.locator('[data-prts-session-pin]')
  const icon = pin.locator('> svg')
  const addPin = () => row.locator('.sessionTime').evaluate(time => time.insertAdjacentHTML('afterend',
    '<span role="img" aria-label="Pinned"><svg width="14" height="14"><circle cx="7" cy="7" r="6"/></svg></span>'))
  await addPin()
  await expect(root).toHaveAttribute('data-prts-session-pin-style', 'chixiao')
  await expect(row).toHaveCSS('height', '40px')
  await expect(row).toHaveCSS('margin-bottom', '5px')
  await expect(pin).toHaveAccessibleName('Pinned')
  await expect(pin).toHaveCSS('background-image', webp)
  await expect(icon).toHaveCSS('display', 'none')

  const initialContact = await pin.evaluate(node => getComputedStyle(node).backgroundImage)
  await page.locator('[data-prts-scheme-toggle]').click()
  await expect(pin).not.toHaveCSS('background-image', initialContact)
  await expect(pin).toHaveCSS('background-image', webp)
  const otherContact = await pin.evaluate(node => getComputedStyle(node).backgroundImage)
  await page.locator('[data-prts-scheme-toggle]').click()
  await expect(pin).toHaveCSS('background-image', initialContact)

  await page.locator('[data-prts-rail-brand]').click()
  await page.locator('#prts-tab-flow').click()
  const picker = page.getByRole('group', { name: '会话置顶标记', exact: true })
  const button = style => picker.locator(`button[data-prts-setting-value="${style}"]`)
  const styles = Object.keys(illustratedPins)
  const choices = picker.getByRole('button')
  await expect(choices).toHaveCount(styles.length + 1)
  expect(await choices.evaluateAll(items => new Set(items.map(item => item.offsetTop)).size)).toBe(1)
  await expect(button('chixiao')).toHaveAttribute('aria-pressed', 'true')
  const artwork = node => ({
    contact: getComputedStyle(node).backgroundImage,
    back: getComputedStyle(node, '::before').backgroundImage,
    illustration: getComputedStyle(node, '::after').backgroundImage,
    clip: getComputedStyle(node, '::after').clipPath,
  })
  const samples = {}
  const savedStyle = () => page.evaluate(() => window.__PRTS_FIXTURE_RUNTIME__.nativeConfigForm.getSnapshot().value.sessionPinStyle)
  for (const style of ['native', ...styles]) {
    const choice = button(style)
    const sample = choice.locator('[data-prts-pin-sample]')
    samples[style] = await sample.evaluate(artwork)
    if (style === 'native') {
      expect(samples.native).toMatchObject({ contact: 'none', back: 'none', illustration: 'none' })
      await expect(sample.locator('> svg')).toBeVisible()
    } else {
      const { contact, back, illustration, clip } = samples[style]
      expect(contact).toBe(initialContact)
      expect(back).toBe('none')
      expect(clip).toMatch(/^inset\(/)
      expect(illustration).toMatch(/data:image\/svg\+xml;base64,/)
      expect(contact).toMatch(webp)
      for (const layer of [illustration, contact]) {
        await page.evaluate(async layer => {
          const image = new Image()
          image.src = layer.match(/url\("([^"]+)"\)/)[1]
          await image.decode()
        }, layer)
      }
    }
    await choice.click()
    await expect(choice).toHaveAttribute('aria-pressed', 'true')
    await expect(picker.locator('button[aria-pressed="true"]')).toHaveCount(1)
    await expect(root).toHaveAttribute('data-prts-session-pin-style', style)
    expect(await pin.evaluate(artwork)).toEqual(samples[style])
    if (style === 'native') await expect(icon).toBeVisible()
    else await expect(icon).toHaveCSS('display', 'none')
    await expect.poll(savedStyle).toBe(style)
  }
  expect(new Set(styles.map(style => samples[style].illustration)).size).toBe(styles.length)
  const lastStyle = styles.at(-1)
  const selected = samples[lastStyle]
  await page.emulateMedia({ forcedColors: 'active' })
  await expect(picker.locator('[data-prts-pin-sample]:visible')).toHaveCount(0)
  await expect(button(lastStyle)).toHaveCSS('outline-width', '2px')
  await page.emulateMedia({ forcedColors: 'none' })
  await expect(button(lastStyle).locator('[data-prts-pin-sample]')).toBeVisible()
  await page.reload()
  await addPin()
  await expect(root).toHaveAttribute('data-prts-session-pin-style', lastStyle)
  expect(await pin.evaluate(artwork)).toEqual(selected)
  const scheme = await root.getAttribute('data-prts-scheme')
  await page.locator('[data-prts-scheme-toggle]').click()
  await expect(root).not.toHaveAttribute('data-prts-scheme', scheme)
  expect(await pin.evaluate(artwork)).toEqual({ ...selected, contact: otherContact })
  await page.emulateMedia({ forcedColors: 'active' })
  await expect(icon).toBeVisible()
  expect(await pin.evaluate(artwork)).toMatchObject({ contact: 'none', back: 'none', illustration: 'none' })
  await page.emulateMedia({ forcedColors: 'none' })
  await expect(icon).toHaveCSS('display', 'none')
  expect(await pin.evaluate(artwork)).toEqual({ ...selected, contact: otherContact })
  await pin.evaluate(node => node.remove())
  await expect(row.getByRole('img', { name: 'Pinned' })).toHaveCount(0)
  await expect(pin).toHaveCount(0)
  const face = row.locator('[data-prts-facility-face]')
  expect(await face.evaluate(node => getComputedStyle(node, '::before').backgroundImage)).toBe('none')
})

for (const [style, label] of Object.entries(illustratedPins)) {
  test(`${style} animates only on a new pin and can be replayed in the picker`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'no-preference' })
    await page.addInitScript(sessionPinStyle => {
      localStorage.setItem('dsh.ui.prts.v1', JSON.stringify({ version: 12, enabled: true, bootAnimation: false, sessionPinStyle }))
      const animate = Element.prototype.animate
      window.pinEntrances = []
      Element.prototype.animate = function (frames, options) {
        const animation = animate.call(this, frames, options)
        if (options?.pseudoElement && this.matches('[data-prts-session-pin], [data-prts-pin-sample]')) {
          window.pinEntrances.push({
            target: this.dataset.prtsPinSample || 'card',
            layer: animation.effect.pseudoElement,
            iterations: animation.effect.getTiming().iterations,
          })
        }
        return animation
      }
    }, style)
    await page.goto('/tests/fixtures/rc7-harness.html')
    const row = page.locator('[data-prts-session-row]').first()
    const pin = row.locator('[data-prts-session-pin]')
    await expect(page.locator('html')).toHaveAttribute('data-prts-session-pin-style', style)
    const entrances = () => page.evaluate(() => window.pinEntrances)
    const card = { target: 'card', layer: '::after', iterations: 1 }
    const preview = { target: style, layer: '::after', iterations: 1 }
    const add = async () => {
      await row.locator('.sessionTime').evaluate(time => time.insertAdjacentHTML('afterend',
        '<span role="img" aria-label="Pinned"><svg width="14" height="14"></svg></span>'))
      await expect(pin).toHaveCount(1)
    }
    await add()
    await expect.poll(entrances).toEqual([card])
    await pin.evaluate(node => node.replaceWith(node.cloneNode(true)))
    await row.hover()
    await page.locator('[data-prts-rail-brand]').click()
    await page.locator('#prts-tab-flow').click()
    const choice = page.getByRole('button', { name: label, exact: true })
    await choice.click()
    await expect.poll(entrances).toEqual([card, preview])
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await choice.click()
    await page.keyboard.press('Escape')
    const oldPin = await pin.elementHandle()
    await oldPin.evaluate(node => node.remove())
    await expect.poll(() => oldPin.getAttribute('data-prts-session-pin')).toBeNull()
    await add()
    expect(await entrances()).toEqual([card, preview])
  })

  test.describe(`${style} at fractional display scale`, () => {
    test.use({ deviceScaleFactor: 1.25, reducedMotion: 'no-preference' })

    test('the last frame settles into the static pin without snapping to a pixel', async ({ page }) => {
      await page.addInitScript(sessionPinStyle => {
        localStorage.setItem('dsh.ui.prts.v1', JSON.stringify({
          version: 12, enabled: true, bootAnimation: false, sessionPinStyle, sessionFlow: false,
          cardHeightMode: 'custom', sessionCardHeight: 34,
        }))
        const animate = Element.prototype.animate
        window.pinLayers = []
        Element.prototype.animate = function (frames, options) {
          const animation = animate.call(this, frames, options)
          if (this.hasAttribute('data-prts-session-pin') && options?.pseudoElement) {
            animation.pause()
            animation.currentTime = animation.effect.getComputedTiming().endTime - 1
            window.pinLayers.push(animation)
          }
          return animation
        }
      }, style)
      await page.goto('/tests/fixtures/rc7-harness.html')
      const row = page.locator('[data-prts-session-row]').first()
      await expect(page.locator('html')).toHaveAttribute('data-prts-session-pin-style', style)
      await row.evaluate(node => {
        node.setAttribute('aria-selected', 'false')
        node.querySelector('.sessionTime').insertAdjacentHTML('afterend',
          '<span role="img" aria-label="Pinned"><svg width="14" height="14"></svg></span>')
      })
      await page.waitForFunction(() => window.pinLayers.some(layer => layer.effect.pseudoElement === '::after')
        && window.pinLayers.every(layer => layer.playState === 'paused'))
      const pin = row.locator('[data-prts-session-pin]')
      await expect(pin).toHaveCSS('background-size', '36px 100%')
      const { x, y, height } = await pin.boundingBox()
      const width = await pin.evaluate(node => parseFloat(getComputedStyle(node, '::after').width))
      // Include the hilt outside the slot and above the card.
      const clip = { x: x - 12, y: y - 12, width: width + 24, height: height + 24 }
      // Computed transforms can agree even when the compositor shifts the image.
      const pixels = async () => sharp(await page.screenshot({ clip })).removeAlpha().raw().toBuffer()
      const lastFrame = await pixels()
      await page.evaluate(() => window.pinLayers.forEach(layer => layer.finish()))
      const atRest = await pixels()
      const changed = lastFrame.filter((value, i) => Math.abs(value - atRest[i]) > 12)
      expect(changed.length).toBeLessThan(10)
    })
  })
}
