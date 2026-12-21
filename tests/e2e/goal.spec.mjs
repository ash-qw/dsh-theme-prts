import { expect, test } from '@playwright/test'

const phase = 'data-prts-goal-phase'
const eject = '[data-prts-goal-eject]'

// DSH 0.3 GoalBar keeps the same dock and bar while replacing their contents
// for InlineEditor. Only the host changes the goal, including removing it.
async function mount(page, { width = 1440, scheme = 'dark', motion = 'reduced' } = {}) {
  await page.setViewportSize({ width, height: 840 })
  await page.addInitScript(motion => localStorage.setItem('prtsFixtureNativeConfig', JSON.stringify({
    revision: 1, value: { enabled: true, bootAnimation: false, motion },
  })), motion)
  await page.goto('/tests/fixtures/rc7-harness.html?native-forms')
  await page.evaluate(scheme => window.__PRTS_FIXTURE_RUNTIME__.theme.setTheme(scheme), scheme)
  await expect(page.locator('html')).toHaveAttribute('data-prts-scheme', scheme)
  await page.addStyleTag({ content: `
    #goal-probe {position:fixed;top:116px;left:18px;z-index:60;width:${width === 320 ? 249 : 719}px;font-size:13px}
    .host_dock,.host_bar {box-sizing:border-box;width:100%;margin:0 auto}
    .host_bar {display:flex;position:relative;isolation:isolate;align-items:center;gap:10px;height:36px;padding:4px 5px 4px 12px}
    .host_bar::before {content:'';position:absolute;inset:0;z-index:-1;pointer-events:none;background:rgba(48,49,54,.64)}
    .host_goalGlyph,.host_actions {display:inline-flex;flex:none;align-items:center;gap:8px}
    .host_label {flex:none;font-size:13px;line-height:24px}
    .host_objective,.host_error {flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
    .host_editBar {height:auto;min-height:36px;align-items:flex-end}
    .host_editor {box-sizing:border-box;flex:1 1 auto;min-width:0;min-height:28px;max-height:127px;padding:3px 8px;line-height:20px}
    .host_iconBtn {display:inline-flex;align-items:center;justify-content:center;width:28px;height:28px;padding:0;border:0}
  ` })
  await page.evaluate(() => {
    const seat = document.createElement('div')
    seat.id = 'goal-probe'
    seat.dataset.conversationSession = 'first'
    seat.setAttribute('data-composer-seat', '')
    seat.innerHTML = `<div data-slot="conversation.input.dock" data-plugin="@deepseek-ai/dsh-client-ui-goal">
      <div class="host_dock" data-goal-bar><div class="host_bar"></div></div></div>`
    const bar = seat.querySelector('.host_bar')
    seat.goalAnimations = []
    seat.addEventListener('animationstart', event => {
      if (event.animationName.startsWith('prts-goal-')) seat.goalAnimations.push(event.animationName)
    })
    const icon = name => `<svg width="14" height="14" aria-hidden="true" data-icon="dsw-icon-${name}-outline-regular">
      <use href="#dsw-icon-${name}-outline-regular"/></svg>`
    const button = (name, label) => `<button type="button" class="host_iconBtn" aria-label="${label}">${icon(name)}</button>`
    let objective = '核验第三版目标栏布局，确保长正文不会覆盖操作区。'.repeat(5)
    let label = '进行中的目标'
    function display() {
      bar.className = 'host_bar'
      bar.innerHTML = `<span class="host_goalGlyph">${icon('goal')}</span><span class="host_label"></span>
        <span class="host_objective"></span><div class="host_actions">${button('edit', '编辑目标')}${button('trash', '清除目标')}${button('pause', '暂停目标')}</div>`
      bar.children[2].textContent = objective
      const [edit, clear, toggle] = bar.querySelectorAll('button')
      const update = next => {
        label = next
        bar.children[1].textContent = label
        const active = label === '进行中的目标'
        toggle.setAttribute('aria-label', active ? '暂停目标' : '恢复目标')
        toggle.innerHTML = icon(active ? 'pause' : 'play')
      }
      update(label)
      toggle.onclick = () => update(label === '进行中的目标' ? '已暂停的目标' : '进行中的目标')
      clear.onclick = () => {
        for (const button of bar.querySelectorAll('button')) button.disabled = true
        queueMicrotask(() => bar.parentElement.remove())
      }
      edit.onclick = () => {
        bar.classList.add('host_editBar')
        bar.innerHTML = `<textarea class="host_editor" aria-label="目标内容" rows="2"></textarea>
          <div class="host_actions">${button('check', '保存目标')}${button('close', '取消编辑')}</div>`
        const input = bar.querySelector('textarea')
        input.value = objective
        input.focus()
        const [save, cancel] = bar.querySelectorAll('button')
        const submit = () => {
          if (save.disabled || !input.value.trim()) return
          save.disabled = cancel.disabled = true
          queueMicrotask(() => { objective = input.value.trim(); display() })
        }
        save.onclick = submit
        cancel.onclick = display
        input.onkeydown = event => {
          if (event.key === 'Escape') display()
          if (event.key !== 'Enter' || event.shiftKey || event.isComposing || event.keyCode === 229) return
          event.preventDefault()
          submit()
        }
      }
    }
    display()
    document.querySelector('[data-prts-region="operation"]').append(seat)
  })
  const goal = page.locator('[data-goal-bar]')
  await expect(goal).toHaveAttribute(phase, 'active')
  return goal
}

