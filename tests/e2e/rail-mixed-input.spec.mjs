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
  await page.mouse.move(6, y)
  await expect.poll(right).toBe(40)
  await page.mouse.move(32, y)
  expect(await launcher.evaluate(button => button.matches(':hover'))).toBe(true)
  await page.mouse.move(65, y)
  await expect.poll(right).toBe(12)
})
