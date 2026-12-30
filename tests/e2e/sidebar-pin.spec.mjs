import { expect, test } from '@playwright/test'
import sharp from 'sharp'

const webp = /data:image\/webp;base64,/
const illustratedPins = {
  chixiao: '陈 · 赤霄',
  amiya: '阿米娅 · 于万千宇宙之中',
  skadi: '斯卡蒂 · 深海',
  lappland: '拉普兰德 · 幼狼的牙齿',
  lapluma: '羽毛笔 · 镰刀',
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

test('hover keeps the pickup at full size and close to the pin as the sidebar widens', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('dsh.ui.prts.v1', JSON.stringify({
    version: 12, enabled: true, bootAnimation: false, motion: 'reduced',
  })))
  await page.goto('/tests/fixtures/rc7-harness.html')
  const row = page.locator('[data-prts-session-row]')
  const pickup = row.locator('[data-prts-session-pickup]')
  const measure = async () => {
    await row.hover()
    await expect(row).toHaveAttribute('data-prts-pickup-ready', '')
    await expect(pickup).toHaveCSS('opacity', '0.58')
    return row.evaluate(node => {
      const box = selector => node.querySelector(selector).getBoundingClientRect()
      const bars = node.querySelectorAll('[data-prts-session-pickup-bar]')
      const last = bars[bars.length - 1].getBoundingClientRect()
      const pin = node.querySelector('[data-prts-session-pin]')
      return {
        baseline: box('[data-prts-session-pickup-baseline]').width,
        wave: last.right - bars[0].getBoundingClientRect().left,
        fill: getComputedStyle(bars[0]).fillOpacity,
        gap: pin && pin.getBoundingClientRect().left - last.right,
      }
    })
  }
  for (const width of [320, 480]) {
    await page.locator('[data-prts-region="frame"]').evaluate((node, width) => {
      node.style.gridTemplateColumns = `${width}px minmax(0, 1fr) 0px`
    }, width)
    const ordinary = await measure()
    await row.locator('.sessionTime').evaluate(time => time.insertAdjacentHTML('afterend',
      '<span role="img" aria-label="Pinned"><svg width="14" height="14"></svg></span>'))
    const pin = row.locator('[data-prts-session-pin]')
    await expect(pin).toBeVisible()
    const pinned = await measure()
    expect(pinned.baseline).toBeCloseTo(ordinary.baseline, 1)
    expect(pinned.wave).toBeCloseTo(ordinary.wave, 1)
    expect(pinned.fill).toBe(ordinary.fill)
    expect(pinned.gap).toBeGreaterThanOrEqual(0)
    expect(pinned.gap).toBeLessThan(6)
    await page.mouse.move(1100, 800)
    await pin.evaluate(node => node.remove())
  }
})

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
  expect(await choices.evaluateAll(items => items.every(item => item.scrollWidth <= item.clientWidth + 1))).toBe(true)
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
      if (style === 'lappland' || style === 'lapluma') expect(contact).not.toBe(initialContact)
      else expect(contact).toBe(initialContact)
      if (style === 'lappland') expect(back).toMatch(/data:image\/svg\+xml;base64,/)
      else expect(back).toBe('none')
      expect(clip).toMatch(style === 'lapluma' ? /^polygon\(/ : /^inset\(/)
      expect(illustration).toMatch(/data:image\/svg\+xml;base64,/)
      expect(contact).toMatch(webp)
      await page.evaluate(async layers => {
        const sources = layers.join(' ').matchAll(/url\("([^"]+)"\)/g)
        for (const src of new Set(Array.from(sources, match => match[1]))) {
          const image = new Image()
          image.src = src
          await image.decode()
        }
      }, [illustration, back, contact])
    }
    await choice.click()
    await expect(choice).toHaveAttribute('aria-pressed', 'true')
    await expect(picker.locator('button[aria-pressed="true"]')).toHaveCount(1)
    await expect(root).toHaveAttribute('data-prts-session-pin-style', style)
    expect(await pin.evaluate(artwork)).toEqual(samples[style])
    // On a 40px card the scythe handle needs extra clearance beside the menu.
    if (style === 'lapluma') expect(await pin.evaluate(node => getComputedStyle(node, '::after').width)).toBe('38px')
    if (style === 'native') await expect(icon).toBeVisible()
    else await expect(icon).toHaveCSS('display', 'none')
    await expect.poll(savedStyle).toBe(style)
  }
  expect(new Set(styles.map(style => samples[style].illustration)).size).toBe(styles.length)
  expect(samples.lapluma.contact).not.toBe(samples.lappland.contact)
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
  const switched = await pin.evaluate(artwork)
  expect(switched.contact).toMatch(webp)
  expect(switched.contact).not.toBe(selected.contact)
  if (selected.contact === initialContact) expect(switched.contact).toBe(otherContact)
  else expect(switched.contact).not.toBe(otherContact)
  expect(switched).toEqual({ ...selected, contact: switched.contact })
  await page.emulateMedia({ forcedColors: 'active' })
  await expect(icon).toBeVisible()
  expect(await pin.evaluate(artwork)).toMatchObject({ contact: 'none', back: 'none', illustration: 'none' })
  await page.emulateMedia({ forcedColors: 'none' })
  await expect(icon).toHaveCSS('display', 'none')
  expect(await pin.evaluate(artwork)).toEqual(switched)
  await pin.evaluate(node => node.remove())
  await expect(row.getByRole('img', { name: 'Pinned' })).toHaveCount(0)
  await expect(pin).toHaveCount(0)
  const face = row.locator('[data-prts-facility-face]')
  expect(await face.evaluate(node => getComputedStyle(node, '::before').backgroundImage)).toBe('none')
})