// Check the actual fields and hit targets, including the extra native error
// sibling that appears between the objective/editor and the action group.
const layout = goal => goal.evaluate(dock => {
  const bar = dock.firstElementChild
  const bounds = bar.getBoundingClientRect()
  const rects = [...bar.querySelectorAll('.host_label,.host_objective,textarea,[role=alert],button')].map(node => node.getBoundingClientRect())
  return {
    overflow: bar.scrollWidth > bar.clientWidth + 1 || rects.some(r => r.width < 1 || r.height < 1 ||
      r.left < bounds.left - 1 || r.right > bounds.right + 1 || r.top < bounds.top - 1 || r.bottom > bounds.bottom + 1),
    overlap: rects.some((a, i) => rects.slice(i + 1).some(b =>
      Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 1)),
  }
})
const fits = { overflow: false, overlap: false }
const animations = goal => goal.locator('.host_bar').evaluate(bar =>
  [null, '::before', '::after'].map(part => getComputedStyle(bar, part).animationName))
const played = page => page.locator('#goal-probe').evaluate(seat => seat.goalAnimations.slice().sort())
const cardState = goal => goal.locator('.host_bar').evaluate(async bar => {
  await Promise.all(bar.getAnimations({ subtree: true }).map(animation => animation.finished.catch(() => {})))
  const card = getComputedStyle(bar, '::before')
  const light = getComputedStyle(bar, '::after')
  return {
    y: card.transform === 'none' ? 0 : new DOMMatrix(card.transform).m42,
    lightWidth: Math.round(parseFloat(light.width) * (light.transform === 'none' ? 1 : new DOMMatrix(light.transform).a)),
    light: [light.backgroundColor, light.filter, light.boxShadow, light.opacity],
  }
})

