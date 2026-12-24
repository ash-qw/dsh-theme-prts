import { expect, test } from '@playwright/test'

test('session numbers follow the visible order within each workspace or flat list', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.addInitScript(() => localStorage.setItem('dsh.ui.prts.v1', JSON.stringify({
    version: 12, enabled: true, bootAnimation: false,
  })))
  await page.goto('/tests/fixtures/rc7-harness.html')
  await expect(page.locator('[data-prts-session-row]')).toHaveCount(1)
  const tree = page.locator('[data-slot="sidebar.workspaces"] [role="tree"]')
  const session = id => `<span style="display:block"><div role="treeitem" aria-selected="false" data-row-key="session:${id}" data-test-session="${id}">
    <span class="title">${id}</span></div></span>`
  const workspace = (id, rows) => `<div><span style="display:block"><div role="treeitem" aria-expanded="true" data-row-key="workspace:${id}">
    <span class="projectText">${id}</span></div></span>${rows}</div>`
  const render = async html => tree.evaluate((node, html) => { node.innerHTML = html }, html)

  // Computed content only exposes counter(...). Read the resolved digits from layout.
  const cdp = await page.context().newCDPSession(page)
  const numbers = async () => {
    const { documents: [{ nodes, layout }], strings } = await cdp.send('DOMSnapshot.captureSnapshot', { computedStyles: [] })
    const result = {}
    for (const [i, text] of layout.text.entries()) {
      const node = layout.nodeIndex[i]
      if (text < 0 || strings[nodes.nodeName[node]] !== '::before') continue
      const attrs = nodes.attributes[nodes.parentIndex[nodes.parentIndex[node]]].map(index => strings[index])
      const key = attrs.indexOf('data-test-session')
      if (key >= 0) result[attrs[key + 1]] = strings[text]
    }
    return result
  }

  const children = `<div role="group">${workspace('child', session('a') + session('b'))}</div>`
  await render(workspace('parent', children + session('c') + session('d')) + workspace('other', session('e')))
  await expect.poll(numbers).toEqual({ a: '01', b: '02', c: '01', d: '02', e: '01' })
  await tree.evaluate(node => {
    const row = node.querySelector('[data-row-key="session:b"]')
    row.insertAdjacentHTML('beforeend', '<span aria-label="Pinned"><svg></svg></span>')
    node.querySelector('[data-row-key="session:a"]').parentElement.before(row.parentElement)
  })
  await expect.poll(numbers).toEqual({ a: '02', b: '01', c: '01', d: '02', e: '01' })
  await tree.locator('[role="group"]').evaluate(group => group.remove())
  await expect.poll(numbers).toEqual({ c: '01', d: '02', e: '01' })

  await render(Array.from('abcdefghij', session).join(''))
  await expect.poll(numbers).toMatchObject({ a: '01', b: '02', i: '09', j: '10' })
})

test('a scrolling title clips before the number and its drag image starts with readable text', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('dsh.ui.prts.v1', JSON.stringify({
    version: 12, enabled: true, bootAnimation: false,
  })))
  await page.goto('/tests/fixtures/rc7-harness.html')
  await page.addStyleTag({ content: `
    .title[data-marquee] { text-overflow: clip; }
    .title[data-marquee] > span { display: inline-block; transform: translateX(-60px); }
    .fixture_rowResting { display: inline-flex; }
  ` })
  await page.locator('[data-prts-session-row]').first().evaluate(first => {
    first.insertAdjacentHTML('afterend', `<div class="sessionRow" role="treeitem" draggable="true"
      data-row-key="session:drag" aria-selected="false">
      <span class="title" data-marquee><span>群聊 · 这是一个滚动中的长标题 Long session title to drag</span></span>
      <span class="fixture_rowResting"><span class="fixture_timestamp">24天</span></span>
      <span class="rowActions"><span><button type="button">…</button></span></span>
    </div>`)
  })
  const row = page.locator('[data-row-key="session:drag"]')
  const title = row.locator('[data-prts-row-title]')
  const number = row.locator('[data-prts-session-number]')
  await expect(number).toBeVisible()
  const bounds = await number.boundingBox()
  expect((await title.boundingBox()).x).toBeGreaterThanOrEqual(bounds.x + bounds.width)
  await expect(title).toHaveCSS('overflow', 'hidden')
  expect((await title.locator('span').boundingBox()).x).toBeLessThan(bounds.x)

  // Reproduce the host's inert clone outside the workspace's counter scope.
  await row.evaluate(node => {
    node.addEventListener('dragstart', () => {
      const image = document.createElement('div')
      image.inert = true
      image.setAttribute('aria-hidden', 'true')
      image.style.cssText = 'position:fixed;top:0;left:-500px;width:' + node.getBoundingClientRect().width + 'px'
      const copy = node.cloneNode(true)
      copy.removeAttribute('data-row-key')
      copy.setAttribute('data-prts-selection-target', 'true')
      image.append(copy)
      document.body.append(image)
    })
  })
  await row.dispatchEvent('dragstart')
  const copy = page.locator('body > [inert] > [data-prts-session-row]')
  await expect(copy).toHaveCSS('counter-set', 'prts-session 2')
  expect((await copy.boundingBox()).width).toBeCloseTo((await row.boundingBox()).width, 1)
  await expect(copy).not.toHaveAttribute('data-prts-selection-target')
  await expect(copy.locator('[data-marquee], [data-prts-session-time], button')).toHaveCount(0)
  const label = copy.locator('[data-prts-row-title]')
  await expect(label).toHaveCSS('text-overflow', 'ellipsis')
  await expect(label.locator('span')).toHaveCSS('display', 'inline')
  expect((await label.boundingBox()).width).toBeGreaterThan(100)
  await expect(title).toHaveAttribute('data-marquee', '')
  await expect(row.locator('[data-prts-session-time]')).toHaveText('24天')

  for (const edge of ['Before', 'After']) {
    await row.evaluate((node, edge) => { node.className = 'sessionRow fixture_drop' + edge }, edge)
    const marker = await row.evaluate((node, edge) => {
      const style = getComputedStyle(node, '::after')
      return [style.height, edge === 'Before' ? style.top : style.bottom]
    }, edge)
    expect(marker).toEqual(['2px', '-4px'])
  }
})
