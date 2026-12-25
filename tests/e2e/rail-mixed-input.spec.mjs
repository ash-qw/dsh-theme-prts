import {test,expect} from '@playwright/test'
for(const width of [520,640,641]) test('mouse navigation with touch capability at '+width,async({page})=>{
 await page.setViewportSize({width,height:800})
 await page.addInitScript(()=>{
  Object.defineProperty(navigator,'maxTouchPoints',{get:()=>10})
  localStorage.setItem('dsh.ui.prts.v1',JSON.stringify({version:8,enabled:true,bootAnimation:false,railDefaultHidden:false}))
 })
 await page.goto('/tests/fixtures/rc7-harness.html')
 const root=page.locator('html'),launcher=page.locator('[data-prts-rail-launcher]')
 await expect(root).toHaveAttribute('data-prts-rail-mode','overlay')
 await launcher.click()
 await expect(root).toHaveAttribute('data-prts-rail-open','')
 await page.keyboard.press('Escape')
 await expect(root).not.toHaveAttribute('data-prts-rail-open')
 await launcher.focus()
 await page.keyboard.press('Enter')
 await expect(root).toHaveAttribute('data-prts-rail-open','')
})

test('the desktop edge tab slides in without resizing or intercepting the sidebar at rest', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('dsh.ui.prts.v1', JSON.stringify({
    version: 12, enabled: true, bootAnimation: false, railDefaultHidden: true,
  })))
  await page.goto('/tests/fixtures/rc7-harness.html')
  const launcher = page.locator('[data-prts-rail-launcher]')
  const right = () => launcher.evaluate(button => button.getBoundingClientRect().right)
  await expect.poll(right).toBe(12)
  const y = await launcher.evaluate(button => {
    const rect = button.getBoundingClientRect()
    return rect.top + rect.height / 2
  })
  expect(await launcher.evaluate((button, y) => ({
    width: button.offsetWidth, inside: button.contains(document.elementFromPoint(10, y)),
    outside: button.contains(document.elementFromPoint(18, y)),
  }), y)).toEqual({ width: 40, inside: true, outside: false })
  await expect(launcher.locator('[data-prts-rail-gesture-cue]')).toBeHidden()
  const label = launcher.locator('span')
  await expect(label).toHaveCSS('opacity', '0')
  await page.mouse.move(6, y)
  await expect.poll(right).toBe(40)
  await expect(label).toHaveCSS('opacity', '1')
  await page.mouse.move(32, y)
  expect(await launcher.evaluate(button => button.matches(':hover'))).toBe(true)
  await page.mouse.move(65, y)
  await expect.poll(right).toBe(12)
})

for (const mode of ['overlay', 'docked']) {
  test(`collapsed DSH workspace and account buttons receive clicks with the PRTS rail ${mode}`, async ({ page }) => {
    await page.addInitScript(mode => localStorage.setItem('dsh.ui.prts.v1', JSON.stringify({
      version: 12, enabled: true, bootAnimation: false, railDefaultHidden: mode === 'overlay',
    })), mode)
    await page.goto('/tests/fixtures/rc2-harness.html')
    const root = page.locator('html')
    await expect(root).toHaveAttribute('data-prts-rail-mode', mode)
    const frame = page.locator('[data-prts-region="frame"]')
    await frame.evaluate(node => {
      // DSH keeps both display:contents slots mounted and swaps in 36px controls.
      // Put search alongside the edge tab to test their actual hit targets.
      node.dataset.sidebarCollapsed = 'true'
      node.style.gridTemplateColumns = '56px minmax(0, 1fr) 0px'
      const sidebar = node.querySelector('[data-slot="sidebar"]')
      sidebar.innerHTML = `
        <div style="display:flex; flex-direction:column">
          <div data-slot="sidebar.workspaces">
            <div style="margin-top:calc(50vh - 80px)">
              <div data-sidebar-workspace-header><button aria-label="Add workspace">+</button></div>
              <div style="margin-top:12px"><button aria-label="Search sessions">⌕</button></div>
              <div data-sidebar-list-area></div>
            </div>
          </div>
          <div data-slot="sidebar.settings">
            <div data-slot="settings.launcher"><button aria-label="Account menu">…</button></div>
          </div>
        </div>`
      for (const button of sidebar.querySelectorAll('button')) {
        Object.assign(button.style, { width: '36px', height: '36px' })
        button.addEventListener('click', () => { node.dataset.clicked = button.ariaLabel })
      }
    })
    for (const name of ['Add workspace', 'Search sessions', 'Account menu']) {
      const button = frame.getByRole('button', { name, exact: true })
      await expect(button).toHaveCSS('pointer-events', 'auto')
      await button.click()
      await expect(frame).toHaveAttribute('data-clicked', name)
    }
    await expect(root).not.toHaveAttribute('data-prts-rail-open')
    if (mode === 'overlay') {
      await page.locator('[data-prts-rail-launcher]').click()
      await expect(root).toHaveAttribute('data-prts-rail-open', '')
    }
  })
}