for (const scheme of ['dark', 'light']) for (const width of [1440, 320]) {
  test(`goal card keeps native actions and inline editing (${scheme}, ${width})`, async ({ page }) => {
    const goal = await mount(page, { scheme, width })
    const bar = goal.locator('.host_bar')
    const button = name => goal.getByRole('button', { name, exact: true })
    const objective = goal.locator('.host_objective')
    const original = await objective.textContent()
    expect(await animations(goal)).toEqual(['none', 'none', 'none'])
    if (width === 320) {
      const title = await goal.locator('.host_label').boundingBox()
      expect((await objective.boundingBox()).y).toBeGreaterThanOrEqual(title.y + title.height)
    } else await expect(bar).toHaveCSS('height', '36px')
    await expect(objective).toHaveCSS('text-overflow', 'ellipsis')
    expect(await layout(goal)).toEqual(fits)
    const card = () => bar.evaluate(node => getComputedStyle(node, '::before').backgroundColor)
    const active = await card()
    await button('暂停目标').press('Enter')
    await expect(goal).toHaveAttribute(phase, 'paused')
    await expect(goal.locator('.host_label')).toHaveText('已暂停的目标')
    expect(await card()).not.toBe(active)
    await button('编辑目标').click()
    const editor = goal.getByRole('textbox', { name: '目标内容' })
    await expect(editor).toHaveValue(original)
    await expect(goal).toHaveAttribute(phase, 'paused')
    await editor.fill('不要保存')
    await button('取消编辑').click()
    await expect(objective).toHaveText(original)
    await button('编辑目标').click()
    await editor.fill('更新目标\n保留换行')
    expect(await layout(goal)).toEqual(fits)
    await button('保存目标').click()
    expect(await objective.textContent()).toBe('更新目标\n保留换行')
    await button('恢复目标').click()
    await expect(goal).toHaveAttribute(phase, 'active')
    await expect(objective).toBeVisible()
    await button('清除目标').click()
    await expect(goal).toHaveCount(0)
    await expect(page.locator(eject)).toHaveCount(0)
  })
}

test('goal phases follow host text updates and restore native UI when disabled', async ({ page }) => {
  const goal = await mount(page, { width: 320 })
  const bar = goal.locator('.host_bar')
  const colors = new Set()
  for (const [label, state] of [['进行中的目标', 'active'], ['待继续的目标', 'disarmed'], ['Paused Goal', 'paused'], ['Blocked Goal', 'blocked']]) {
    await bar.evaluate((node, label) => {
      node.children[1].firstChild.data = label
      if (label === 'Blocked Goal') node.title = '缺少测试文件'
      const button = node.querySelector('button:last-child')
      button.setAttribute('aria-label', label === '进行中的目标' ? '暂停目标' : '恢复目标')
    }, label)
    await expect(goal).toHaveAttribute(phase, state)
    colors.add(await bar.evaluate(node => getComputedStyle(node, '::before').backgroundColor))
    expect(await layout(goal)).toEqual(fits)
  }
  expect(colors.size).toBe(4)
  await expect(bar).toHaveAttribute('title', '缺少测试文件')
  await page.emulateMedia({ forcedColors: 'active' })
  await expect(bar).toHaveCSS('height', '36px')
  await page.emulateMedia({ forcedColors: 'none' })
  await page.evaluate(() => {
    const form = window.__PRTS_FIXTURE_RUNTIME__.nativeConfigForm
    return form.mutate([{ op: 'set', path: ['enabled'], value: false }], form.getSnapshot().revision)
  })
  await expect(page.locator('html')).not.toHaveAttribute('data-dsh-prts')
  await expect(goal).not.toHaveAttribute(phase)
  await expect(bar).toHaveCSS('height', '36px')
  await expect(goal.locator('.host_label')).toHaveText('Blocked Goal')
})

test('goal keeps failed actions and editor errors readable in a narrow dock', async ({ page }) => {
  const goal = await mount(page, { width: 320, motion: 'system' })
  const resting = await cardState(goal)
  const alert = goal.getByRole('alert')
  for (const action of ['清除目标', '保存目标']) {
    if (action === '保存目标') await goal.getByRole('button', { name: '编辑目标' }).click()
    const button = goal.getByRole('button', { name: action })
    await button.evaluate(button => {
      button.onclick = () => {
        const actions = button.parentElement
        const error = document.createElement('span')
        error.className = 'host_error'
        error.setAttribute('role', 'alert')
        error.textContent = '目标已变更，请刷新后重试。' + 'E_REVISION_CONFLICT_'.repeat(4)
        actions.before(error)
      }
    })
    await button.click()
    await expect(alert).toBeVisible()
    expect(await alert.evaluate(node => node.scrollWidth <= node.clientWidth)).toBe(true)
    expect(await layout(goal)).toEqual(fits)
    await expect(goal).toHaveAttribute(phase, 'active')
    await expect(page.locator(eject)).toHaveCount(0)
  }
  await goal.getByRole('button', { name: '取消编辑' }).click()
  expect(await cardState(goal)).toEqual(resting)
  expect(await played(page)).toEqual([])
})

