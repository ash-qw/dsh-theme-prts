import { test, expect } from '@playwright/test'

const organizerMode = page => page.getByRole('combobox', { name: '工作区整理模式' })
async function selectMode(page, name) {
  await organizerMode(page).click()
  await page.getByRole('option', { name, exact: true }).click()
  await expect(organizerMode(page)).toHaveText(name)
}

for (const width of [1440, 390]) {
  test(`workspace organizer saves presets and switches modes at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 810 })
    await page.addInitScript(() => {
      if (!localStorage.getItem('prtsFixtureNativeConfig')) localStorage.setItem('prtsFixtureNativeConfig',
        JSON.stringify({ revision: 1, value: { enabled: true, bootAnimation: false, sessionPreview: false } }))
    })
    await page.goto('/tests/fixtures/rc7-harness.html?native-forms&workspace-groups')
    const button = page.locator('[data-prts-organize]')
    const popup = page.locator('[data-prts-organizer]')
    const row = key => page.locator(`[data-row-key="workspace:${key}"]`)
    const header = page.locator('[data-sidebar-workspace-header]')
    await expect(header.locator(':scope > :first-child')).toHaveText('工作区')
    await expect(header.locator('[data-prts-organize] + [aria-label="Search sessions"]')).toBeVisible()
    const positions = () => header.evaluate(h => [...h.children]
      .filter(el => !el.hasAttribute('data-prts-organize')).map(el => el.getBoundingClientRect().x))
    const withOrganizer = await positions()
    const search = await header.locator('[aria-label="Search sessions"]').boundingBox()
    const organizer = await button.boundingBox()
    expect(search.x - organizer.x - organizer.width).toBe(6)
    const expectGlass = async selector => {
      const card = popup.locator(selector)
      await expect(card).toHaveCSS('backdrop-filter', /blur\(\d+px\)/)
      await expect(card).toHaveCSS('background-color', /rgba\(.+, 0\.\d+\)/)
    }
    await button.click()
    await expectGlass('[data-fold-main]')
    await expect(popup.locator('[data-fold=all] output')).toHaveText('1')
    await popup.locator('[data-times]').click()
    await expect(popup.locator('[data-fold-times]')).toBeInViewport()
    await expectGlass('[data-fold-times]')
    const times = popup.locator('[data-fold-times]')
    await expect(times.locator('[data-columns] span')).toHaveText(['时间范围', '保留', '收起'])
    await expect(times.locator('[data-keep]')).toHaveText(Array(6).fill('2'))
    await expect(times.locator('output')).toHaveText(Array(6).fill('0'))
    await expect(times.locator('[data-fold="5"]')).toHaveAccessibleName('近 5 分钟，保留 2 个工作区，收起 0 个工作区')
    expect(await times.evaluate(el => {
      const centers = row => [...row.children].slice(-2).map(cell => {
        const rect = cell.getBoundingClientRect()
        return rect.left + rect.width / 2
      })
      const columns = centers(el.querySelector('[data-columns]'))
      return el.scrollWidth <= el.clientWidth && [...el.querySelectorAll('[data-fold]')]
        .every(row => centers(row).every((x, i) => Math.abs(x - columns[i]) < 1))
    })).toBe(true)
    await page.keyboard.press('Escape')
    await popup.locator('[data-fold=all]').click()
    await expect(row('idle')).toHaveAttribute('aria-expanded', 'false')
    await expect(row('active')).toHaveAttribute('aria-expanded', 'true')
    await button.click()
    await popup.locator('[data-undo]').click()
    await expect(row('idle')).toHaveAttribute('aria-expanded', 'true')
    if (!await page.locator('[data-prts-rail-brand]').isVisible()) await page.locator('[data-prts-rail-launcher]').click()
    await page.locator('[data-prts-rail-brand]').click()
    await page.getByRole('tab', { name: '辅助功能' }).click()
    const manager = page.locator('[data-prts-preset-manager]')
    const add = manager.locator('[data-add]')
    const editor = manager.locator('dialog')
    const title = editor.locator('[name=title]')
    await expect(organizerMode(page)).toHaveText('常规模式')
    await organizerMode(page).click()
    await expect(page.getByRole('option')).toHaveText(['关闭', '常规模式', '仅预设模式'])
    await expect(page.getByRole('option', { name: '仅预设模式' })).toBeDisabled()
    await page.keyboard.press('Escape')
    await add.click()
    await expect(editor).toHaveAccessibleName('新建预设')
    await expect(title).toBeFocused()
    expect(await editor.evaluate(node => node.matches(':modal') && node.scrollWidth <= node.clientWidth)).toBe(true)
    await title.fill('全部收起')
    await manager.getByRole('combobox').click()
    await page.getByRole('option', { name: '收起全部工作区' }).click()
    await manager.locator('[name=running]').uncheck()
    await manager.locator('[type=submit]').click()
    await expect(editor).toBeHidden()
    const edit = manager.getByRole('button', { name: '编辑 全部收起' })
    await expect(edit).toBeFocused()
    await expect(manager.locator('[data-list] strong')).toHaveText('全部收起')
    await expect(manager.locator('[data-list] td span')).toHaveText(['待处理'])
    expect(await manager.evaluate(node => node.scrollWidth <= node.clientWidth)).toBe(true)
    await edit.click()
    await expect(editor).toHaveAccessibleName('编辑预设')
    await expect(title).toHaveValue('全部收起')
    await title.fill('放弃编辑')
    await editor.getByRole('combobox').click()
    await page.keyboard.press('Escape')
    await expect(editor).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(editor).toBeHidden()
    await expect(edit).toBeFocused()
    await expect(manager.locator('[data-list] strong')).toHaveText('全部收起')
    await selectMode(page, '关闭')
    await expect(manager).toBeHidden()
    await expect(button).toHaveCount(0)
    expect(await positions()).toEqual(withOrganizer)
    await selectMode(page, '常规模式')
    await expect(manager.locator('[data-list] strong')).toHaveText('全部收起')
    await page.reload()
    await button.click()
    await expect(popup.locator('[data-fold=preset-0] output')).toHaveText('2')
    await popup.locator('[data-fold=preset-0]').click()
    await expect(row('active')).toHaveAttribute('aria-expanded', 'false')
    await expect(row('idle')).toHaveAttribute('aria-expanded', 'false')
  })
}

test('the recent submenu dismisses on mouse exit and cancels dismissal on re-entry', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('prtsFixtureNativeConfig', JSON.stringify({
    revision: 1, value: { enabled: true, bootAnimation: false, sessionPreview: false },
  })))
  await page.goto('/tests/fixtures/rc7-harness.html?native-forms&workspace-groups')
  const trigger = page.locator('[data-prts-organize]')
  const recent = page.locator('[data-times]')
  const times = page.locator('[data-fold-times]')
  const main = page.locator('[data-fold-main]')
  await trigger.click()
  await recent.hover()
  await expect(times).toBeVisible()
  await main.locator('[data-fold=all]').hover()
  await expect(times).toBeHidden({ timeout: 1200 })
  await expect(main).toBeVisible()
  await expect(recent).toHaveAttribute('aria-expanded', 'false')

  await recent.hover()
  await times.locator('[data-fold="15"]').hover()
  await page.mouse.move(1200, 700)
  await expect(times).toBeHidden({ timeout: 1200 })
  await expect(main).toBeVisible()

  await recent.hover()
  await main.locator('legend').hover()
  await recent.hover()
  await page.waitForTimeout(450)
  await expect(times).toBeVisible()
  await times.locator('[data-back]').click()
  await expect(times).toBeHidden()
  await expect(recent).toBeFocused()
})

test('the recent submenu stays open across the main menu padding and diagonal mouse paths', async ({ page }) => {
  await page.setViewportSize({ width: 1450, height: 806 })
  await page.addInitScript(() => {
    localStorage.setItem('prtsFixtureNativeConfig', JSON.stringify({ revision: 1,
      value: { enabled: true, bootAnimation: false, sessionPreview: false } }))
    localStorage.setItem('dsh.ui.prts.workspace.visits', JSON.stringify({ idle: Date.now() - 4 * 3600000 }))
  })
  await page.goto('/tests/fixtures/rc7-harness.html?native-forms&workspace-groups')
  const trigger = page.locator('[data-prts-organize]')
  const recent = page.locator('[data-times]')
  const times = page.locator('[data-fold-times]')
  const idle = page.locator('[data-row-key="workspace:idle"]')
  await trigger.click()
  await recent.hover()
  const entry = await recent.boundingBox()
  const panel = await times.boundingBox()
  // Real pointers cross the padding, unlike a direct Playwright locator click.
  await page.mouse.move(panel.x - 3, entry.y + entry.height / 2, { steps: 16 })
  await expect(times).toBeVisible({ timeout: 500 })
  await page.mouse.move(panel.x + 10, entry.y + entry.height / 2, { steps: 5 })
  await times.locator('[data-fold="5"] output').click()
  await expect(idle).toHaveAttribute('aria-expanded', 'false')
  await trigger.click()
  await page.locator('[data-undo]').click()
  await expect(idle).toHaveAttribute('aria-expanded', 'true')
  await trigger.click()
  await recent.click()
  const target = await times.getByLabel('自定义分钟数').boundingBox()
  await page.mouse.move(target.x + 12, target.y + target.height / 2, { steps: 36 })
  await expect(times).toBeVisible({ timeout: 500 })
  await page.mouse.down()
  await page.mouse.up()
  await expect(times.getByLabel('自定义分钟数')).toBeFocused()
  await times.locator('[data-fold=custom]').click()
  await expect(idle).toHaveAttribute('aria-expanded', 'false')
})

test('recent usage follows background runs, completion and manual expansion without reopening collapsed groups', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('prtsFixtureNativeConfig', JSON.stringify({ revision: 1,
      value: { enabled: true, bootAnimation: false, sessionPreview: false } }))
    localStorage.setItem('dsh.ui.prts.workspace.visits', JSON.stringify({ idle: Date.now() - 3600000 }))
    localStorage.setItem('dsh.ui.prts.workspace.protect', JSON.stringify({ running: false }))
  })
  await page.goto('/tests/fixtures/rc7-harness.html?native-forms&workspace-groups')
  const trigger = page.locator('[data-prts-organize]')
  const row = page.locator('[data-row-key="workspace:idle"]')
  const count = minutes => page.locator(`[data-fold="${minutes}"] output`)
  const run = running => page.evaluate(value => {
    const { sessionStatus } = window.__PRTS_FIXTURE_RUNTIME__
    sessionStatus.set(new Map(sessionStatus.getSnapshot()).set('fixture-child', { running: value }))
  }, running)
  const visit = () => page.evaluate(() => JSON.parse(localStorage.getItem('dsh.ui.prts.workspace.visits')).idle)
  await trigger.click()
  await page.locator('[data-times]').click()
  await expect(count(5)).toHaveText('1')
  await run(true)
  await expect(count(5)).toHaveText('0')
  await expect(count(15)).toHaveText('0')
  await trigger.click()
  const old = await visit()
  await run(false)
  await expect.poll(visit).toBeGreaterThan(old)
  const ended = await visit()
  await trigger.click()
  await page.locator('[data-times]').click()
  await expect(count(5)).toHaveText('0')
  await page.clock.setFixedTime(new Date(ended + 6 * 60000))
  await expect(count(5)).toHaveText('1')
  await expect(count(15)).toHaveText('0')
  await expect(page.locator('[data-fold="5"] [data-keep]')).toHaveText('1')
  await expect(page.locator('[data-fold="15"] [data-keep]')).toHaveText('2')
  await page.getByLabel('自定义分钟数').fill('4')
  const apply = page.locator('[data-fold=custom]')
  await expect(apply).toHaveAccessibleName('应用自定义 4 分钟，保留 1 个工作区，收起 1 个工作区')
  await apply.click()
  await expect(row).toHaveAttribute('aria-expanded', 'false')
  await run(true)
  await trigger.click()
  await page.locator('[data-times]').click()
  await expect(count(15)).toHaveText('0')
  await expect(page.locator('[data-fold="15"] [data-keep]')).toHaveText('1')
  await expect(row).toHaveAttribute('aria-expanded', 'false')
  await trigger.click()
  await row.locator('.title').click()
  await expect(row).toHaveAttribute('aria-expanded', 'true')
  await expect.poll(visit).toBeGreaterThan(ended)
})

test('presets-only mode persists, runs one preset directly, offers several and resets on last deletion', async ({ page }) => {
  await page.addInitScript(() => {
    if (!localStorage.getItem('prtsFixtureNativeConfig')) localStorage.setItem('prtsFixtureNativeConfig',
      JSON.stringify({ revision: 1, value: { enabled: true, bootAnimation: false,
        workspacePresets: '[{"name":"专注","mode":"current","unread":true}]' } }))
  })
  await page.goto('/tests/fixtures/rc7-harness.html?native-forms&workspace-groups')
  const settings = async () => {
    await page.locator('[data-prts-rail-brand]').click()
    await page.getByRole('tab', { name: '辅助功能' }).click()
  }
  const close = () => page.locator('[data-prts-theme-settings-close]').click()
  const manager = page.locator('[data-prts-preset-manager]')
  const mode = organizerMode(page)
  const trigger = page.locator('[data-prts-organize]')
  const popup = page.locator('[data-prts-organizer]')
  const notice = page.locator('[data-prts-organizer-notice]')
  const idle = page.locator('[data-row-key="workspace:idle"]')
  await settings()
  await selectMode(page, '关闭')
  await selectMode(page, '仅预设模式')
  await expect(page.locator('#prts-organizer-note')).toContainText('直接执行「专注」')
  await close()
  await expect(trigger).toHaveAttribute('title', /专注/)
  await page.reload()
  await trigger.click()
  await expect(popup).toHaveCount(0)
  await expect(idle).toHaveAttribute('aria-expanded', 'false')
  await expect(notice).toContainText('已收起 1 个工作区')
  await notice.getByRole('button', { name: '撤销' }).click()
  await expect(idle).toHaveAttribute('aria-expanded', 'true')
  await settings()
  await manager.locator('[data-add]').click()
  await manager.locator('input[name=title]').fill('保留最近使用')
  await manager.getByRole('combobox').click()
  await page.getByRole('option', { name: '保留最近使用的工作区' }).click()
  await manager.locator('[type=submit]').click()
  await expect(manager.locator('[data-list] strong')).toHaveText(['专注', '保留最近使用'])
  await close()
  await trigger.click()
  await expect(popup.locator('button')).toHaveCount(2)
  await expect(popup.locator('[data-fold=preset-1]')).toBeDisabled()
  await expect(popup.locator('[data-fold=preset-1] small')).toContainText('保留条件')
  await popup.locator('[data-fold=preset-0]').click()
  await expect(idle).toHaveAttribute('aria-expanded', 'false')
  await settings()
  await manager.locator('[data-remove]').last().click()
  await expect(mode).toHaveText('仅预设模式')
  await manager.locator('[data-remove]').click()
  await expect(mode).toHaveText('常规模式')
  await close()
  await trigger.click()
  await expect(popup.locator('[data-fold=all]')).toBeVisible()
})

test('collapsing and reopening the sidebar keeps the preview to the right of the workspace title', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('prtsFixtureNativeConfig', JSON.stringify({
    revision: 1, value: { enabled: true, bootAnimation: false, sessionPreview: true },
  })))
  await page.goto('/tests/fixtures/rc7-harness.html?native-forms&workspace-groups')
  const header = page.locator('[data-sidebar-workspace-header]')
  const title = header.getByText('工作区', { exact: true })
  const trigger = header.locator('[data-prts-session-summary-trigger="ongoing"]')
  const organize = header.locator('[data-prts-organize]')
  await expect(trigger).toBeVisible()
  await header.evaluate(h => {
    h.closest('.pI_x6G_frame').style.gridTemplateColumns = '360px minmax(0,1fr) 0px'
    h.insertAdjacentHTML('beforeend', '<span class="native_picker"></span>')
  })
  for (let i = 0; i < 2; i++) {
    // DSH retains the header, action cluster and empty picker mount in rail mode.
    await header.evaluate(h => {
      h.querySelector('[data-prts-session-summary-label]').remove()
      h.querySelector('[aria-label="Search sessions"]').remove()
    })
    await expect(header.locator('[data-prts-session-summary]')).toHaveCount(0)
    await expect(organize).toHaveCount(0)
    await header.evaluate(h => {
      h.querySelector('[aria-label="Workspace options"]').insertAdjacentHTML('beforebegin',
        '<span>工作区</span><button type="button" aria-label="Search sessions">⌕</button>')
    })
    await expect(title).toHaveAttribute('data-prts-session-summary-label', '')
    await expect(trigger).toBeVisible()
    await expect(organize).toBeVisible()
    await expect(header.locator('[data-prts-session-summary-label] + [data-prts-session-summary] + [data-prts-organize]')).toHaveCount(1)
    const labelBox = await title.boundingBox()
    const previewBox = await trigger.boundingBox()
    expect(previewBox.x).toBeGreaterThanOrEqual(labelBox.x + labelBox.width)
    expect(Math.abs(previewBox.y + previewBox.height / 2 - labelBox.y - labelBox.height / 2)).toBeLessThan(1)
    await trigger.hover()
    await expect(header.locator('[data-prts-session-summary-popover="ongoing"]')).toBeVisible()
    await page.mouse.move(600, 300)
  }
})

test('three status counts share a narrow sidebar with the native toolbar and both tray directions', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('prtsFixtureNativeConfig', JSON.stringify({
    revision: 1, value: { enabled: true, bootAnimation: false, sessionPreview: true },
  })))
  await page.goto('/tests/fixtures/rc7-harness.html?native-forms&workspace-groups')
  const header = page.locator('[data-sidebar-workspace-header]')
  const organize = header.locator('[data-prts-organize]')
  const statuses = header.locator('[data-prts-session-summary-trigger]')
  await expect(organize).toBeVisible()
  // Match the native title, three 28px actions and trailing gap at a fixed viewport size.
  await page.addStyleTag({ content: `
    .workspaceSectionHeader { position:fixed !important; top:90px; left:62px; width:247px; padding-inline:12px 5px;
      box-sizing:border-box; gap:4px; justify-content:flex-end }
    .workspaceSectionHeader > span:first-child { white-space:nowrap; overflow:hidden; font-size:14px }
    .workspaceSectionHeader > button { width:28px; height:28px; flex:none; padding:0 }
  ` })
  await header.evaluate(node => {
    node.insertAdjacentHTML('beforeend', '<button type="button" aria-label="New workspace">+</button>')
    const { sessionList, sessionStatus } = window.__PRTS_FIXTURE_RUNTIME__
    const snapshot = sessionList.getSnapshot(), byId = { ...snapshot.byId }
    const current = new Map(sessionStatus.getSnapshot())
    for (let i = 0; i < 12; i++) {
      for (const [kind, status] of Object.entries({
        review: { pendingInteraction: { kind: 'approval' } }, done: { completionUnread: true },
      })) {
        const id = kind + i
        byId[id] = { id, displayTitle: id }
        current.set(id, status)
      }
    }
    sessionList.set({ ...snapshot, byId })
    sessionStatus.set(current)
  })
  await expect(statuses).toHaveCount(3)
  const checkHeader = async wrapped => {
    const result = await header.evaluate(h => {
      const title = h.querySelector('[data-prts-session-summary-label]')
      const controls = [...h.querySelectorAll(':scope > button, [data-prts-session-summary-trigger]')]
      const boxes = controls.map(b => b.getBoundingClientRect())
      const covered = controls.flatMap((b, i) => {
        const r = boxes[i]
        const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)
        return b.contains(hit) ? [] : [[b.getAttribute('aria-label'), r.x, r.y, hit?.outerHTML.slice(0, 100)]]
      })
      const button = h.querySelector('[data-prts-organize]').getBoundingClientRect()
      const counts = [...h.querySelectorAll('[data-prts-session-summary-trigger]')]
      return { covered, titleFits: title.scrollWidth <= title.clientWidth, overflow: h.scrollWidth > h.clientWidth,
        sameRow: [...h.querySelectorAll(':scope > button')].every(b => b.getBoundingClientRect().top === button.top),
        wrapped: counts.every(b => b.getBoundingClientRect().top >= button.bottom) }
    })
    expect(result).toEqual({ covered: [], titleFits: true, overflow: false, sameRow: true, wrapped })
  }
  for (const width of [247, 263, 400, 210, 247]) {
    await header.evaluate((h, w) => {
      h.closest('.pI_x6G_frame').style.gridTemplateColumns = (w + 40) + 'px minmax(0,1fr) 0px'
      h.style.width = w + 'px'
    }, width)
    await checkHeader(width < 400)
  }
  for (const above of [false, true]) {
    await header.evaluate((h, above) => { h.style.top = above ? '865px' : '90px' }, above)
    for (const state of ['ongoing', 'warning', 'done']) {
      await header.locator(`[data-prts-session-summary-trigger="${state}"]`).hover()
      const tray = header.locator(`[data-prts-session-summary-popover="${state}"]`)
      await expect(tray).toBeVisible()
      expect(await tray.evaluate(t => t.hasAttribute('data-prts-summary-above'))).toBe(above)
      await checkHeader(true)
    }
    await organize.click()
    await expect(page.locator('[data-prts-organizer]')).toBeVisible()
    await expect(header.locator('[data-prts-session-summary-popover]:visible')).toHaveCount(0)
    await page.keyboard.press('Escape')
  }
})
