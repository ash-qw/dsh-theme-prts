import { expect, test } from '@playwright/test'

test('session numbers follow the visible order within each workspace or flat list', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.addInitScript(() => localStorage.setItem('dsh.ui.prts.v1', JSON.stringify({
    version: 12, enabled: true, bootAnimation: false,
  })))
  await page.goto('/tests/fixtures/rc7-harness.html')
  await expect(page.locator('[data-prts-session-row]')).toHaveCount(1)
  const tree = page.locator('[data-slot="sidebar.workspaces"] [role="tree"]')
  const session = id => `<span style="display:block"><div role="treeitem" aria-selected="false" data-row-key="session:${id}">
    <span class="title" data-test-session="${id}">${id}</span></div></span>`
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
      const attrs = nodes.attributes[nodes.parentIndex[node]].map(index => strings[index])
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
