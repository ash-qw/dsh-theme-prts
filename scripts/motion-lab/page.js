import { createPlayer, defaults } from './player.js'
const modes = { A: '原始动效', B: '仅降帧', C: '降帧并减速', D: '逐渐静止' }
const kinds = { resonance: '声振粒子', flow: '会话流线', electric: '电弧脉冲' }
const query = new URLSearchParams(location.search)
const settings = { ...defaults }
function mount(parent, kind, mode) {
  const card = document.createElement('div')
  card.className = 'sample'
  card.dataset.prtsSessionRow = ''
  card.setAttribute('aria-selected', 'true')
  parent.append(card)
  return createPlayer(card, kind, mode, query.has('bench') ? Number(query.get('phase') || 0) * 1000 : 0)
}

if (query.has('bench')) {
  const [kind, mode] = query.get('bench').split('-')
  if (!Object.hasOwn(kinds, kind) || !Object.hasOwn(modes, mode)) throw Error('Invalid comparison')
  document.body.className = 'bench'
  const player = mount(document.body, kind, mode)
  if (!player.supported) throw Error('Effect unsupported by this browser')
  player.configure(1, settings, true, true)
  window.benchmark = { kind, mode, settings, running: player.running }
} else {
  setup()
}

function setup() {
  const $ = selector => document.querySelector(selector)
  const el = (tag, name, text = '') => {
    const node = document.createElement(tag)
    node.className = name
    node.textContent = text
    return node
  }
  const rows = []
  const headers = []
  const units = { fps: ' FPS', speed: '×', duration: ' 秒' }
  const data = MEASUREMENTS
  const grid = $('#grid')
  const filters = $('.filters')
  const select = (container, options, callback) => {
    for (const [key, title] of Object.entries(options)) {
      const button = el('button', '', title)
      button.setAttribute('aria-pressed', String(!container.childElementCount))
      button.onclick = () => {
        for (const b of container.children) b.setAttribute('aria-pressed', String(b === button))
        callback(key)
      }
      container.append(button)
    }
  }
  let focus = 'all', metric = 'watts'
  let paused = matchMedia('(prefers-reduced-motion: reduce)').matches
  let target = 1, idle = paused ? 1 : 0, lastTime, raf, lead = paused ? 0 : 950
  let progress = idle
  const rowHints = { resonance: '观察抛落轨迹', flow: '观察曲线连续性', electric: '观察亮度突变' }
  const top = el('div', 'matrix header')
  top.append(el('span', 'index', '方案 / MODE'))
  function title(mode) {
    const group = el('div', 'mode')
    const meta = el('small', 'meta')
    group.append(el('b', 'letter', mode), el('strong', '', modes[mode]), meta)
    headers.push({ mode, meta })
    return group
  }
  for (const mode of Object.keys(modes)) top.append(title(mode))
  grid.append(top)
  for (const [kind, name] of Object.entries(kinds)) {
    const row = el('div', 'matrix strip')
    const label = el('div', 'rowLabel')
    label.append(el('strong', '', name), el('small', '', rowHints[kind]))
    row.append(label)
    grid.append(row)
    const players = []
    for (const mode of Object.keys(modes)) {
      const cell = el('div', 'cell')
      const stage = el('div', 'stage')
      cell.append(title(mode), stage)
      row.append(cell)
      const player = mount(stage, kind, mode)
      if (!player.supported) stage.append(el('span', 'unsupported', '请用 Chromium 查看动态路径'))
      players.push(player)
    }
    rows.push({ kind, row, players, visible: true })
  }

  function sync(reset = false) {
    const play = !paused && !document.hidden
    for (const { players, row, visible } of rows) {
      for (const player of players) {
        player.configure(idle, settings, play && visible && !row.hidden, reset)
      }
    }
    const status = paused ? '已暂停' : lead ? '准备进入空闲' : idle === target ?
      (target ? '空闲对照中' : '全速播放中') : target ? '正在进入空闲' : '正在唤醒'
    if ($('#state').textContent !== status) $('#state').textContent = status
    $('#state').classList.toggle('muted', paused)
  }

  function transition(now) {
    raf = undefined
    const elapsed = lastTime == null ? 0 : Math.max(0, now - lastTime)
    lastTime = now
    if (lead > 0) lead = Math.max(0, lead - elapsed)
    else {
      const delta = elapsed / (settings.duration * 1000)
      progress = target ? Math.min(1, progress + delta) : Math.max(0, progress - delta)
      idle = progress * progress * (3 - 2 * progress)
      sync()
    }
    if (lead || progress !== target) raf = requestAnimationFrame(transition)
  }
  function update(reset = false) {
    cancelAnimationFrame(raf)
    lastTime = undefined
    $('#pause').textContent = paused ? '继续播放' : '暂停'
    $('#switch').textContent = target ? '恢复活跃' : '模拟空闲'
    sync(reset)
    if (!paused && !document.hidden && (progress !== target || lead)) raf = requestAnimationFrame(transition)
  }
  function replay() {
    paused = false
    target = 1
    lead = 950
    progress = idle = 0
    update(true)
  }
  $('#switch').onclick = () => {
    lead = 0
    target = 1 - target
    paused = false
    update()
  }
  $('#replay').onclick = replay
  $('#pause').onclick = () => { paused = !paused; update() }
  document.addEventListener('visibilitychange', () => update())
  const visibility = new IntersectionObserver(entries => {
    for (const entry of entries) {
      const row = rows.find(item => item.row === entry.target)
      row.visible = entry.isIntersecting
    }
    sync()
  })
  for (const { row } of rows) visibility.observe(row)
  select(filters, { all: '全部动效', ...kinds }, key => {
    focus = key
    grid.classList.toggle('focus', focus !== 'all')
    for (const { kind, row } of rows) row.hidden = focus !== 'all' && focus !== kind
    update()
    renderResults()
  })
  function describe() {
    for (const [key, value] of Object.entries(settings)) {
      const input = $('#' + key)
      input.value = value
      const description = (key === 'speed' ? value.toFixed(2) : value) + units[key]
      input.setAttribute('aria-valuetext', description)
      input.style.setProperty('--pos', 100 * (value - input.min) / (input.max - input.min) + '%')
      $('output[for="' + key + '"]').textContent = description
    }
    const descriptions = {
      A: '原生帧率 · 1×',
      B: settings.fps + ' FPS · 1×',
      C: settings.fps + ' FPS · ' + settings.speed + '×',
      D: settings.duration + ' 秒后静止',
    }
    for (const { mode, meta } of headers) meta.textContent = descriptions[mode]
    renderResults()
  }
  for (const key of Object.keys(settings)) {
    $('#' + key).oninput = event => {
      settings[key] = event.target.valueAsNumber
      describe()
      if (key !== 'duration' && !target) target = 1
      update()
    }
  }
  $('#duration').onchange = () => { if (!paused) replay() }
  $('#reset').onclick = () => {
    Object.assign(settings, defaults)
    describe()
    if (!paused) replay()
    else update()
  }

  const labels = { watts: '封装功耗', cpu: 'CPU 占用', gpu: 'GPU 忙碌' }
  function renderResults() {
    if (!data) return
    const { fps, speed } = data.settings
    const changed = settings.fps !== fps || settings.speed !== speed
    $('#scope').textContent = (changed ? '预览参数已改变，以下仍为默认实测。' : '') +
      '固定样本 · ' + data.cpu + ' · ' + fps + ' FPS · C 组 ' + speed + '× · 每项单独测量，显示五轮中位数，百分比相对同行 A 组。'
    $('#scope').classList.toggle('changed', changed)
    const results = $('#results')
    results.replaceChildren()
    for (const [kind, name] of Object.entries(kinds)) {
      if (focus !== 'all' && kind !== focus) continue
      const row = el('div', 'matrix result')
      row.append(el('strong', '', name))
      const measurements = Object.keys(modes).map(mode => {
        const samples = data.samples.filter(s => s.kind === kind && s.mode === mode).map(s => s[metric]).sort((a,b) => a-b)
        return samples
      })
      const values = measurements.map(samples => samples[Math.floor(samples.length / 2)])
      const max = Math.max(...values)
      Object.keys(modes).forEach((mode, i) => {
        const cell = el('div', 'reading')
        const value = values[i]
        const delta = Math.round((value / values[0] - 1) * 100)
        const unit = metric === 'watts' ? ' W' : '%'
        cell.title = modes[mode] + ' · 五轮采样 ' + measurements[i].map(v => v.toFixed(2) + unit).join(' / ')
        const detail = el('span', 'delta', i === 0 ? '基准' : (delta > 0 ? '+' : '') + delta + '%')
        const bar = el('div', 'track')
        bar.style.setProperty('--value', (max ? 100 * value / max : 0) + '%')
        cell.append(el('b', '', mode), el('span', 'value', value.toFixed(2) + unit), detail, bar)
        row.append(cell)
      })
      results.append(row)
    }
  }
  if (data) {
    $('#report').hidden = false
    select($('.metrics'), labels, key => { metric = key; renderResults() })
    $('#method').textContent = 'Chromium ' + data.chromium + '，' + data.renderer +
      '。一次仅运行一项，固定为 240 × 42 像素。每轮预热 1 秒，采样 5 秒，五轮取中位数。' +
      'CPU 为浏览器各进程累计时间，100% 等于占满一个逻辑核心。GPU 为 Chromium 的 Intel DRM 渲染引擎忙碌时间占比。' +
      '功耗来自 Intel RAPL，含处理器封装内的其他负载，不能直接代表设备整机功耗。系统负载可能造成读数波动，悬停数值可查看五次采样。D 组只测静止后，未计入过渡。'
    $('#save').onclick = () => {
      const link = document.createElement('a')
      link.href = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }))
      link.download = 'motion-samples.json'
      link.click()
      setTimeout(() => URL.revokeObjectURL(link.href), 1000)
    }
  }
  window.addEventListener('pagehide', event => {
    if (event.persisted) return
    cancelAnimationFrame(raf)
    visibility.disconnect()
    for (const { players } of rows) for (const player of players) player.dispose()
  })
  describe()
  update(true)
}