test('mounting or switching sessions immediately shows the goal without replaying its effects', async ({ page }) => {
  const goal = await mount(page, { motion: 'system' })
  const expectStatic = async () => {
    expect(await animations(goal)).toEqual(['none', 'none', 'none'])
    await expect(goal.locator('.host_objective')).toHaveCSS('opacity', '1')
    expect(await played(page)).toEqual([])
  }
  await expectStatic()
  const firstFrame = await goal.evaluate(async dock => {
    dock.closest('[data-conversation-session]').dataset.conversationSession = 'second'
    const next = dock.cloneNode(true)
    next.removeAttribute('data-prts-goal-phase')
    next.querySelector('.host_objective').textContent = '另一个会话的目标'
    dock.replaceWith(next)
    // DSH may resolve the translucent backing before the adapter runs.
    const bar = next.firstElementChild
    const native = getComputedStyle(bar, '::before').backgroundColor
    await Promise.resolve()
    return {
      native, themed: getComputedStyle(bar, '::before').backgroundColor,
      transitions: bar.getAnimations({ subtree: true }).map(a => a.transitionProperty).filter(Boolean),
    }
  })
  expect(firstFrame).toEqual({ native: 'rgba(48, 49, 54, 0.64)', themed: 'rgb(146, 223, 255)', transitions: [] })
  await expect(goal).toHaveAttribute(phase, 'active')
  await expect(goal.locator('.host_objective')).toHaveText('另一个会话的目标')
  await expectStatic()
})

test('hovering the goal text or actions only highlights the button under the pointer', async ({ page }) => {
  const goal = await mount(page, { motion: 'system' })
  const resting = await cardState(goal)
  expect(resting).toMatchObject({ y: 0, lightWidth: 14 })
  const transitions = await goal.locator('.host_bar').evaluateHandle(bar => {
    const changes = []
    bar.addEventListener('transitionrun', event => {
      if (event.target === bar && event.pseudoElement) changes.push(event.propertyName)
    })
    return changes
  })
  await goal.locator('.host_objective').hover()
  expect(await cardState(goal)).toEqual(resting)
  const edit = goal.getByRole('button', { name: '编辑目标' })
  const color = await edit.evaluate(button => getComputedStyle(button).color)
  await edit.hover()
  await expect(edit).not.toHaveCSS('color', color)
  expect(await cardState(goal)).toEqual(resting)
  await page.mouse.move(0, 0)
  await expect(edit).toHaveCSS('color', color)
  expect(await cardState(goal)).toEqual(resting)
  expect(await transitions.jsonValue()).toEqual([])
  expect(await played(page)).toEqual([])
})

test('editing lifts the card and closes the slot until Escape cancels quietly', async ({ page }) => {
  const goal = await mount(page, { motion: 'system' })
  const resting = await cardState(goal)
  await goal.getByRole('button', { name: '编辑目标' }).click()
  const editing = await cardState(goal)
  expect(editing).toMatchObject({ y: -7, lightWidth: 0 })
  await page.mouse.move(0, 0)
  expect(await cardState(goal)).toEqual(editing)
  const editor = goal.getByRole('textbox', { name: '目标内容' })
  await editor.fill('不保存')
  await editor.press('Escape')
  await expect(goal.locator('.host_objective')).toBeVisible()
  expect(await cardState(goal)).toEqual(resting)
  expect(await played(page)).toEqual([])
})

for (const method of ['button', 'Enter']) test(`saving with ${method} inserts and reads the goal once`, async ({ page }) => {
  const goal = await mount(page, { motion: 'system' })
  const resting = await cardState(goal)
  await goal.getByRole('button', { name: '编辑目标' }).click()
  const editor = goal.getByRole('textbox', { name: '目标内容' })
  await editor.fill('保存目标')
  if (method === 'Enter') {
    await editor.press('Shift+Enter')
    await expect(editor).toHaveValue('保存目标\n')
    await editor.press('Enter')
  } else await goal.getByRole('button', { name: '保存目标' }).click()
  await expect(goal.locator('.host_objective')).toHaveText('保存目标')
  await expect.poll(() => played(page)).toEqual(['prts-goal-in', 'prts-goal-read'])
  await expect(goal.locator('.host_objective')).toHaveCSS('opacity', '1')
  expect(await cardState(goal)).toEqual(resting)
})

