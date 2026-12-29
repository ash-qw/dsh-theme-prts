import { expect, test } from '@playwright/test'

async function mount(page, style) {
  await page.addInitScript(style => localStorage.setItem('dsh.ui.prts.v1', JSON.stringify({
    version: 12, enabled: true, bootAnimation: false, conversationStyle: style,
  })), style)
  await page.goto('/tests/fixtures/rc2-harness.html')
  await expect(page.locator('html')).toHaveAttribute('data-prts-conversation-style', style)
  await page.addStyleTag({ content: `
    #history-actions { position: fixed; inset: 100px auto auto 30px; width: 320px; height: 330px;
      overflow: auto; background: white; z-index: 9999; }
    #history-actions [data-clock] { display:flex; gap:8px; height:32px; }
    #history-actions [data-actions-reveal="hover"]:not(:hover,:focus-within) [data-clock]:not(:has([data-action-ongoing])) { opacity:0 }
    #history-actions button { width:36px; height:32px; padding:0; }
  ` })
  await page.evaluate(() => {
    const scroll = document.createElement('div')
    scroll.id = 'history-actions'
    scroll.setAttribute('data-chat-flow', '')
    scroll.innerHTML = `
      <div data-chat-flow-kind="user" data-actions-reveal="hover">
        <p>Previous message</p>
        <div data-clock="start"><span>12:00</span><button>Copy</button></div>
      </div>
      <div data-chat-flow-kind="turn-tail">
        <div data-turn-tail="1" data-actions-reveal="hover">
          <div data-clock="end"><button>Like</button><button class="fixture_action">Fork</button></div>
        </div>
      </div>
      <div data-chat-flow-kind="turn-tail">
        <div data-turn-tail="2" data-actions-reveal="hover">
          <div data-clock="end"><button class="fixture_action" aria-disabled="true" data-unavailable>Fork</button></div>
        </div>
      </div>
      <div style="height:20000px"></div>
      <div data-turn-tail="3" data-actions-reveal="always"><div data-clock="end"><button>Last</button></div></div>`
    document.querySelector('[data-prts-region="operation"]').append(scroll)
    scroll.scrollTop = scroll.scrollHeight
  })
  return page.locator('#history-actions')
}

for (const style of ['native', 'deck-chat']) {
  test(`distant action strips skip layout without losing their space or interactive overlays (${style})`, async ({ page }) => {
    const scroll = await mount(page, style)
    const strips = scroll.locator('[data-clock]')
    const start = strips.first()
    const end = strips.nth(1)
    const size = () => scroll.evaluate(el => [el.scrollHeight, el.scrollHeight - el.scrollTop - el.clientHeight])
    const before = await size()
    expect(before[1]).toBe(0)
    for (const strip of [start, end]) {
      await expect(strip).toHaveCSS('content-visibility', 'auto')
      await expect.poll(() => strip.evaluate(el => el.firstElementChild.checkVisibility({ contentVisibilityAuto: true }))).toBe(false)
      await expect(strip).toHaveCSS('height', '32px')
    }
    await expect(strips.last()).toHaveCSS('content-visibility', 'visible')
    for (const [name, value] of [['data-action-ongoing', ''], ['aria-expanded', 'true'], ['role', 'tooltip']]) {
      await end.evaluate((el, [name, value]) => el.firstElementChild.setAttribute(name, value), [name, value])
      await expect(end).toHaveCSS('content-visibility', 'visible')
      await end.evaluate((el, name) => el.firstElementChild.removeAttribute(name), name)
      await expect(end).toHaveCSS('content-visibility', 'auto')
    }
    expect(await size()).toEqual(before)
    await scroll.evaluate(el => { el.scrollTop = 0 })
    const copy = start.getByRole('button')
    const box = await copy.boundingBox()
    await copy.hover()
    await expect(start).toHaveCSS('content-visibility', 'visible')
    await expect(start).toHaveCSS('opacity', '1')
    expect(await copy.boundingBox()).toEqual(box)
    await page.mouse.move(0, 0)
    const fork = end.getByRole('button', { name: 'Fork' })
    await fork.focus()
    await expect(end).toHaveCSS('content-visibility', 'visible')
    await expect(end).toHaveCSS('opacity', '1')
    // DSH 0.4 rc.2 allows branching after a manual stop, while a crash
    // leaves the same button focusable for the host's explanation.
    await expect(fork).toHaveAttribute('data-prts-conversation-control', 'micro')
    await fork.hover()
    await expect(fork).toHaveAttribute('data-prts-corner-target', '')
    await page.mouse.move(0, 0)
    await page.keyboard.press('Tab')
    const unavailable = strips.nth(2).getByRole('button', { name: 'Fork' })
    await expect(unavailable).toBeFocused()
    await expect(unavailable).toBeDisabled()
    await expect(strips.nth(2)).toHaveCSS('opacity', '1')
    await unavailable.hover()
    await expect(unavailable).not.toHaveAttribute('data-prts-corner-target')
    expect((await size())[0]).toBe(before[0])
  })
}

test.describe('touch action strips', () => {
  test.use({ hasTouch: true, isMobile: true, viewport: { width: 390, height: 844 } })
  test('touch devices keep the native action rows visible', async ({ page }) => {
    const scroll = await mount(page, 'deck-chat')
    await expect(scroll.locator('[data-clock]').first()).toHaveCSS('content-visibility', 'visible')
  })
})
