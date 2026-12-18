import { expect, test } from '@playwright/test'

for (const mode of ['native', 'deck-chat']) for (const scheme of ['light', 'dark']) for (const width of [1440, 390]) {
  test(`inline file references own one surface (${mode}, ${scheme}, ${width})`, async ({ page }) => {
    await page.setViewportSize({ width, height: 1000 })
    await page.emulateMedia({ colorScheme: scheme, reducedMotion: 'reduce' })
    await page.addInitScript(({ mode, scheme }) => localStorage.setItem('dsh.ui.prts.v1', JSON.stringify({
      version: 12, enabled: true, conversationStyle: mode, scheme, bootAnimation: false, motion: 'reduced',
    })), { mode, scheme })
    await page.goto('/tests/fixtures/rc2-harness.html')
    await expect(page.locator('html')).toHaveAttribute('data-dsh-prts', '')
    if (await page.locator('html').getAttribute('data-prts-scheme') !== scheme) {
      const launcher = page.locator('[data-prts-rail-launcher]')
      if (await launcher.isVisible() && await launcher.getAttribute('aria-expanded') === 'false') await launcher.click()
      await page.locator('[data-prts-scheme-toggle]').click()
    }
    await expect(page.locator('html')).toHaveAttribute('data-prts-scheme', scheme)
    await expect(page.locator('html')).toHaveAttribute('data-prts-conversation-style', mode)
    await page.addStyleTag({ content: `
      @media (max-width: 600px) {
        .frame { grid-template-columns: 0 minmax(0, 1fr) 0; }
        .sidebar-col { visibility: hidden; }
        .center-col { grid-column: 2; min-width: 0; }
      }
      .inlineFileMarkdown :not(pre) > code {
        display: inline-flex; align-items: center; box-sizing: border-box;
        font: 0.875em/1.5 monospace; background-color: rgb(80, 80, 80);
        border: 0.5px solid rgb(100, 100, 100); border-radius: 6px; padding: 0 5px;
      }
      ._fileMention_fixture_92 { margin: 0; padding: 0; border: none; background: none; font: inherit; color: inherit; cursor: pointer; }
      #inline-file-fixture { width: min(100%, 780px); min-width: 0; box-sizing: border-box; padding: 12px; font-size: 14px; }
      #inline-file-fixture ul { padding-left: 18px; }
      #inline-file-fixture li { margin: 6px 0; }
    ` })
    await page.evaluate(() => {
      const fixture = document.createElement('section')
      fixture.id = 'inline-file-fixture'
      fixture.innerHTML = ['assistant-step', 'user'].map(role => `
        <div data-chat-flow-kind="${role}"><div ${role === 'user' ? 'data-message-bubble' : ''}>
          <div class="inlineFileMarkdown" data-markdown>
            <p>演示目录 <code data-plain-code>/data/test_workspace/prts-card-demo/</code></p>
            <ul>${['demo-card-geometry.png', 'card-demo.md', 'make_png.py', 'long-name-'.repeat(30) + '.md'].map(name => `
              <li><code data-file-code><button type="button" class="_fileMention_fixture_92" title="/data/test_workspace/${name}" aria-label="预览 ${name}"><svg width="14" height="14" aria-hidden="true"><path d="M2 2h10v10H2z"/></svg>${name}</button></code> — 文件说明</li>
            `).join('')}</ul>
            <p><code data-url-code><a href="https://example.com/">https://example.com/</a></code></p>
            <pre><code data-block-code>const example = true</code></pre>
          </div>
        </div></div>
      `).join('')
      for (const button of fixture.querySelectorAll('button')) button.onclick = () => { button.dataset.opened = 'true' }
      document.querySelector('[data-slot="main.conversation"]').append(fixture)
    })
    const buttons = page.locator('#inline-file-fixture button')
    await expect(buttons).toHaveCount(8)
    for (const button of await buttons.all()) await expect(button).toHaveAttribute('data-prts-conversation-control', 'file')
    const read = () => page.locator('#inline-file-fixture').evaluate(fixture => {
      const inspect = element => {
        const style = getComputedStyle(element)
        return { background: style.backgroundColor, border: style.borderWidth, padding: style.padding, radius: style.borderRadius, filter: style.backdropFilter }
      }
      return {
        controls: [...fixture.querySelectorAll('[data-file-code]')].map(wrapper => ({
          wrapper: inspect(wrapper), button: inspect(wrapper.firstElementChild),
          extraWidth: wrapper.getBoundingClientRect().width - wrapper.firstElementChild.getBoundingClientRect().width,
          overflow: wrapper.getBoundingClientRect().right - wrapper.closest('li').getBoundingClientRect().right,
        })),
        otherCode: [...fixture.querySelectorAll('[data-plain-code], [data-url-code], [data-block-code]')].map(inspect),
      }
    })
    const baseline = await read()
    for (const index of [0, 1, 3, 4]) {
      expect(baseline.otherCode[index]).toMatchObject({ background: 'rgb(80, 80, 80)', padding: '0px 5px', radius: '6px' })
      expect(baseline.otherCode[index].border).not.toBe('0px')
    }
    for (const material of ['off', 'full', 'split']) {
      await page.evaluate(material => {
        const root = document.documentElement
        root.setAttribute('data-prts-background-mode', material)
        root.toggleAttribute('data-prts-background-full', material === 'full')
        root.toggleAttribute('data-prts-background-conversation', material === 'split')
      }, material)
      const state = await read()
      expect(state.otherCode).toEqual(baseline.otherCode)
      for (const control of state.controls) {
        expect(control.wrapper).toMatchObject({ background: 'rgba(0, 0, 0, 0)', border: '0px', padding: '0px', radius: '0px', filter: 'none' })
        expect(control.button.border).toBe('1px')
        expect(control.button.radius).toBe('6px')
        expect(Math.abs(control.extraWidth)).toBeLessThan(1)
        expect(control.overflow).toBeLessThan(1)
      }
    }
    const first = buttons.first()
    await first.hover()
    await expect(page.locator('[data-prts-body-target-frame]')).toHaveCSS('opacity', '1')
    await first.click()
    await expect(first).toHaveAttribute('data-opened', 'true')
    await first.evaluate(button => { delete button.dataset.opened; button.blur() })
    await page.keyboard.press('Tab')
    await first.focus()
    await page.keyboard.press('Enter')
    await expect(first).toHaveAttribute('data-opened', 'true')
    const disabledWrapper = await page.locator('[data-file-code]').first().evaluate(wrapper => {
      const root = document.documentElement
      root.removeAttribute('data-dsh-prts')
      const style = getComputedStyle(wrapper)
      const result = { background: style.backgroundColor, padding: style.padding, border: style.borderWidth }
      root.setAttribute('data-dsh-prts', '')
      return result
    })
    expect(disabledWrapper.background).toBe('rgb(80, 80, 80)')
    expect(disabledWrapper.padding).toBe('0px 5px')
    expect(disabledWrapper.border).not.toBe('0px')
  })
}