test('the slot stays closed until insertion, then expands and settles', async ({ page }) => {
  const goal = await mount(page, { motion: 'system' })
  await page.addStyleTag({ content: '[data-goal-bar] > div::after { animation-play-state: paused !important }' })
  await goal.getByRole('button', { name: '编辑目标' }).click()
  await goal.getByRole('textbox').fill('更新目标')
  await goal.getByRole('button', { name: '保存目标' }).click()
  const widths = await goal.locator('.host_bar').evaluate(bar => {
    const read = bar.getAnimations({ subtree: true }).find(a => a.animationName === 'prts-goal-read')
    const { delay, duration } = read.effect.getTiming()
    return [0, delay + duration * .44, delay + duration].map(time => {
      read.currentTime = time
      const light = getComputedStyle(bar, '::after')
      return Math.round(parseFloat(light.width) * (light.transform === 'none' ? 1 : new DOMMatrix(light.transform).a))
    })
  })
  expect(widths).toEqual([0, 38, 14])
})

test('goal reads on resume and ejects at the old position after clear', async ({ page }) => {
  const goal = await mount(page, { motion: 'system' })
  await goal.getByRole('button', { name: '暂停目标' }).click()
  expect((await animations(goal))[2]).toBe('none')
  await goal.getByRole('button', { name: '恢复目标' }).click()
  await expect.poll(() => played(page)).toEqual(['prts-goal-read'])
  // Inspect the short-lived decoration on the first frame after native removal.
  const result = await goal.evaluate(async (dock, selector) => {
    const bar = dock.firstElementChild
    const rect = bar.getBoundingClientRect()
    const card = getComputedStyle(bar, '::before')
    const x = rect.left + bar.clientLeft + parseFloat(card.left)
    const y = rect.top + bar.clientTop + parseFloat(card.top)
    bar.querySelector('[aria-label="清除目标"]').click()
    const pending = dock.isConnected && !document.querySelector(selector)
    await new Promise(resolve => requestAnimationFrame(resolve))
    const exit = document.querySelector(selector)
    const style = getComputedStyle(exit)
    return {
      pending, removed: !dock.isConnected, animation: style.animationName,
      hidden: exit.getAttribute('aria-hidden'), hit: style.pointerEvents,
      offset: [parseFloat(style.left) + parseFloat(style.marginLeft) - x, parseFloat(style.top) + parseFloat(style.marginTop) - y],
    }
  }, eject)
  expect(result).toEqual({ pending: true, removed: true, animation: 'prts-goal-out', hidden: 'true', hit: 'none', offset: [0, 0] })
  await expect(page.locator(eject)).toHaveCount(0)
})

test('system reduced motion skips both reading and ejection', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  const goal = await mount(page, { motion: 'system' })
  expect(await animations(goal)).toEqual(['none', 'none', 'none'])
  await goal.hover()
  expect(await cardState(goal)).toMatchObject({ y: 0, lightWidth: 14 })
  await goal.getByRole('button', { name: '编辑目标' }).click()
  expect(await cardState(goal)).toMatchObject({ y: 0, lightWidth: 14 })
  await goal.getByRole('textbox').fill('更新目标')
  await goal.getByRole('button', { name: '保存目标' }).click()
  await expect(goal.locator('.host_objective')).toHaveText('更新目标')
  expect(await animations(goal)).toEqual(['none', 'none', 'none'])
  expect(await played(page)).toEqual([])
  await goal.getByRole('button', { name: '清除目标' }).click()
  await expect(goal).toHaveCount(0)
  expect(await page.locator(eject).count()).toBe(0)
})
