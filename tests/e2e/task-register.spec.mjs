import { expect, test } from '@playwright/test'
import { loadCursorStyles } from '../helpers/cursor-browser.mjs'

test('the rc.4 task header keeps its title and adapts the English caption to the dock width', async ({ page }) => {
  await page.setContent(`<!doctype html><html data-dsh-prts><body>
    <section data-testid="todo-panel"><div>
      <button type="button" aria-expanded="false" style="width:100%">
        <span aria-hidden="true"></span>
        <span>任务</span>
        <span>1 已完成 · 2 进行中</span>
        <span aria-hidden="true">⌄</span>
      </button>
    </div></section>
  </body></html>`)
  await loadCursorStyles(page)
  const panel = page.getByTestId('todo-panel')
  const title = panel.getByText('任务', { exact: true })
  for (const width of [720, 320]) {
    await panel.evaluate((node, width) => { node.style.width = `${width}px` }, width)
    await expect(title).toBeVisible()
    const layout = await title.evaluate(node => {
      const caption = getComputedStyle(node, '::after')
      const title = node.getBoundingClientRect()
      const progress = node.nextElementSibling.getBoundingClientRect()
      return {
        caption: caption.display === 'none' ? '' : caption.content,
        fits: node.scrollWidth <= node.clientWidth,
        sideBySide: title.right <= progress.left && title.bottom > progress.top,
        stacked: title.bottom <= progress.top && title.left === progress.left,
      }
    })
    expect(layout.fits).toBe(true)
    if (width === 720) {
      expect(layout.caption).toContain('TASK REGISTER')
      expect(layout.sideBySide).toBe(true)
    } else {
      expect(layout.caption).toBe('')
      expect(layout.stacked).toBe(true)
    }
  }
})
