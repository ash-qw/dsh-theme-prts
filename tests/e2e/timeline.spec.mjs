import { expect, test } from '@playwright/test'

const configure = (page, name, value) => page.evaluate(({ name, value }) => {
  const form = window.__PRTS_FIXTURE_RUNTIME__.nativeConfigForm
  return form.mutate([{ op: 'set', path: [name], value }], form.getSnapshot().revision)
}, { name, value })

// DSH 0.3.0 TaskDock, Progress and TaskTree. The host supplies layout, part
// widths and actions. Load the compiled plugin through the regular fixture.
async function mount(page, scheme, width) {
  await page.setViewportSize({ width, height: 860 })
  await page.addInitScript(() => localStorage.setItem('prtsFixtureNativeConfig', JSON.stringify({
    revision: 1, value: { enabled: true, bootAnimation: false, motion: 'reduced' },
  })))
  await page.goto('/tests/fixtures/rc7-harness.html?native-forms')
  await page.evaluate(scheme => window.__PRTS_FIXTURE_RUNTIME__.theme.setTheme(scheme), scheme)
  await expect(page.locator('html')).toHaveAttribute('data-prts-scheme', scheme)
  await page.addStyleTag({ content: `
    #timeline-probe {position:fixed;top:36px;inset-inline:8px;margin-inline:auto;width:min(804px,100vw - 16px);z-index:100;font-size:13px}
    .timeline-dock *,.dsh-timeline,.dsh-timeline * {box-sizing:border-box}
    .timeline-dock-bar {display:flex;align-items:center;position:relative;isolation:isolate;height:36px;gap:10px;padding:4px 5px 4px 12px}
    .timeline-dock-bar::before {content:"";position:absolute;inset:0;z-index:-1;pointer-events:none}
    .timeline-dock-title,.timeline-task-title>span,.timeline-task-note {overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
    .timeline-dock-title {min-width:0;max-width:min(30%,18ch)}
    .timeline-dock-action {flex:none;width:28px;height:28px;padding:0}
    .timeline-dock-percent {flex:none}
    .timeline-dock-highlight {position:absolute;inset:0;pointer-events:none}
    .timeline-progress {flex:1;min-width:0;height:6px;border-radius:8px;overflow:hidden;background:#222}
    .timeline-progress>span {position:relative;display:block;height:100%;background:#483}
    .timeline-progress[data-segmented] {position:relative;display:flex;isolation:isolate}
    .timeline-progress[data-segmented]>[data-part] {flex:none;min-width:0;overflow:hidden}
    .timeline-progress[data-segmented]>.timeline-progress-highlight {position:absolute;inset:0 auto 0 0;overflow:hidden;pointer-events:none;background:none}
    :is(.timeline-overview,.timeline-dock) :is(.timeline-progress:not([data-segmented])[data-status=active]>span,.timeline-progress>[data-flow=true])::after {
      content:"";position:absolute;inset:0;background:linear-gradient(100deg,transparent,#fff6,transparent);transform:translateX(-100%);animation:timeline-flow 3s linear infinite
    }
    @keyframes timeline-flow {from {transform:translateX(-100%)} to {transform:translateX(100%)}}
    .timeline-dock .timeline-progress,.timeline-overall .timeline-progress {height:8px;min-width:24px}
    .dsh-timeline {width:min(435px,100%);height:580px;overflow:auto;padding:16px}
    .timeline-tabs,.timeline-overall,.timeline-task,.timeline-task-title>small {display:flex;align-items:center;gap:6px}
    .timeline-overview {padding:14px 16px}
    .timeline-tasks,.timeline-tasks ul {list-style:none;padding:0;margin:0}
    .timeline-tasks ul {margin-inline-start:11px;padding-inline-start:12px}
    .timeline-tasks ul>li {position:relative}
    .timeline-task {min-height:52px;padding:4px}
    .timeline-disclosure,.timeline-leaf {display:flex;align-items:center;justify-content:center;width:20px;height:28px;flex:none}
    .timeline-status-dot {width:6px;height:6px;border:1px solid;border-radius:50%}
    .timeline-task-title {min-width:0;flex:1;text-align:start}
    .timeline-task-title>span {display:block}
    .timeline-task-title small>[data-tone] {flex:none;font-size:11px}
    .timeline-task .timeline-progress {flex:none;width:40px;height:4px}
    .timeline-percent {min-width:8ch;flex:none;text-align:end;font-size:11px}
  ` })
  await page.evaluate(() => {
    const probe = document.createElement('div')
    probe.id = 'timeline-probe'
    const parts = `<div class="timeline-progress" role="progressbar" tabindex="0" data-status="active" data-segmented="true" aria-valuenow="16.67" aria-label="进度">
      <span data-part="done" style="width:16.6667%"></span><span data-part="active" data-tip="true" style="width:33.3333%"></span>
      <span data-part="pending" style="width:40%"></span><span data-part="blocked" style="width:10%"></span>
      <span class="timeline-progress-highlight" data-flow="true" style="width:50%"></span></div>`
    const row = (status, title, label, tone, parent = false) => `<div class="timeline-task" data-status="${status}">
      ${parent ? '<button class="timeline-disclosure" aria-expanded="true" aria-label="核验版本">⌄</button>' :
        `<span class="timeline-leaf" data-status="${status}">${status === 'done' ? '✓' : '<span class="timeline-status-dot"></span>'}</span>`}
      <button class="timeline-task-title"><span>${title}</span><small><span data-tone="${tone}">${label}</span><span class="timeline-task-note">核对兼容性说明</span></small></button>
      ${parts}<span class="timeline-percent">16.67%</span></div>`
    probe.innerHTML = `<div data-plugin="@deepseek-ai/dsh-timeline" data-slot="conversation.input.dock">
      <section class="timeline-dock" data-current-tree="true"><div class="timeline-dock-bar" data-status="active">
        <span class="timeline-dock-title">${'核验并更新 H3C 库版本'.repeat(5)}</span>${parts}<span class="timeline-dock-percent">16.67%</span>
        <button class="timeline-dock-action timeline-dock-toggle" aria-label="任务树">↗</button>
        <button class="timeline-dock-action timeline-dock-remove" aria-label="移除">×</button><span class="timeline-dock-highlight"></span>
      </div></section></div>
      <div data-prts-region="auxiliary" data-plugin="@deepseek-ai/dsh-timeline" data-slot="sidebar.right.pane.tab"><div class="dsh-timeline" data-timeline-dock-open="true">
        <header class="timeline-panel-header"><span><strong>时间线</strong><small>任务树与定时报告</small></span></header>
        <div class="timeline-tabs" role="tablist"><button role="tab" aria-selected="true">任务树</button><button role="tab" aria-selected="false">报告</button></div>
        <div role="tabpanel"><section class="timeline-task-tree"><div class="timeline-overview" data-status="active">
          <div class="timeline-plan-controls"><div class="timeline-overall"><button class="timeline-playback">Ⅱ</button>${parts}<strong>16.67<span>%</span></strong></div></div>
        </div><ul class="timeline-tasks"><li>${row('active', '核验版本', '进行中', 'info', true)}<ul>
          <li>${row('done', '读取依赖', '已完成', 'success')}</li><li>${row('active', 'release-notes'.repeat(15), '进行中', 'info')}</li>
          <li>${row('blocked', '更新依赖', '已阻塞', 'warning')}</li><li>${row('pending', '运行测试', '待开始', 'neutral')}</li>
          <li>${row('paused', '复核结果', '已暂停', 'neutral')}</li>
        </ul></li></ul></section></div></div></div>`
    const panel = probe.querySelector('.dsh-timeline')
    probe.querySelector('.timeline-dock-bar').onclick = () => { panel.hidden = !panel.hidden }
    probe.querySelector('.timeline-dock-remove').onclick = event => event.stopPropagation()
    const disclosure = probe.querySelector('.timeline-disclosure')
    disclosure.onclick = () => {
      const children = panel.querySelector('.timeline-tasks ul')
      children.hidden = !children.hidden
      disclosure.setAttribute('aria-expanded', String(!children.hidden))
    }
    const tabs = panel.querySelectorAll('[role=tab]')
    for (const tab of tabs) tab.onclick = () => {
      for (const item of tabs) item.setAttribute('aria-selected', String(item === tab))
      panel.querySelector('.timeline-task-tree').hidden = tab !== tabs[0]
    }
    document.body.append(probe)
  })
}

