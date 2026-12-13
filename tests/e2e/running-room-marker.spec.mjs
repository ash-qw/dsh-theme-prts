import {test,expect} from '@playwright/test'

test('running room marker renders inside the native SVG and restores it when the state changes',async({page})=>{
  await page.addInitScript(()=>localStorage.setItem('dsh.ui.prts.v1',JSON.stringify({version:12,enabled:true,bootAnimation:false})))
  await page.goto('/tests/fixtures/rc7-harness.html')
  const icon=page.locator('[data-session-id="fixture-session"] svg[data-state]').first()
  const marker=icon.locator('[data-prts-running-marker]')
  await expect(marker.locator('text')).toHaveText('A')
  await expect(marker.locator('circle')).toHaveCSS('animation-name','prts-running-room-orbit')
  await expect(icon.locator(':scope > g:not([data-prts-running-marker])')).toBeHidden()
  await page.emulateMedia({reducedMotion:'reduce'})
  await expect(marker.locator('circle')).toHaveCSS('animation-name','prts-running-room-orbit')
  await expect(marker.locator('circle')).toHaveCSS('animation-duration','2.4s')
  await expect(page.locator('[data-prts-session-summary-trigger="ongoing"] [data-prts-running-marker] circle')).toHaveCSS('animation-name','prts-running-room-orbit')
  await icon.evaluate(el=>el.setAttribute('data-state','warning'))
  await expect(marker).toHaveCount(0)
  await expect(icon.locator(':scope > g')).toBeVisible()
  await icon.evaluate(el=>el.setAttribute('data-state','ongoing'))
  await expect(marker).toHaveCount(1)
})

test('running room marker replaces the RC span spinner without changing its layout slot', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('dsh.ui.prts.v1', JSON.stringify({ version: 12, enabled: true, bootAnimation: false })))
  await page.goto('/tests/fixtures/rc7-harness.html')
  const row = page.locator('[data-session-id="fixture-session"]')
  await row.locator('svg[data-state="ongoing"]').evaluate(svg => {
    const slot = document.createElement('span')
    slot.style.cssText = 'display:inline-flex;align-items:center;justify-content:center;width:16px;height:20px'
    slot.innerHTML = `<span data-state="ongoing" aria-hidden="true" style="display:inline-block;flex:none;width:14px;height:14px">
      <span data-native-track></span><span data-native-rotor></span>
    </span><span style="position:absolute;clip-path:inset(50%)">运行中</span>`
    svg.replaceWith(slot)
  })
  const spinner = row.locator('span[data-state]')
  const marker = spinner.locator('svg [data-prts-running-marker]')
  await expect(marker.locator('circle')).toHaveCSS('animation-name', 'prts-running-room-orbit')
  await expect(spinner.locator('[data-native-rotor]')).toHaveCSS('display', 'none')
  await expect(spinner).toHaveCSS('width', '14px')
  await expect(spinner.locator('svg')).toHaveCSS('width', '20px')
  await spinner.evaluate(el => el.setAttribute('data-state', 'idle'))
  await expect(spinner.locator('svg')).toHaveCount(0)
  await expect(spinner.locator('[data-native-rotor]')).not.toHaveCSS('display', 'none')
})