for (const mode of ['native', 'deck-chat']) {
  test(`inline file links leave room for adjacent text without increasing line height (${mode})`, async ({ page }) => {
    await page.addInitScript(mode => localStorage.setItem('dsh.ui.prts.v1', JSON.stringify({
      version: 12, enabled: true, conversationStyle: mode, bootAnimation: false,
    })), mode)
    await page.goto('/tests/fixtures/rc2-harness.html')
    await expect(page.locator('html')).toHaveAttribute('data-prts-conversation-style', mode)
    await page.addStyleTag({ content: `
      .fileSample { font: 14px/24px Arial, sans-serif; width: 640px; }
      .fileSample p { margin: 0; }
      .fileSample .host_fileLink { border: 2px solid transparent; border-inline-width: 3px; margin-inline: -3px; }
      .host_fileMention { margin: 0; padding: 0; border: none; background: none; font: inherit; font-weight: 500; }
      .host_linkIcon { width: 1.1em; height: 1.1em; vertical-align: calc(.5cap - .55em); margin-inline: .25em .125em; }
      .fileSample code { display: inline-flex; align-items: center; font: .875em/19px monospace; }
    ` })
    await page.locator('[data-conversation-scroll]').evaluate(scroll => {
      const sample = document.createElement('div')
      sample.dataset.chatFlowKind = 'assistant-step'
      sample.innerHTML = `<div class="fileSample" data-markdown>
        <p>我已经把你提供的文件完整分析了一遍。</p>
        <p><span>我已经把你提供的</span><button type="button" class="host_fileMention host_fileLink"><svg class="host_linkIcon"></svg>web1217.log.tar.gz</button><span>完整分析了一遍。</span></p>
        <p><span>请参阅</span><code><button type="button" class="host_fileMention"><svg class="host_linkIcon"></svg>log.txt</button></code><span>中的记录。</span></p>
      </div>`
      scroll.prepend(sample)
    })
    const sample = page.locator('.fileSample')
    await expect(sample.locator('[data-prts-conversation-control="file"]')).toHaveCount(2)
    for (const size of [12, 14, 18]) {
      const { plain, links } = await sample.evaluate((element, size) => {
        element.style.fontSize = size + 'px'
        element.style.lineHeight = size + 10 + 'px'
        const [plain, ...lines] = element.querySelectorAll('p')
        return {
          plain: plain.getBoundingClientRect().height,
          links: lines.map(line => {
            const box = line.querySelector('button').getBoundingClientRect()
            return {
              height: line.getBoundingClientRect().height, button: box.height,
              before: box.left - line.firstElementChild.getBoundingClientRect().right,
              after: line.lastElementChild.getBoundingClientRect().left - box.right,
            }
          }),
        }
      }, size)
      for (const link of links) {
        expect(link.height).toBe(plain)
        expect(link.button).toBeLessThanOrEqual(plain)
        expect(link.before).toBeGreaterThanOrEqual(2)
        expect(link.after).toBeGreaterThanOrEqual(2)
      }
    }
    const long = await sample.evaluate(element => {
      element.style.width = '240px'
      const button = element.querySelector('.host_fileLink')
      button.lastChild.data = 'archive-'.repeat(20) + '.tar.gz'
      const rect = button.getBoundingClientRect()
      const container = element.getBoundingClientRect()
      return { left: rect.left - container.left, right: container.right - rect.right,
        wrapped: rect.height > 28, overflow: button.scrollWidth - button.clientWidth }
    })
    expect(long.wrapped).toBe(true)
    expect(long.overflow).toBeLessThanOrEqual(1)
    expect(Math.min(long.left, long.right)).toBeGreaterThanOrEqual(2)
  })
}