test('the timestamp stays hidden from menu close through the last blade landing', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await page.addInitScript(() => localStorage.setItem('dsh.ui.prts.v1', JSON.stringify({
    version: 12, enabled: true, bootAnimation: false, sessionPinStyle: 'lappland',
  })))
  await page.goto('/tests/fixtures/rc7-harness.html')
  const row = page.locator('[data-prts-session-row]').first()
  const time = row.locator('[data-prts-session-time]')
  await row.evaluate(node => {
    node.ariaSelected = 'false'
    const time = node.querySelector('.sessionTime')
    time.outerHTML = '<span class="fixture_rowResting"><span class="fixture_timestamp">3小时</span></span>'
    node.classList.add('menuOpen')
  })
  await expect(row).toHaveAttribute('data-prts-row-menu-open', '')
  await expect(time).toBeHidden()
  const gap = await row.evaluate(async node => {
    node.classList.remove('menuOpen')
    const time = node.querySelector('.fixture_timestamp')
    const frames = []
    for (let i = 0; i < 4; i++) {
      await new Promise(requestAnimationFrame)
      frames.push(getComputedStyle(time).opacity)
    }
    const pin = document.createElement('span')
    pin.setAttribute('aria-label', 'Pinned')
    pin.innerHTML = '<svg></svg>'
    pin.animate = (frames, options) => {
      const animation = Element.prototype.animate.call(pin, frames, options)
      if (options.pseudoElement === '::after') animation.pause()
      return animation
    }
    time.after(pin)
    return frames
  })
  expect(gap).toEqual(['0', '0', '0', '0'])
  const pin = row.locator('[data-prts-session-pin]')
  await expect(pin).toBeVisible()
  await pin.evaluate(async node => {
    const layers = node.getAnimations({ subtree: true })
    await Promise.all(layers.filter(a => a.effect.pseudoElement !== '::after').map(a => a.finished))
  })
  await expect(time).toHaveCSS('opacity', '0')
  const position = await time.boundingBox()
  await pin.evaluate(node => node.getAnimations({ subtree: true }).find(a => a.effect.pseudoElement === '::after').finish())
  await expect(time).toHaveCSS('opacity', '1')
  expect(await time.boundingBox()).toEqual(position)
})

async function pausePinBlades(page, style, phase = 'leaving') {
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await page.addInitScript(({ sessionPinStyle, phase }) => {
    localStorage.setItem('dsh.ui.prts.v1', JSON.stringify({
      version: 12, enabled: true, bootAnimation: false, sessionPinStyle,
    }))
    const animate = Element.prototype.animate
    Element.prototype.animate = function (frames, options) {
      const animation = animate.call(this, frames, options)
      if (this.dataset.prtsPinPending === phase && options.pseudoElement) animation.pause()
      return animation
    }
  }, { sessionPinStyle: style, phase })
  await page.goto('/tests/fixtures/rc7-harness.html')
  return page.locator('[data-prts-session-row]').first()
}

