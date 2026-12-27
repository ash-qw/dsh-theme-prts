import { test, expect, request } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { dshRange, matchesDshRange } from '../helpers/dsh-versions.mjs'

const state = process.env.PRTS_RC030_STATE
const origin = process.env.PRTS_LIVE_URL || 'http://127.0.0.1:3080'
const pkg = '@ash-qw/dsh-theme-prts'

test.use({ locale: 'zh-CN', storageState: state || undefined })
async function openThemeSettings(page) {
  await page.locator('[data-prts-startup]').waitFor({ state: 'hidden' })
  if (await page.locator('[data-sidebar-collapsed]').count()) {
    await page.getByRole('button', { name: '打开侧边栏', exact: true }).click()
  }
  await page.locator('[data-slot="sidebar.settings"]').getByRole('button', { name: '账号菜单' }).click()
  await page.getByRole('menuitem', { name: '设置', exact: true }).click()
  const shell = page.locator('[data-shortcut-modal="settings"]')
  await shell.locator('nav').getByRole('button', { name: 'P.R.T.S.', exact: true }).click()
  const toggle = page.locator('[data-prts-plugin-settings]:visible').getByRole('switch', { name: '启用 P.R.T.S. 主题', exact: true })
  return { shell, toggle }
}

test('DSH RC serves the installed theme, its two settings entries and authenticated asset APIs @live', async ({ page }) => {
  test.skip(!state, 'Requires an authenticated RC Web profile with the plugin loaded and onboarding complete')
  const anonymous = await request.newContext({ storageState: { cookies: [], origins: [] } })
  try {
    for (const asset of ['avatars', 'backgrounds', 'emblems']) {
      const url = new URL('/prts-theme-api/' + asset + '/configuration', origin).href
      expect((await anonymous.get(url)).status()).toBe(401)
      const response = await page.request.get(url)
      expect(response.status()).toBe(200)
      expect(await response.json()).toHaveProperty('revision')
    }
  } finally {
    await anonymous.dispose()
  }

  const bundle = page.waitForResponse(response => {
    const url = new URL(response.url())
    return url.pathname === '/plugins/' && decodeURIComponent(url.search).includes(pkg + '/client.js')
  })
  await page.goto(origin)
  const source = await readFile(new URL('../../lib/client.js', import.meta.url), 'utf8')
  expect((await (await bundle).text()).includes(source.trimEnd())).toBe(true)
  const version = await page.evaluate(() => window.__DSH_BOOT__?.release?.version)
  expect(matchesDshRange(version), `DSH ${version} must satisfy ${dshRange}`).toBe(true)
  const { shell, toggle } = await openThemeSettings(page)
  await expect(toggle).toBeEnabled()
  await page.keyboard.press('Escape')
  await expect(shell).toBeHidden()
  await page.locator('[data-slot="sidebar"]').getByRole('button', { name: '插件', exact: true }).click()
  await page.locator(`[data-plugin-package="${pkg}"]`).getByRole('button', { name: version.startsWith('0.3.') ? '查看 ' + pkg : pkg, exact: true }).click()
  await page.locator('[data-plugin-detail]').getByRole('button', { name: '配置 ' + pkg, exact: true }).click()
  await expect(toggle).toBeEnabled()
})


test('disabling P.R.T.S. restores the native appearance in the open RC settings dialog @live', async ({ page }) => {
  test.skip(!state || process.env.PRTS_RC030_TOGGLE !== '1', 'Requires an enabled theme on a disposable RC profile')
  await page.goto(origin)
  const { shell, toggle } = await openThemeSettings(page)
  await expect(toggle).toBeChecked()
  const status = shell.locator('[data-prts-plugin-settings]').getByRole('status')
  // Observe the same click after React's handler and before the asynchronous save completes.
  const observation = await toggle.evaluateHandle(button => {
    const result = { nativeOnClick: false }
    window.addEventListener('click', () => {
      result.nativeOnClick = button.isConnected && !document.documentElement.hasAttribute('data-dsh-prts')
    }, { once: true })
    return result
  })
  await toggle.click()
  expect(await observation.evaluate(result => result.nativeOnClick)).toBe(true)
  await expect(toggle).not.toBeChecked()
  await expect(shell).toBeVisible()
  await expect(toggle).toBeFocused()
  const nativePosition = await toggle.boundingBox()
  await expect(status).toBeEmpty()
  expect(await toggle.boundingBox()).toEqual(nativePosition)
  await expect(toggle).toBeFocused()

  await page.reload()
  const reopened = await openThemeSettings(page)
  await expect(reopened.toggle).not.toBeChecked()
  await reopened.toggle.click()
  await expect(reopened.toggle).toBeChecked()
  await expect(page.locator('html[data-dsh-prts]')).toHaveCount(1)
})