const marker = bar => bar.locator(':scope > span:first-child').evaluate(node => {
  const style = getComputedStyle(node, '::after')
  return { content: style.content, hit: style.pointerEvents, transform: style.transform,
    animation: style.animationName, right: style.right }
})

async function expectDockIcon(dock) {
  const icon = await dock.evaluate(node => {
    const style = getComputedStyle(node, '::after')
    return { display: style.display, content: style.content, mask: style.maskImage, hit: style.pointerEvents }
  })
  expect(icon).toMatchObject({ display: 'block', content: '""', mask: /data:image\/svg\+xml/, hit: 'none' })
}

for (const scheme of ['dark', 'light']) for (const width of [1440, 320]) {
  test(`timeline preserves weighted parts, controls and native fallback (${scheme}, ${width})`, async ({ page }) => {
    await mount(page, scheme, width)
    const dock = page.locator('.timeline-dock-bar'), panel = page.locator('.dsh-timeline')
    const progress = dock.getByRole('progressbar')
    await expect(dock).toHaveCSS('height', '36px')
    if (width === 320) {
      // 320px DSH leaves just 249px for the dock after composer insets.
      await page.locator('.timeline-dock').evaluate(node => { node.style.width = '249px' })
      const titleBox = await dock.locator('.timeline-dock-title').boundingBox()
      const trackBox = await progress.boundingBox()
      expect(trackBox.y).toBeGreaterThanOrEqual(titleBox.y + titleBox.height)
      expect(trackBox.x).toBeLessThan(titleBox.x)
      expect(trackBox.width).toBeGreaterThan(90)
    }
    await expect(dock.locator('.timeline-dock-percent')).toHaveCSS('color',
      scheme === 'dark' ? 'rgb(140, 239, 217)' : 'rgb(0, 119, 101)')
    await expectDockIcon(dock)
    for (const bar of [progress, panel.locator('.timeline-overall .timeline-progress')]) {
      await expect(bar).toHaveAttribute('aria-valuenow', '16.67')
      expect(await marker(bar)).toMatchObject({ content: '""', hit: 'none', transform: /matrix\(0\.707/ })
      const positions = await bar.evaluate(node => {
        const bounds = node.getBoundingClientRect()
        return [...node.querySelectorAll('[data-part]')].map(part => {
          const rect = part.getBoundingClientRect()
          const hit = x => document.elementFromPoint(x, rect.y + rect.height / 2)?.dataset.part
          return [Math.round(rect.width / bounds.width * 100), hit(rect.left + 1), hit(rect.right - 1)]
        })
      })
      expect(positions).toEqual([[17, 'done', 'done'], [33, 'active', 'active'], [40, 'pending', 'pending'], [10, 'blocked', 'blocked']])
      const strokes = await bar.locator('[data-part]').evaluateAll(nodes => nodes.map(el => {
        const stroke = getComputedStyle(el, '::before')
        return { height: parseFloat(stroke.height), color: stroke.backgroundColor }
      }))
      expect(strokes[0].height).toBeGreaterThan(strokes[1].height)
      expect(strokes[0].color).not.toBe(strokes[1].color)
      for (const part of ['pending', 'blocked']) {
        const stripe = await bar.locator(`[data-part=${part}]`).evaluate(el =>
          [getComputedStyle(el), getComputedStyle(el, '::before')].map(style => style.backgroundImage).join(' '))
        expect(stripe).toContain('gradient(')
      }
    }
    const active = panel.locator('.timeline-leaf[data-status=active] .timeline-status-dot')
    const stamp = panel.locator('[data-tone=success]')
    await expect(active).toHaveCSS('transform', /matrix\(0\.707/)
    await expect(panel.locator('.timeline-leaf[data-status=paused] .timeline-status-dot')).toHaveCSS('border-left-width', '3px')
    await expect(stamp).not.toHaveCSS('transform', 'none')
    expect(await page.locator('.timeline-dock-bar,.dsh-timeline,.timeline-task').evaluateAll(nodes =>
      nodes.filter(n => n.scrollWidth > n.clientWidth + 1).map(n => n.className))).toEqual([])
    const disclosure = panel.locator('.timeline-disclosure')
    await disclosure.click()
    await expect(active).toBeHidden()
    await disclosure.press('Enter')
    await expect(active).toBeVisible()
    await panel.getByRole('tab', { name: '报告' }).click()
    await expect(disclosure).toBeHidden()
    await panel.getByRole('tab', { name: '任务树' }).click()
    await expect(disclosure).toBeVisible()
    await dock.locator('.timeline-dock-remove').click()
    await expect(panel).toBeVisible()
    await dock.locator('.timeline-dock-title').click()
    await expect(panel).toBeHidden()
    await dock.locator('.timeline-dock-toggle').press('Space')
    await expect(panel).toBeVisible()
    await configure(page, 'enabled', false)
    await expect(page.locator('html')).not.toHaveAttribute('data-dsh-prts')
    expect((await marker(progress)).content).toBe('none')
    await expect(progress).toHaveCSS('height', '8px')
    await expect(stamp).toHaveCSS('transform', 'none')
    await expect(active).toHaveCSS('transform', 'none')
  })
}

for (const [scheme, width] of [['dark', 1440], ['light', 320]]) {
  test(`report dates sit beside the grid without opaque labels (${scheme}, ${width})`, async ({ page }) => {
    await mount(page, scheme, width)
    await page.getByRole('tab', { name: '报告' }).click()
    // DSH Schedule draws each grid line behind an absolutely positioned time.
    await page.addStyleTag({ content: `
      .timeline-schedule { --timeline-level: #478fff; --base: ${scheme === 'dark' ? '#080a0c' : '#fff'}; }
      .timeline-column-headers, .timeline-columns { display:grid; grid-template-columns:52px 1fr 48px; }
      .timeline-column-headers, .timeline-now, .timeline-tick time { background:var(--base); }
      .timeline-column-headers button[aria-pressed=true] { background:color-mix(in srgb,var(--timeline-level) 5%,var(--base)); box-shadow:inset 0 -2px var(--timeline-level); }
      .timeline-scroll { height:190px; overflow:auto; }
      .timeline-canvas { position:relative; height:800px; }
      .timeline-now { position:absolute; top:0; width:51px; z-index:3; padding:3px 2px; border-top:1px solid; pointer-events:none; }
      .timeline-tick { position:absolute; inset-inline:0; border-top:1px solid; pointer-events:none; }
      .timeline-tick time { position:absolute; inset-inline-start:3px; top:-7px; width:45px; }
      .timeline-now, .timeline-tick time { font-size:9px; line-height:12px; }
      .timeline-columns { position:absolute; inset:0; pointer-events:none; }
    ` })
    const panel = page.locator('.dsh-timeline')
    await panel.locator('[role=tabpanel]').evaluate(node => {
      node.innerHTML = `<section class="timeline-schedule">
        <div class="timeline-column-headers"><span class="timeline-ruler-heading">时间</span>
          <button aria-pressed="true">15m</button><button aria-pressed="false">1h</button>
        </div>
        <div class="timeline-scroll"><div class="timeline-canvas">
          <div class="timeline-now">现在 · 12月18日 23:16</div>
          <div class="timeline-tick timeline-tick-minor" style="top:46px"><time>12月18日</time></div>
          <div class="timeline-tick timeline-tick-major" style="top:126px"><time>23:00</time></div>
          <div class="timeline-columns"><span></span><div class="timeline-column"></div><div></div></div>
        </div></div></section>`
    })
    const ticks = panel.locator('.timeline-tick')
    const now = panel.locator('.timeline-now')
    const headers = panel.locator('.timeline-column-headers')
    const firstColumn = await panel.locator('.timeline-column').boundingBox()
    for (const tick of await ticks.all()) {
      const time = tick.locator('time')
      await expect(time).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)')
      await expect(time).toHaveCSS('backdrop-filter', 'none')
      const box = await time.boundingBox()
      expect(box.x + box.width).toBeLessThan(firstColumn.x)
      expect((await tick.boundingBox()).x).toBe(firstColumn.x)
    }
    const opacity = locator => locator.evaluate(node => {
      const ctx = document.createElement('canvas').getContext('2d')
      ctx.fillStyle = getComputedStyle(node).backgroundColor
      ctx.fillRect(0, 0, 1, 1)
      return ctx.getImageData(0, 0, 1, 1).data[3]
    })
    for (const layer of [now, headers]) {
      await expect(layer).toHaveCSS('backdrop-filter', /blur\(/)
      expect(await opacity(layer)).toBeLessThan(160)
    }
    const selected = headers.locator('[aria-pressed=true]')
    expect(await opacity(selected)).toBeLessThan(160)
    await expect(selected).not.toHaveCSS('box-shadow', 'none')
    const scroll = panel.locator('.timeline-scroll')
    const top = (await ticks.last().boundingBox()).y
    await scroll.evaluate(node => { node.scrollTop = 80 })
    expect((await ticks.last().boundingBox()).y).toBe(top - 80)
    await configure(page, 'glass', 'off')
    await expect(now).toHaveCSS('backdrop-filter', 'none')
    expect(await opacity(now)).toBe(255)
    await page.emulateMedia({ forcedColors: 'active' })
    await expect(ticks.first()).toHaveCSS('inset-inline-start', '0px')
    await page.emulateMedia({ forcedColors: 'none' })
    await configure(page, 'enabled', false)
    await expect(ticks.first().locator('time')).toHaveCSS('inset-inline-start', '3px')
    expect(await opacity(ticks.first().locator('time'))).toBe(255)
  })
}

test('long report times and summaries stay pinned while scrolling in both directions', async ({ page }) => {
  await mount(page, 'dark', 1440)
  await page.getByRole('tab', { name: '报告' }).click()
  const panel = page.locator('.dsh-timeline [role=tabpanel]')
  await panel.evaluate(node => {
    node.innerHTML = `<section class="timeline-schedule">
      <div class="timeline-scroll" style="height:190px;overflow:auto">
        <div class="timeline-canvas" style="position:relative;height:800px">
          <button class="timeline-block" data-density="full" style="position:absolute;top:40px;height:650px;width:100%;overflow:hidden">
            <span class="timeline-block-content" style="position:absolute;inset-inline:0;display:flex;flex-direction:column">
              <span class="timeline-block-time">16:30 · 63h 24m</span>
              <span class="timeline-block-copy">长报告摘要</span>
            </span>
          </button>
        </div>
      </div></section>`
    // DSH Schedule updates the inline offset on scroll, including reverse scroll.
    const scroll = node.querySelector('.timeline-scroll')
    const card = scroll.querySelector('.timeline-block')
    const content = card.querySelector('.timeline-block-content')
    scroll.onscroll = () => { content.style.top = Math.max(0, scroll.scrollTop - card.offsetTop) + 'px' }
  })
  const scroll = panel.locator('.timeline-scroll')
  // A separate scrolling layer can move ahead of the offset update, even
  // when the final DOM coordinates match after each scroll event.
  await expect(scroll).toHaveCSS('will-change', 'auto')
  await expect(scroll).toHaveCSS('contain', 'none')
  await expect(scroll.locator('.timeline-canvas')).toHaveCSS('contain', 'size layout')
  expect(await scroll.evaluate(node => node.scrollHeight)).toBe(800)
  const positions = await scroll.evaluate(async node => {
    const card = node.querySelector('.timeline-block')
    const labels = card.querySelectorAll('.timeline-block-time, .timeline-block-copy')
    const samples = []
    for (const top of [80, 210, 420, 260, 100]) {
      const scrolled = new Promise(resolve => node.addEventListener('scroll', resolve, { once: true }))
      node.scrollTop = top
      await scrolled
      samples.push([...labels].map(label => label.getBoundingClientRect().top - node.getBoundingClientRect().top))
    }
    return samples
  })
  const [time, summary] = positions[0]
  expect(time).toBeGreaterThanOrEqual(0)
  expect(summary).toBeGreaterThan(time)
  expect(summary).toBeLessThan(190)
  for (const sample of positions) expect(sample).toEqual([time, summary])
  await configure(page, 'enabled', false)
  await expect(scroll.locator('.timeline-canvas')).toHaveCSS('contain', 'none')
  expect(await scroll.evaluate(node => [node.scrollTop, node.scrollHeight])).toEqual([100, 800])
})

test('timeline keeps the icon beside a completed tree title as the composer narrows and widens', async ({ page }) => {
  await mount(page, 'dark', 1440)
  const dock = page.locator('.timeline-dock-bar')
  await dock.evaluate(node => {
    node.querySelector('.timeline-dock-remove').remove()
    node.querySelector('.timeline-dock-percent').textContent = '100.00%'
    const progress = node.querySelector('.timeline-progress')
    node.dataset.status = progress.dataset.status = 'done'
    progress.setAttribute('aria-valuenow', '100')
    progress.innerHTML = '<span data-part="done" style="width:100%"></span>'
  })
  for (const width of [361, 360, 249, 361]) {
    await page.locator('.timeline-dock').evaluate((node, width) => { node.style.width = width + 'px' }, width)
    await expectDockIcon(dock)
    const title = await dock.locator('.timeline-dock-title').boundingBox()
    const track = await dock.getByRole('progressbar').boundingBox()
    expect(track.y >= title.y + title.height).toBe(width <= 360)
    expect(await dock.evaluate(node => node.scrollWidth <= node.clientWidth)).toBe(true)
    await expect(dock.locator('.timeline-dock-toggle')).toHaveCSS('width', '28px')
  }
})

test('timeline keeps the completion marker for endpoint and single-part progress, excluding settings', async ({ page }) => {
  await mount(page, 'dark', 390)
  const bar = page.locator('.timeline-dock .timeline-progress')
  for (const value of [0, 100, 37.5]) {
    await bar.evaluate((node, value) => {
      node.setAttribute('aria-valuenow', String(value))
      node.dataset.status = value === 100 ? 'done' : value === 0 ? 'pending' : 'active'
      if (value === 37.5) {
        node.removeAttribute('data-segmented')
        node.replaceChildren(document.createElement('span'))
      } else {
        for (const part of node.querySelectorAll('[data-part]')) {
          part.style.width = part.dataset.part === 'pending' ? (100 - value) + '%' : '0%'
        }
      }
      node.firstElementChild.style.width = value + '%'
    }, value)
    expect(await marker(bar)).toMatchObject({ content: '""', hit: 'none', transform: /matrix\(0\.707/, right: '0px', animation: 'none' })
    expect(await bar.evaluate(node => ['::before', '::after'].map(pseudo => getComputedStyle(node, pseudo).display === 'none')))
      .toEqual([value === 0, value === 100])
    expect(await bar.evaluate(node => node.firstElementChild.getBoundingClientRect().width /
      node.getBoundingClientRect().width * 100)).toBeCloseTo(value, 1)
    await expect(bar).toHaveCSS('overflow', 'visible')
  }
  await page.evaluate(() => {
    const settings = document.createElement('div')
    settings.className = 'dsh-timeline timeline-settings'
    settings.innerHTML = '<section class="timeline-settings-section"><h2>进度显示</h2></section>'
    document.body.append(settings)
  })
  await expect(page.locator('.timeline-settings')).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)')
})

// Guard against moving the continuous effects back onto the main thread
// with animated backgrounds, shadows, outlines or clips.
async function expectCompositorProperties(page) {
  const properties = await page.evaluate(() => {
    const metadata = ['offset', 'computedOffset', 'easing', 'composite']
    const keys = document.getAnimations().filter(a => a.animationName?.startsWith('prts-route-'))
      .flatMap(a => a.effect.getKeyframes().flatMap(frame => Object.keys(frame)))
    return [...new Set(keys.filter(key => !metadata.includes(key)))].sort()
  })
  expect(properties).toEqual(['opacity', 'transform'])
}

// Seek every route effect together, including the delayed diamond pulse.
async function expectRouteRest(page) {
  const samples = await page.evaluate(() => {
    const effects = document.getAnimations().filter(a => a.animationName?.startsWith('prts-route-'))
    return [3000, 3750, 4499, 5100, 6150].map(time => {
      for (const animation of effects) animation.currentTime = time
      return effects.map(({ effect }) => {
        const style = getComputedStyle(effect.target, effect.pseudoElement)
        return [style.transform, style.opacity]
      })
    })
  })
  const [start, middle, end, nextBeam, nextArrows] = samples
  expect(middle).toEqual(start)
  expect(end).toEqual(start)
  expect(nextBeam).not.toEqual(start)
  expect(nextArrows).not.toEqual(start)
}

for (const [scheme, width] of [['dark', 1440], ['light', 320]]) {
  test(`timeline passes the light from the fixed diamond to the active segment (${scheme}, ${width})`, async ({ page }) => {
    await mount(page, scheme, width)
    const bars = page.locator(':is(.timeline-dock, .timeline-overall) .timeline-progress')
    const animations = () => bars.evaluateAll(nodes => nodes.map(bar =>
      bar.getAnimations({ subtree: true }).map(a => a.animationName).sort()))
    const stopped = [[], []]
    await expect(bars).toHaveCount(2)
    expect(await animations()).toEqual(stopped)
    await configure(page, 'motion', 'system')
    const sequence = ['prts-route-flow', 'prts-route-forward', 'prts-route-pulse']
    await expect.poll(animations).toEqual([sequence, sequence])
    await expectCompositorProperties(page)
    await expectRouteRest(page)
    // Sample a single cycle synchronously so timing assertions don't depend on frame rate.
    const sample = times => bars.evaluateAll((nodes, times) => nodes.map(bar => {
      const done = bar.firstElementChild
      const active = bar.querySelector('[data-part=active]')
      const effects = bar.getAnimations({ subtree: true })
      return times.map(time => {
        for (const animation of effects) animation.currentTime = time
        const marker = new DOMMatrix(getComputedStyle(done, '::after').transform)
        const arrows = active && getComputedStyle(active, '::after')
        return {
          beam: new DOMMatrix(getComputedStyle(done, '::before').transform).a,
          center: [marker.e, marker.f], scale: Math.hypot(marker.a, marker.b),
          arrows: arrows?.transform, opacity: Number(arrows?.opacity),
        }
      })
    }), times)
    for (const [start, hit, launch, end] of await sample([600, 1380, 1650, 2350])) {
      expect(start.beam).toBeLessThan(hit.beam)
      expect(hit.scale).toBeGreaterThan(start.scale)
      expect([hit.center, launch.center, end.center]).toEqual(Array(3).fill(start.center))
      expect(start.opacity).toBe(0)
      expect(launch.opacity).toBe(1)
      expect(launch.arrows).not.toBe(end.arrows)
    }
    for (const active of await bars.locator('[data-part=active]').all()) {
      await expect(active).toHaveCSS('overflow', 'hidden')
      expect(await active.evaluate(el => getComputedStyle(el, '::after').pointerEvents)).toBe('none')
    }
    await bars.locator('[data-flow]').evaluateAll(nodes => nodes.forEach(node => delete node.dataset.flow))
    expect(await animations()).toEqual(stopped)
    await bars.evaluateAll(nodes => nodes.forEach(bar => {
      delete bar.dataset.segmented
      bar.innerHTML = '<span style="width:16.6667%"></span>'
    }))
    await expectCompositorProperties(page)
    await expectRouteRest(page)
    for (const [start, hit] of await sample([600, 2280])) {
      expect(start.beam).toBeLessThan(hit.beam)
      expect(hit.scale).toBeGreaterThan(start.scale)
      expect(hit.center).toEqual(start.center)
      expect(hit.arrows).toBeUndefined()
    }
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await expect.poll(animations).toEqual(stopped)
    await page.emulateMedia({ reducedMotion: 'no-preference' })
    await expect(page.locator('html')).toHaveAttribute('data-prts-motion', 'system')
    for (const status of ['paused', 'blocked', 'pending', 'done']) {
      await bars.evaluateAll((nodes, status) => nodes.forEach(bar => { bar.dataset.status = status }), status)
      expect(await animations()).toEqual(stopped)
    }
  })

  test(`timeline highlights the running task or its collapsed group (${scheme}, ${width})`, async ({ page }) => {
    await mount(page, scheme, width)
    const group = page.locator('.timeline-task:has(> .timeline-disclosure)')
    const leaf = page.locator('.timeline-task:has(> .timeline-leaf[data-status=active])')
    const disclosure = group.locator('.timeline-disclosure')
    const bar = leaf.getByRole('progressbar')
    const effects = rows => rows.evaluateAll(nodes => nodes.flatMap(row => row.getAnimations({ subtree: true })
      .map(a => a.animationName).filter(name => name?.startsWith('prts-route-'))).sort())
    const rows = page.locator('.timeline-task')
    const running = ['prts-route-forward', 'prts-route-node']
    expect(await effects(rows)).toEqual([])
    const before = await bar.boundingBox()
    await configure(page, 'motion', 'system')
    await expect.poll(() => effects(leaf)).toEqual(running)
    expect(await effects(rows)).toEqual(running)
    expect(await leaf.evaluate(row => {
      const connector = getComputedStyle(row, '::before')
      return {
        content: connector.content,
        vertical: connector.borderInlineStartStyle,
        horizontal: connector.borderBottomStyle,
        animation: connector.animationName,
      }
    })).toEqual({ content: '""', vertical: 'solid', horizontal: 'solid', animation: 'none' })
    expect(await bar.boundingBox()).toEqual(before)
    const highlight = bar.locator('.timeline-progress-highlight')
    await expect(highlight).toHaveCSS('overflow', 'hidden')
    await expect(highlight).toHaveCSS('pointer-events', 'none')
    expect((await highlight.boundingBox()).width).toBeCloseTo(before.width / 2, 1)
    expect(await bar.evaluate(node => [...node.querySelectorAll('[data-part]')].map(part => {
      const rect = part.getBoundingClientRect()
      return document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2)?.dataset.part
    }))).toEqual(['done', 'active', 'pending', 'blocked'])
    await disclosure.click()
    await expect(leaf).toBeHidden()
    expect(await effects(group)).toEqual(running)
    await disclosure.press('Enter')
    await expect(leaf).toBeVisible()
    expect(await effects(group)).toEqual([])
    await bar.evaluate(node => {
      delete node.dataset.segmented
      node.innerHTML = '<span style="width:25%"></span>'
    })
    expect(await effects(leaf)).toEqual(running)
    await leaf.evaluate(node => { node.dataset.status = 'paused' })
    expect(await effects(rows)).toEqual([])
    await leaf.evaluate(node => { node.dataset.status = 'active' })
    await page.emulateMedia({ forcedColors: 'active' })
    await expect.poll(() => effects(rows)).toEqual([])
    await page.emulateMedia({ forcedColors: 'none' })
    await expect.poll(() => effects(leaf)).toEqual(running)
    await configure(page, 'enabled', false)
    await expect.poll(() => effects(rows)).toEqual([])
  })
}

test('timeline follows sidebar wallpaper, glass, reduced motion and forced colors', async ({ page }) => {
  await mount(page, 'dark', 1440)
  const progress = page.locator('.timeline-dock .timeline-progress')
  const filter = () => page.locator('.timeline-dock-bar').evaluate(node => getComputedStyle(node, '::before').backdropFilter)
  expect((await marker(progress)).animation).toBe('none')
  expect(await filter()).toContain('blur(')
  await configure(page, 'glass', 'off')
  await expect.poll(filter).toBe('none')
  await configure(page, 'motion', 'system')
  await expect.poll(async () => (await marker(progress)).animation).toBe('prts-route-pulse')
  await page.emulateMedia({ reducedMotion: 'reduce' })
  expect((await marker(progress)).animation).toBe('none')
  const panel = page.locator('.dsh-timeline')
  await expect(panel).not.toHaveCSS('background-color', 'rgba(0, 0, 0, 0)')
  await page.locator('html').evaluate(node => {
    node.dataset.prtsBackgroundMode = 'full'
    node.dataset.prtsBackgroundFull = ''
  })
  await expect(panel).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)')
  await page.emulateMedia({ forcedColors: 'active' })
  expect((await marker(progress)).content).toBe('none')
  await expect(progress).toHaveCSS('height', '8px')
})