test('unpinning withdraws both blades in place before the timestamp returns', async ({ page }) => {
  const row = await pausePinBlades(page, 'lappland')
  const time = row.locator('[data-prts-session-time]')
  const leaving = row.locator('[data-prts-pin-pending="leaving"]')
  await row.evaluate(node => {
    node.ariaSelected = 'false'
    node.querySelector('.sessionTime').outerHTML = '<span class="fixture_rowResting"><span class="fixture_timestamp">3小时</span><span aria-label="Pinned"><svg></svg></span></span>'
  })
  const pin = row.locator('[aria-label="Pinned"]')
  await expect(pin).toHaveAttribute('data-prts-session-pin', '')
  await expect(pin).not.toHaveAttribute('data-prts-pin-pending')
  const position = await pin.boundingBox()
  await pin.evaluate(node => node.remove())
  await expect(leaving).toBeVisible()
  expect(await leaving.boundingBox()).toEqual(position)
  await expect(leaving).toHaveCSS('pointer-events', 'none')
  await expect(leaving).toHaveAttribute('aria-hidden', 'true')
  const middle = await leaving.evaluate(node => {
    const blades = node.getAnimations({ subtree: true }).filter(a => a.effect.pseudoElement)
    return blades.map(animation => {
      animation.currentTime = 130
      const css = getComputedStyle(node, animation.effect.pseudoElement)
      return { y: new DOMMatrix(css.transform).m42, opacity: Number(css.opacity), end: animation.effect.getComputedTiming().endTime }
    })
  })
  expect(middle).toHaveLength(2)
  for (const blade of middle) {
    expect(blade.y).toBeLessThan(0)
    expect(blade.opacity).toBeGreaterThan(0)
    expect(blade.opacity).toBeLessThan(1)
    expect(blade.end).toBeLessThanOrEqual(200)
  }
  const finish = layer => leaving.evaluate((node, layer) =>
    node.getAnimations({ subtree: true }).find(a => a.effect.pseudoElement === layer).finish(), layer)
  await finish('::after')
  await expect(time).toHaveCSS('opacity', '0')
  await finish('::before')
  await expect(leaving).toHaveCount(0)
  await expect(time).toHaveCSS('opacity', '1')
})

test('a second copy does not trigger withdrawal and re-pinning clears an unfinished exit', async ({ page }) => {
  const row = await pausePinBlades(page, 'skadi')
  const add = () => row.locator('.sessionTime').evaluate(node =>
    node.insertAdjacentHTML('afterend', '<span aria-label="Pinned"><svg></svg></span>'))
  await add()
  await expect(row.locator('[data-prts-session-pin]')).toHaveCount(1)
  await row.evaluate(node => {
    const copy = node.cloneNode(false)
    copy.removeAttribute('data-prts-session-row')
    copy.innerHTML = '<span class="title">Copy</span><span class="sessionTime">刚刚</span>'
    node.before(copy)
  })
  await expect(page.locator('[data-prts-session-row]')).toHaveCount(2)
  await expect(page.locator('[data-prts-pin-pending="leaving"]')).toHaveCount(0)
  await page.locator('[data-prts-session-row]').last().evaluate(node => node.remove())
  const leaving = row.locator('[data-prts-pin-pending="leaving"]')
  await expect(leaving).toBeVisible()
  await add()
  await expect(leaving).toHaveCount(0)
  await expect(row.locator('[data-prts-session-pin]')).toHaveAccessibleName('Pinned')
})

for (const action of ['pin', 'unpin']) {
  test(`${action} waits for the card to finish moving, including a replacement glide`, async ({ page }) => {
    await pausePinBlades(page, 'lappland', action === 'pin' ? 'landing' : 'leaving')
    const row = page.locator('[data-prts-session-row][data-session-id="fixture-session"]')
    const pin = row.locator('[data-prts-session-pin]')
    const time = row.locator('[data-prts-session-time]')
    const indicator = '<span aria-label="Pinned"><svg></svg></span>'
    await row.evaluate((node, initial) => {
      node.ariaSelected = 'false'
      node.insertAdjacentHTML(initial ? 'beforebegin' : 'afterend',
        '<div class="sessionRow" role="treeitem" aria-selected="true" data-session-id="neighbor"><span class="title">Other session</span></div>')
      node.querySelector('.sessionTime').outerHTML =
        `<span class="fixture_rowResting"><span class="fixture_timestamp">3小时</span>${initial}</span>`
    }, action === 'unpin' ? indicator : '')
    await expect(time).toHaveCSS('opacity', '1')
    if (action === 'unpin') await expect(pin).toBeVisible()

    const waiting = await row.evaluate(async (node, { action, indicator }) => {
      // DSH cancels an in-flight translation and starts another in the same commit.
      const glide = dy => node.animate([
        { transform: `translate(0, ${dy}px)`, opacity: 1 }, { transform: 'translate(0, 0)', opacity: 1 },
      ], { duration: 10000, easing: 'ease-out', id: 'reorder' })
      const sample = async () => {
        for (let i = 0; i < 5; i++) await new Promise(requestAnimationFrame)
        const marker = node.querySelector('[data-prts-session-pin]')
        const rect = node.getBoundingClientRect()
        return {
          inFront: node.contains(document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2)),
          visibility: marker && getComputedStyle(marker).visibility,
          animations: marker?.getAnimations({ subtree: true }).length,
          time: getComputedStyle(node.querySelector('.fixture_timestamp')).opacity,
        }
      }
      const delta = document.querySelector('[data-session-id="neighbor"]').getBoundingClientRect().top - node.getBoundingClientRect().top
      if (action === 'pin') node.querySelector('.fixture_rowResting').insertAdjacentHTML('beforeend', indicator)
      else node.querySelector('[aria-label="Pinned"]').remove()
      const first = glide(delta)
      const before = await sample()
      first.cancel()
      if (action === 'pin') {
        const marker = node.querySelector('[aria-label="Pinned"]')
        marker.replaceWith(marker.cloneNode(true))
      }
      glide(delta * .9)
      // Neither the row's fade nor its children's motion should hold up the marker.
      node.animate({ opacity: [.9, 1] }, 10000)
      node.querySelector('.title').animate({ transform: ['translateX(6px)', 'none'] }, 10000)
      return [before, await sample()]
    }, { action, indicator })
    const pending = { inFront: true, visibility: action === 'pin' ? 'hidden' : 'visible', animations: 0, time: '0' }
    expect(waiting).toEqual([pending, pending])

    await row.evaluate(node => node.getAnimations().find(a => a.id === 'reorder').finish())
    await expect.poll(() => pin.evaluate(node => node.getAnimations({ subtree: true })
      .map(a => a.effect.pseudoElement).filter(Boolean).sort())).toEqual(['::after', '::before'])
    await expect(row).toHaveCSS('z-index', 'auto')
    await expect(time).toHaveCSS('opacity', '0')
    await pin.evaluate(node => node.getAnimations({ subtree: true }).forEach(a => a.finish()))
    await expect(time).toHaveCSS('opacity', '1')
    await expect(pin).toHaveCount(action === 'pin' ? 1 : 0)
    await expect(row.locator('[data-prts-pin-pending]')).toHaveCount(0)
  })
}

for (const [structure, style] of [['wrapped', 'chixiao'], ['direct', 'native']]) {
  test(`pinning the seventh card through second place only adds the last row of travel (${structure})`, async ({ page }) => {
    const target = await pausePinBlades(page, style, 'landing')
    const sample = await target.evaluate(async (node, wrapped) => {
      const indicator = '<span class="fixture_pinIndicator" aria-label="已置顶"><svg></svg></span>'
      const list = node.parentElement
      node.ariaSelected = 'false'
      for (let i = 1; i < 7; i++) {
        node.insertAdjacentHTML('beforebegin', `<div class="sessionRow" role="treeitem" aria-selected="${i === 5}" data-row-key="session:other-${i}">
          <span class="title">Session ${i}</span><span class="sessionTime">1h</span>${i === 1 ? indicator : ''}</div>`)
      }
      const rows = [...list.querySelectorAll('[aria-selected]')]
      if (wrapped) for (const row of rows) {
        const wrapper = document.createElement('span')
        wrapper.style.cssText = 'position:relative;display:block'
        row.before(wrapper)
        wrapper.append(row)
      }
      await new Promise(requestAnimationFrame)
      const entry = row => wrapped ? row.parentElement : row
      const tops = () => rows.map(row => row.getBoundingClientRect().top)
      const [first, second] = rows
      const pitch = tops()[1] - tops()[0]
      const moving = new Map()
      // Like AnimatedRows, measure before the commit, cancel all native
      // movements, then measure the new layout and animate the difference.
      function reorder(before) {
        const old = tops()
        entry(before).before(entry(node))
        for (const animation of moving.values()) animation.cancel()
        moving.clear()
        const delta = tops().map((top, i) => old[i] - top)
        rows.forEach((row, i) => {
          if (!delta[i]) return
          moving.set(row, row.animate([
            { transform: `translate(0px, ${delta[i]}px)`, opacity: 1 },
            { transform: 'translate(0, 0)', opacity: 1 },
          ], { duration: 10000, easing: 'ease-out' }))
        })
        return delta
      }
      node.querySelector('.sessionTime').insertAdjacentHTML('afterend', indicator)
      reorder(second)
      await Promise.resolve()
      const pin = node.querySelector('.fixture_pinIndicator')
      const firstPaint = { z: getComputedStyle(node).zIndex, visibility: getComputedStyle(pin).visibility }
      // The second commit can arrive before the first frame or mid-glide.
      if (wrapped) {
        await moving.get(node).ready
        for (const row of rows) for (const animation of row.getAnimations()) animation.currentTime = 2500
      }
      const before = tops()
      const delta = reorder(first)
      await Promise.resolve()
      const after = tops()
      for (const row of rows) for (const animation of row.getAnimations()) {
        if (animation !== moving.get(row)) animation.finish()
      }
      for (let i = 0; i < 4; i++) await new Promise(requestAnimationFrame)
      const inFlight = { z: getComputedStyle(node).zIndex, visibility: getComputedStyle(pin).visibility }
      for (const animation of moving.values()) animation.finish()
      return { pitch, delta, before, after, firstPaint, inFlight }
    }, structure === 'wrapped')

    const { pitch, delta, before, after } = sample
    expect(pitch).toBeGreaterThan(0)
    expect(delta).toEqual([expect.closeTo(-pitch), 0, 0, 0, 0, 0, expect.closeTo(pitch)])
    for (const [i, top] of before.entries()) expect(after[i]).toBeCloseTo(top, 2)
    const waiting = { z: '2', visibility: style === 'native' ? 'visible' : 'hidden' }
    expect(sample.firstPaint).toEqual(waiting)
    expect(sample.inFlight).toEqual(waiting)
    const pinned = page.locator('[data-session-id="fixture-session"]')
    await expect(pinned).toHaveCSS('z-index', 'auto')
    const marker = pinned.locator('[data-prts-session-pin]')
    if (style === 'native') await expect(marker).not.toHaveAttribute('data-prts-pin-pending')
    else await expect(marker).toHaveAttribute('data-prts-pin-pending', 'landing')
  })
}

test('resetting the list cancels the pin glide and the displaced neighbor together', async ({ page }) => {
  await pausePinBlades(page, 'native')
  const target = page.locator('[data-session-id="fixture-session"]')
  const result = await target.evaluate(async row => {
    const indicator = '<span aria-label="Pinned"><svg></svg></span>'
    const card = (id, pin = '') => `<div class="sessionRow" role="treeitem" aria-selected="false" data-row-key="session:${id}">
      <span class="title">${id}</span>${pin}</div>`
    row.insertAdjacentHTML('beforebegin', card('first', indicator) + card('neighbor'))
    await new Promise(requestAnimationFrame)
    const neighbor = row.previousElementSibling
    const cards = [row, neighbor]
    const tops = () => cards.map(card => card.getBoundingClientRect().top)
    const before = tops()
    neighbor.before(row)
    row.querySelector('.sessionTime').insertAdjacentHTML('afterend', indicator)
    const settled = tops()
    const glides = cards.map((card, i) => card.animate([
      { transform: `translate(0px, ${before[i] - settled[i]}px)`, opacity: 1 }, { transform: 'translate(0, 0)', opacity: 1 },
    ], { duration: 10000, easing: 'ease-out' }))
    await Promise.resolve()
    const moving = tops()
    // AnimatedRows clears its own animations on a view reset, without replacements.
    for (const glide of glides) glide.cancel()
    await new Promise(requestAnimationFrame)
    return { before, moving, settled, after: tops() }
  })
  expect(result.moving).toEqual(result.before)
  expect(result.after).toEqual(result.settled)
  await expect(target.locator('[data-prts-pin-moving]')).toHaveCount(0)
})

test('a late reorder stays in front without restarting the pin landing', async ({ page }) => {
  await pausePinBlades(page, 'chixiao', 'landing')
  const target = page.locator('[data-session-id="fixture-session"]')
  await target.evaluate(async row => {
    const indicator = '<span aria-label="Pinned"><svg></svg></span>'
    row.ariaSelected = 'false'
    row.insertAdjacentHTML('beforebegin', `<div class="sessionRow" role="treeitem" aria-selected="true" data-row-key="session:first">
      <span class="title">Already pinned</span>${indicator}</div>`)
    await new Promise(requestAnimationFrame)
    row.querySelector('.sessionTime').insertAdjacentHTML('afterend', indicator)
  })
  const marker = target.locator('[data-prts-session-pin]')
  await expect(marker).toHaveAttribute('data-prts-pin-pending', 'landing')
  await expect(target).toHaveCSS('z-index', 'auto')
  const sample = await target.evaluate(async row => {
    const blade = () => row.querySelector('[aria-label="Pinned"]').getAnimations({ subtree: true }).find(a => a.effect.pseudoElement)
    const original = blade()
    const first = row.previousElementSibling
    const distance = row.getBoundingClientRect().top - first.getBoundingClientRect().top
    // React can move the preceding sibling instead of the pinned row itself.
    row.after(first)
    const glide = (node, dy) => node.animate([
      { transform: `translate(0px, ${dy}px)`, opacity: 1 }, { transform: 'translate(0, 0)', opacity: 1 },
    ], { duration: 10000, easing: 'ease-out' })
    const up = glide(row, distance)
    const down = glide(first, -distance)
    await Promise.resolve()
    const z = getComputedStyle(row).zIndex
    original.finish()
    await new Promise(requestAnimationFrame)
    const afterLanding = getComputedStyle(row).zIndex
    up.cancel()
    down.cancel()
    return { z, afterLanding, replayed: !!blade() }
  })
  expect(sample).toEqual({ z: '2', afterLanding: '2', replayed: false })
  await expect(target).toHaveCSS('z-index', 'auto')
  await expect(marker).not.toHaveAttribute('data-prts-pin-pending')
})

test('reversing a pin change mid-glide keeps the original marker visibility', async ({ page }) => {
  const row = await pausePinBlades(page, 'skadi')
  const marker = row.locator('[data-prts-session-pin]')
  const toggle = async () => row.evaluate(async node => {
    const current = node.querySelector('[aria-label="Pinned"]')
    if (current) current.remove()
    else node.querySelector('.sessionTime').insertAdjacentHTML('afterend', '<span aria-label="Pinned"><svg></svg></span>')
    for (let i = 0; i < 4; i++) await new Promise(requestAnimationFrame)
  })
  const glide = () => row.evaluate(node => {
    node.animate({ transform: ['translateY(43px)', 'none'] }, { duration: 10000, id: 'reorder' })
  })
  const settle = () => row.evaluate(async node => {
    node.getAnimations().find(a => a.id === 'reorder').finish()
    for (let i = 0; i < 4; i++) await new Promise(requestAnimationFrame)
  })

  await glide()
  await toggle()
  await expect(marker).toBeHidden()
  await toggle()
  await expect(marker).toHaveCount(0)
  await settle()
  await expect(marker).toHaveCount(0)

  await toggle()
  await expect(marker).not.toHaveAttribute('data-prts-pin-pending')
  await glide()
  await toggle()
  await expect(marker).toBeVisible()
  await toggle()
  await expect(marker).toBeVisible()
  await settle()
  await expect(marker).toHaveAccessibleName('Pinned')
  expect(await marker.evaluate(pin => pin.getAnimations({ subtree: true }).length)).toBe(0)
})

test('a long pin update still paints the approach and intermediate landing frames', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await page.addInitScript(() => localStorage.setItem('dsh.ui.prts.v1', JSON.stringify({
    version: 12, enabled: true, bootAnimation: false, sessionPinStyle: 'skadi',
  })))
  await page.goto('/tests/fixtures/rc7-harness.html')
  const { waiting, times } = await page.locator('[data-prts-session-row]').first().evaluate(async row => {
    // Mount a fresh row for the same session so the adapter scans synchronously.
    const next = row.cloneNode(false)
    next.removeAttribute('data-prts-session-row')
    next.innerHTML = '<span class="title">Session</span><span aria-label="Pinned"><svg></svg></span>'
    const pin = next.lastElementChild
    row.replaceWith(next)
    await Promise.resolve() // Run the mount observer before blocking the rest of this task.
    const end = performance.now() + 350
    while (performance.now() < end) {} // Longer than the entire 300 ms landing.

    await new Promise(requestAnimationFrame)
    const waiting = getComputedStyle(pin).visibility === 'hidden' && !pin.getAnimations({ subtree: true }).length
    const times = []
    for (let i = 0; i < 12; i++) {
      await new Promise(requestAnimationFrame)
      const blade = pin.getAnimations({ subtree: true }).find(a => a.effect.pseudoElement === '::after')
      if (blade && getComputedStyle(pin).visibility === 'visible') times.push(blade.currentTime)
    }
    return { waiting, times }
  })
  expect(waiting).toBe(true)
  expect(times[0]).toBeLessThan(60)
  expect(new Set(times.filter(t => t > 0 && t < 300)).size).toBeGreaterThanOrEqual(3)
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
    const layers = style === 'lappland' ? ['::before', '::after'] : ['::after']
    const events = target => layers.map(layer => ({ target, layer, iterations: 1 }))
    const entrances = () => page.evaluate(() => window.pinEntrances)
    const card = events('card')
    const preview = events(style)
    const add = async () => {
      await row.locator('.sessionTime').evaluate(time => time.insertAdjacentHTML('afterend',
        '<span role="img" aria-label="Pinned"><svg width="14" height="14"></svg></span>'))
      await expect(pin).toHaveCount(1)
    }
    await add()
    await expect.poll(entrances).toEqual(card)
    await pin.evaluate(node => node.replaceWith(node.cloneNode(true)))
    await expect(pin).not.toHaveAttribute('data-prts-pin-pending')
    await row.hover()
    await page.locator('[data-prts-rail-brand]').click()
    await page.locator('#prts-tab-flow').click()
    const choice = page.getByRole('button', { name: label, exact: true })
    await choice.click()
    await expect.poll(entrances).toEqual([...card, ...preview])
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await choice.click()
    await page.keyboard.press('Escape')
    const oldPin = await pin.elementHandle()
    await oldPin.evaluate(node => node.remove())
    await expect.poll(() => oldPin.getAttribute('data-prts-session-pin')).toBeNull()
    await add()
    expect(await entrances()).toEqual([...card, ...preview])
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
        window.seekPin = time => {
          for (const layer of window.pinLayers) {
            const end = layer.effect.getComputedTiming().endTime
            layer.currentTime = time ?? end - (layer.effect.pseudoElement ? 1 : 0)
          }
        }
        Element.prototype.animate = function (frames, options) {
          const animation = animate.call(this, frames, options)
          if (this.matches('[data-prts-session-pin], [data-prts-pin-sample]')) {
            animation.pause()
            animation.currentTime = 0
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
      const checkLanding = async pin => {
        await page.waitForFunction(() => window.pinLayers.some(layer => layer.effect.pseudoElement === '::after')
          && window.pinLayers.every(layer => layer.playState === 'paused'))
        const stages = await pin.evaluate((node, style) => {
          const { effect } = window.pinLayers.find(layer => layer.effect.pseudoElement === '::after')
          if (style === 'lapluma') {
            const blade = getComputedStyle(node, '::after')
            const [x, y] = blade.transformOrigin.split(' ').map(parseFloat)
            const { duration } = effect.getTiming()
            const frames = effect.getKeyframes().filter(frame => frame.transform && frame.computedOffset < 1).map(frame => {
              window.seekPin(frame.computedOffset * duration)
              return new DOMMatrixReadOnly(blade.transform)
            })
            window.seekPin(null)
            return {
              pivotX: x / parseFloat(blade.width), pivotY: y / parseFloat(blade.height),
              approach: { x: frames[0].e, y: frames[0].f, rotation: frames[0].b },
              swingsOnTip: frames.some(matrix => matrix.e === 0 && matrix.f === 0 && matrix.b > 0),
              settled: new DOMMatrixReadOnly(blade.transform).b,
            }
          }
          if (style !== 'lappland') return window.seekPin(null)
          const blades = ['::before', '::after'].map(pseudo => getComputedStyle(node, pseudo))
          const delay = effect.getTiming().delay
          const approach = blades.map(blade => {
            const { e: x, f: y } = new DOMMatrixReadOnly(blade.transform)
            return { x, y }
          })
          const frames = [0, delay - 1, null].map(time => {
            window.seekPin(time)
            return { opacity: blades.map(blade => Number(blade.opacity)), contact: getComputedStyle(node).background }
          })
          return {
            delay, approach, opacity: frames.map(frame => frame.opacity), contacts: new Set(frames.map(frame => frame.contact)).size,
            positions: new Set(blades.map(blade => blade.backgroundPosition)).size,
            pivots: new Set(blades.map(blade => blade.transformOrigin)).size,
          }
        }, style)
        if (style === 'lapluma') {
          // The tip catches on the left. The handle swings clockwise while the tip stays put.
          expect(stages.pivotX).toBeLessThan(.5)
          expect(stages.pivotY).toBeLessThan(.8)
          expect(stages.approach.x).toBeGreaterThan(0)
          expect(stages.approach.y).toBeLessThan(0)
          expect(stages.approach.rotation).toBeLessThan(0)
          expect(stages.swingsOnTip).toBe(true)
          expect(stages.settled).toBeCloseTo(0, 2)
        } else if (style === 'lappland') {
          // Both blades enter from the upper right, the dark blade at a steeper angle.
          const [dark, silver] = stages.approach
          expect(dark.x).toBeGreaterThan(0)
          expect(silver.x).toBeGreaterThan(dark.x)
          expect(silver.y).toBeLessThan(0)
          expect(dark.y).toBeLessThan(silver.y)
          expect(stages.delay).toBeGreaterThan(0)
          expect(stages).toMatchObject({ opacity: [[0, 0], [1, 0], [1, 1]], contacts: 3, positions: 2, pivots: 2 })
        }
        const { x, y, height } = await pin.boundingBox()
        const width = await pin.evaluate(node => parseFloat(getComputedStyle(node, '::after').width))
        // Computed transforms can agree even when the compositor moves the hilt outside the slot.
        const clip = { x: x - 12, y: y - 12, width: width + 24, height: height + 24 }
        // The clip also catches the timestamp fading in at the left edge.
        const pixels = async () => sharp(await page.screenshot({
          clip, style: '[data-prts-session-time] { visibility: hidden !important; }',
        })).removeAlpha().raw().toBuffer()
        const lastFrame = await pixels()
        await page.evaluate(() => window.pinLayers.splice(0).forEach(layer => layer.finish()))
        const atRest = await pixels()
        const changed = lastFrame.filter((value, i) => Math.abs(value - atRest[i]) > 12)
        expect(changed.length).toBeLessThan(10)
      }
      const pin = row.locator('[data-prts-session-pin]')
      await checkLanding(pin)
      const contactSize = { lappland: '36px, 36px', lapluma: '36px' }
      await expect(pin).toHaveCSS('background-size', contactSize[style] ?? '36px 100%')
      if (style === 'lappland' || style === 'lapluma') {
        await page.locator('[data-prts-rail-brand]').click()
        await page.locator('#prts-tab-flow').click()
        const choice = page.getByRole('button', { name: label, exact: true })
        await choice.scrollIntoViewIfNeeded()
        await choice.evaluate(node => node.click())
        await checkLanding(choice.locator('[data-prts-pin-sample]'))
      }
    })
  })
}
