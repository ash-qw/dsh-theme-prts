import { workspacePresetMarkup, mountWorkspacePresets } from './workspace-presets.js'
import { setText } from './set-text.js'
import { isMotionReduced, MOTION_QUERY } from './motion.js'
import { colorEditorMarkup, renderColorEditor } from './color-editor.js'
import { sessionStatusSignalMarkup } from './session-status-markers.js'
import { playPermissionSignal } from './conversation-signal.js'
import { playSessionPin } from './session-pin.js'
import { CARD_HEIGHT_DEFAULTS, cardHeightMarkup, mountCardHeights } from './card-heights.js'
import { mountPageControls } from './page-controls.js'
import { SPINE_COLOR_DEFAULTS, spineColorMarkup, renderSpineColors, spineCustomColorKey } from './spine-colors.js'
import { themeTransferMarkup, mountThemeTransfer } from './theme-transfer-panel.js'
import { backgroundMarkup, mountBackgroundSettings } from './custom-background.js'
import { avatarMarkup, mountAvatarSettings } from './custom-avatar.js'
import { customEmblemMarkup, mountCustomEmblemEditor } from './custom-emblem.js'
import { PREFERENCE_GROUPS, SIGNAL_KEYS, SIGNAL_COOLDOWNS, SIGNAL_MEANS, SAND_PALETTES, DEFAULT_PREFERENCES, PARTICLE_TRAVERSAL_SPEED_DEFAULT, PARTICLE_TRAVERSAL_SPEED_MAX, PARTICLE_TRAVERSAL_SPEED_MIN, PARTICLE_TRAVERSAL_SPEED_STEP, SESSION_EFFECT_STYLES, SESSION_PIN_STYLES, SESSION_FLOW_SPEED_DEFAULT, SESSION_FLOW_SPEED_MAX, SESSION_FLOW_SPEED_MIN, SESSION_FLOW_SPEED_STEP, resolveParticleDetail } from './preferences.js'

const SETTINGS_FOCUSABLE = [
  'button:not([disabled])',
  'input:not([disabled])',
  'select:not([disabled])',
  'summary',
  '[href]',
  '[tabindex]:not([tabindex="-1"])',
].join(',')

const CURSOR_DESCRIPTIONS = {
  system: '使用系统默认外观，由浏览器与系统处理移动，不播放 PRTS 点击动画。',
  prts: '由系统移动 PRTS 光标，页面繁忙时仍较跟手。可交互控件播放完整点击动画，不再按元素数量降级；非交互区域仅在显示手形光标时于点击处播放涟漪，不跟随光标。文本光标（含只读正文）不触发涟漪，拖动和缩放保留原有光标。',
}

const COMMON_CONTROLS = [
  ['cursor', '光标模式', [['system', '系统光标'], ['prts', 'PRTS 原生光标']]],
  ['railDefaultHidden', '默认隐藏导航栏', [['false', '关闭'], ['true', '开启']]],
  ['motion', '动态效果', [['system', '跟随系统'], ['on', '开启'], ['reduced', '关闭']]],
  ['sessionGlow', '动效辉光', [['false', '关闭'], ['true', '开启']]],
  ['sessionFlowPalette', '流线色调', [['triad', '三色'], ['rhodes', '青蓝'], ['amber', '金黄'], ['alert', '赤红'], ['custom', '自定义']]],
]

const SESSION_FLOW_COLOR_CONTROLS = [
  ['sessionFlowColorFront', '前层'],
  ['sessionFlowColorCore', '中层'],
  ['sessionFlowColorBack', '后层'],
]

const PARTICLE_OPTIONS = [
  ['compact', '精简', 7],
  ['standard', '标准', 12],
  ['precise', '精细', 18],
]

function previewSetting(key, label, description, state) {
  return settingButtons(key, label, []).replace('<strong>', key === 'aiToolsEnabled' ? '<strong data-prts-settings-group-title role="heading" aria-level="3">' : '<strong>' + (state ? '<span data-prts-settings-status-marker="' + state + '">' + sessionStatusSignalMarkup(state) + '</span>' : '')).replace('</strong>', `</strong><small data-prts-preview-setting-description>${description}</small>`)
}

function settingMenu(key, label, options, note) {
  return `<label data-prts-setting-row="${key}" data-prts-setting-menu>
    <span><strong>${label}</strong>${note == null ? '' : `<small data-prts-setting-note id="prts-${key}-note">${note}</small>`}</span>
    <select data-prts-menu-select="${key}" aria-label="${label}"${note == null ? '' : ` aria-describedby="prts-${key}-note"`}>
      ${options.map(([value, text]) => `<option value="${value}">${text}</option>`).join('')}
    </select>
  </label>`
}

function settingButtons(key, label, options) {
  const note = key === 'heroContrast'
      ? '<small data-prts-setting-note>为新会话徽记添加柔光衬底，使它在背景图片上更清晰。</small>'
      : key === 'composerGlass'
      ? '<small data-prts-setting-note>增强输入框的背景模糊与轻微折射，关闭时使用原有材质</small>'
      : key === 'bakerLoading'
      ? '<small data-prts-setting-note>每轮正文生成时显示三点动画，完成后显示全文；中断时保留已收到的内容</small>'
      : key === 'motion'
      ? '<small data-prts-setting-note>开启后，主题动效不再跟随系统。关闭后保留必要的状态反馈。</small>'
      : key === 'railDefaultHidden'
        ? '<small data-prts-setting-note>在任意窗口宽度下默认收起 P.R.T.S. 导航，可从左侧按钮临时展开</small>'
      : key === 'conversationStyle'
        ? '<small data-prts-setting-note>立即切换会话背景、头像与消息气泡</small>'
      : key === 'conversationEmblem'
        ? '<small data-prts-setting-note>控制经典主题正文中的粒子徽记，不影响新会话徽记</small>'
      : key === 'bakerGroupAvatars'
        ? '<small data-prts-setting-note>每轮仅首条可见正文显示头像，折叠后跟随可见正文；关闭后每条回复均显示</small>'
      : key === 'sessionGlow'
        ? '<small data-prts-setting-note>为会话流线添加柔和辉光</small>'
      : key === 'sessionFlowPalette'
        ? '<small data-prts-setting-note>同时适配日间与夜间模式</small>'
      : ''
  if (['heroContrast', 'composerGlass', 'bakerLoading', 'railDefaultHidden', 'sessionGlow', 'bakerGroupAvatars', 'conversationEmblem', 'sessionPreview', 'aiToolsEnabled', 'previewOngoing', 'previewTools', 'previewWarning', 'previewDone', 'previewDoubleClick', 'previewFollowOngoing', 'previewFollowWarning'].includes(key)) return `<div data-prts-setting-row="${key}">
    <span><strong>${label}</strong>${note}</span>
    <button type="button" role="switch" aria-label="${label}" aria-checked="false" data-prts-setting-switch="${key}" ${key === 'cursor' ? 'data-prts-cursor-switch' : ''}><span aria-hidden="true"></span></button>
  </div>`
  if (key === 'cursor') return `<label data-prts-setting-row="cursor">
    <span><strong>光标模式</strong><small id="prts-cursor-description" data-prts-setting-note data-prts-cursor-description></small></span>
    <select data-prts-cursor-mode aria-label="光标模式" aria-describedby="prts-cursor-description">${options.map(([value,text])=>`<option value="${value}" data-description="${CURSOR_DESCRIPTIONS[value]}">${text}</option>`).join('')}</select>
  </label>`
  const sample = value => key === 'sessionFlowPalette'
    ? `<i data-prts-option-sample="${key}" data-prts-option-sample-value="${value}" aria-hidden="true"></i>`
    : ''
  return `<div data-prts-setting-row="${key}">
    <span><strong>${label}</strong>${note}</span>
    <div role="group" aria-label="${label}">${options.map(([value, text]) => `<button type="button" data-prts-setting-key="${key}" data-prts-setting-value="${value}">${sample(value)}<span>${text}</span></button>`).join('')}</div>
  </div>`
}


function particleMarkup() {
  return PARTICLE_OPTIONS.map(([value, label, count]) => `<button type="button" role="radio" data-prts-setting-key="particleDetail" data-prts-setting-value="${value}">
    <i data-prts-particle-detail-preview aria-hidden="true">${Array.from({ length: count }, () => '<b></b>').join('')}</i><span>${label}</span>
  </button>`).join('')
}

function sessionPinMarkup() {
  const nativePin = '<svg viewBox="0 0 16 16" width="20" height="20" fill="currentColor"><path d="M5 1h6l-1 5 3 3H9v6H7V9H3l3-3z"/></svg>'
  return `<section data-prts-settings-group>
    <h3 id="prts-pin-heading" data-prts-settings-group-title>会话置顶标记</h3>
    <div data-prts-pin-picker role="group" aria-labelledby="prts-pin-heading">
      ${Object.entries(SESSION_PIN_STYLES).map(([value, label]) => `<button type="button" data-prts-setting-key="sessionPinStyle" data-prts-setting-value="${value}" aria-label="${label}" aria-pressed="false">
        <span data-prts-pin-sample="${value}" aria-hidden="true">${value === 'native' ? nativePin : ''}</span>
        <span data-prts-pin-label>${label.split(' · ').map(part => `<span>${part}</span>`).join('<i> · </i>')}</span>
      </button>`).join('')}
    </div>
  </section>`
}

function sessionFlowPreviewMarkup() {
  const filaments = [
    ['back', 'M 3 29 C 34 8 66 36 101 17 C 126 5 151 27 177 13'],
    ['core', 'M 3 24 C 30 35 61 7 94 23 C 124 37 148 7 177 20'],
    ['front', 'M 3 18 C 34 4 66 30 96 12 C 125 -1 148 30 177 24'],
  ]
  return `<svg data-prts-session-flow-preview viewBox="0 0 180 42" preserveAspectRatio="none" aria-label="三色流线预览" role="img">
    ${filaments.map(([strand, path]) => `<g data-prts-session-flow-preview-filament="${strand}">
      <path vector-effect="non-scaling-stroke" data-prts-session-flow-preview-layer="halo" d="${path}"></path>
      <path vector-effect="non-scaling-stroke" data-prts-session-flow-preview-layer="body" d="${path}"></path>
      <path vector-effect="non-scaling-stroke" data-prts-session-flow-preview-layer="core" d="${path}"></path>
    </g>`).join('')}
  </svg>`
}

function sessionFlowColorMarkup() {
  return `<div data-prts-setting-row="sessionFlowColors" data-prts-session-flow-colors>
    <span><strong>三色调色盘</strong><small data-prts-setting-note>任意修改后切换为自定义，日夜模式均保持原色</small></span>
    <div data-prts-session-flow-color-workbench>
      ${sessionFlowPreviewMarkup()}
      <div data-prts-session-flow-color-inputs role="group" aria-label="三色流线调色盘">
        ${SESSION_FLOW_COLOR_CONTROLS.map(([key, label]) => `<label><span>${label}</span><input type="color" value="#ffffff" data-prts-setting-color data-prts-setting-key="${key}" aria-label="${label}流线颜色"><output data-prts-setting-color-output="${key}">#ffffff</output></label>`).join('')}
      </div>
    </div>
  </div>`
}

export function themeSettingsMarkup() {
  return `<div data-prts-settings-backdrop data-window-drag-exclude hidden aria-hidden="true"></div>
    <dialog id="prts-theme-settings" data-prts-theme-settings data-window-drag-exclude aria-label="P.R.T.S. 主题设置" aria-hidden="true">
      <div data-prts-settings-frame>
        <header data-prts-theme-settings-header>
          <span><small>P.R.T.S. / 设置</small><span data-prts-settings-title><strong>主题设置</strong><span data-prts-effective-motion role="status" hidden></span></span></span>
          <div data-prts-settings-summary aria-live="polite">
            <span data-prts-persistence-status style="visibility:hidden">正在保存…</span>
          </div>
          <button type="button" data-prts-theme-settings-close aria-label="关闭主题设置">×</button>
        </header>

        <div data-prts-settings-body>
        <div data-prts-settings-sidebar>
        <nav data-prts-settings-nav role="tablist" aria-label="设置分区">
          <button type="button" data-prts-settings-jump="appearance" role="tab" id="prts-tab-appearance" aria-controls="prts-page-appearance" aria-selected="true" tabindex="0">会话主题</button>
          <button type="button" data-prts-settings-jump="background" role="tab" id="prts-tab-background" aria-controls="prts-page-background" aria-selected="false" tabindex="-1">会话背景</button>
          <button type="button" data-prts-settings-jump="flow" role="tab" id="prts-tab-flow" aria-controls="prts-page-flow" aria-selected="false" tabindex="-1">侧栏卡片</button>
          <button type="button" data-prts-settings-jump="interaction" role="tab" id="prts-tab-interaction" aria-controls="prts-page-interaction" aria-selected="false" tabindex="-1">交互</button>
          <button type="button" data-prts-settings-jump="particles" role="tab" id="prts-tab-particles" aria-controls="prts-page-particles" aria-selected="false" tabindex="-1">粒子徽记</button>
          <button type="button" data-prts-settings-jump="assistance" role="tab" id="prts-tab-assistance" aria-controls="prts-page-assistance" aria-selected="false" tabindex="-1">辅助功能</button>
          <button type="button" data-prts-settings-jump="easter-eggs" role="tab" id="prts-tab-easter-eggs" aria-controls="prts-page-easter-eggs" aria-selected="false" tabindex="-1">异常信号</button>
          <button type="button" data-prts-settings-jump="ai-tools" role="tab" id="prts-tab-ai-tools" aria-controls="prts-page-ai-tools" aria-selected="false" tabindex="-1">AI 工具</button>
        </nav>
          <footer data-prts-settings-actions aria-label="全局主题设置操作">
            <div data-prts-persistence-error hidden role="alert">
              <span><strong>设置未保存</strong><small>未能保存到 DSH，可能存在连接中断、配置冲突或当前访问不支持持久保存。重试将重新提交本次修改。</small></span>
              <button type="button" data-prts-retry-save>重试保存</button>
            </div>
            <button type="button" data-prts-transfer-open data-prts-footer-action aria-haspopup="dialog" aria-expanded="false"><svg viewBox="0 0 20 20" aria-hidden="true"><path d="M6 14V3m-3 3 3-3 3 3M14 6v11m-3-3 3 3 3-3"/></svg><span>导入与导出</span></button>
            <div data-prts-reset-zone>

              <button type="button" data-prts-reset-visual data-prts-footer-action title="恢复全部主题设置" aria-label="恢复全部主题设置"><svg viewBox="0 0 20 20" aria-hidden="true"><path d="M4 7a6.5 6.5 0 1 1-.4 5M4 3v4h4"/></svg><span>恢复默认</span></button>
              <div data-prts-reset-confirm hidden role="group" aria-label="确认恢复全部主题设置">
                <span>重置全部分类的主题设置，保留主题开关、启动动画和徽记配置。</span>
                <button type="button" data-prts-reset-confirm-action>确认恢复</button>
                <button type="button" data-prts-reset-cancel>取消</button>
              </div>
            </div>
          </footer>
          ${themeTransferMarkup()}
        </div>
        <div data-prts-theme-settings-scroll>
          <section data-prts-settings-section="appearance" role="tabpanel" id="prts-page-appearance" aria-labelledby="prts-tab-appearance" tabindex="0">
          <section data-prts-conversation-settings data-prts-settings-group="first">
            <header><h3 data-prts-settings-group-title>会话主题</h3><small>选择消息的呈现方式</small></header>
            <div data-prts-conversation-cards>
              <button type="button" data-prts-setting-key="conversationStyle" data-prts-setting-value="native" aria-pressed="false"><span data-prts-conversation-sample="classic" aria-hidden="true"><i></i><i></i></span><strong>经典</strong><small>简洁正文，保留熟悉的阅读布局</small></button>
              <button type="button" data-prts-setting-key="conversationStyle" data-prts-setting-value="deck-chat" aria-pressed="false"><span data-prts-conversation-sample="baker" aria-hidden="true"><i></i><i></i></span><strong>Baker</strong><small>终末地通讯风格，圆形头像与消息气泡</small></button>
            </div>
            <div data-prts-classic-options>${settingButtons('conversationEmblem', '正文徽记', [])}</div>
            ${avatarMarkup()}
            <div data-prts-baker-options data-prts-settings-group><h3 data-prts-settings-group-title>Baker 消息选项</h3>${settingButtons('bakerGroupAvatars', '合并过程回复头像', [])}${settingButtons('bakerLoading', '回复完成前显示加载动画', [])}</div>
          </section>
          </section>
          <section data-prts-settings-section="background" role="tabpanel" id="prts-page-background" aria-labelledby="prts-tab-background" tabindex="0" hidden>
            ${backgroundMarkup(settingButtons('heroContrast', '新会话徽记增强', []))}
            <div data-prts-composer-glass-setting data-prts-settings-group><h3 data-prts-settings-group-title>输入框材质</h3>${settingButtons('composerGlass', '输入框增强毛玻璃', [])}</div>
            <small data-prts-composer-glass-required hidden>自定义背景下，输入框增强毛玻璃始终开启。</small>
          </section>
          <section data-prts-settings-common data-prts-settings-section="interaction" role="tabpanel" id="prts-page-interaction" aria-labelledby="prts-tab-interaction" tabindex="0" hidden>
            <div data-prts-settings-common-grid>
              <section data-prts-settings-group="first"><h3 data-prts-settings-group-title>交互行为</h3>
              ${COMMON_CONTROLS.filter(([key]) => ['cursor', 'railDefaultHidden', 'motion'].includes(key)).map(([key, label, options]) => settingButtons(key, label, options)).join('')}
              </section>
              <div data-prts-setting-row="cornerColor" data-prts-settings-group><span><span data-prts-corner-heading><strong data-prts-settings-group-title role="heading" aria-level="3">交互提示框颜色</strong><span data-prts-corner-modes role="group" aria-label="编辑配色模式"><button type="button" data-prts-corner-mode="light" aria-pressed="false">☀ 日间</button><button type="button" data-prts-corner-mode="dark" aria-pressed="false">☾ 夜间</button></span><button type="button" data-prts-corner-sync role="switch" aria-checked="false" title="开启后，日间和夜间共用颜色"><span>日夜共用</span><i aria-hidden="true"></i></button></span><small data-prts-setting-note>部分按钮和卡片的四角提示颜色，危险操作保持红色。</small><small data-prts-setting-note>开启后，日夜都使用当前选定模式的配色，修改也保存到该模式；关闭后各用各的，另一套配色不变。</small></span><div data-prts-corner-presets role="group" aria-label="交互提示框预设颜色">${[['黄色','#f0c800'],['白色','#ffffff'],['青色','#65ddb0'],['蓝色','#6eb7f3'],['紫色','#b487ef']].map(([name,color]) => `<button type="button" data-prts-corner-preset="${color}" aria-label="${name}" title="${name}" aria-pressed="false" style="--swatch:${color}"><i aria-hidden="true"></i></button>`).join('')}<span data-prts-corner-picker><button type="button" data-prts-corner-custom aria-expanded="false" title="选择自定义颜色"><i data-prts-corner-preview aria-hidden="true"></i><span>自定义</span></button><input type="color" data-prts-corner-color aria-label="交互提示框颜色" value="#f0c800" tabindex="-1"><span data-prts-color-editor hidden role="group" aria-label="自定义提示框颜色">${colorEditorMarkup()}</span></span></div></div>
            </div>
          </section>
          <section data-prts-settings-common data-prts-settings-section="easter-eggs" role="tabpanel" id="prts-page-easter-eggs" aria-labelledby="prts-tab-easter-eggs" tabindex="0" hidden>
            <div data-prts-settings-common-grid>
              <section data-prts-settings-group="first" data-prts-signal-settings>
                <h3 data-prts-settings-group-title>来自过去的注视</h3>
                ${settingMenu('signalMode', '触发条件', [['off', '关闭'], ['full', '仅完全权限'], ['all', '所有权限']],
                  'AI 运行时生效，不改变权限。手机上或关闭动效时不显示。')}
                <div data-prts-setting-row="signalFrequency" data-prts-setting-range-row>
                  <span><strong>初始出现概率</strong><small id="prts-signal-note" data-prts-setting-note>每轮开始时判定。抽中后约 0.5 秒出现，遇到阻挡最多等到第 5 秒。</small></span>
                  <div>
                    <input type="range" min="1" max="100" step="1" data-prts-setting-range data-prts-setting-key="signalFrequency" aria-label="初始出现概率" aria-describedby="prts-signal-note">
                    <output data-prts-signal-frequency></output>
                    <button type="button" data-prts-setting-key="signalFrequency" data-prts-setting-value="100" aria-pressed="false">每次</button>
                  </div>
                </div>
                ${settingMenu('signalMeanMinutes', '持续出现频率', SIGNAL_MEANS, '任务运行期间随机出现。')}
                ${settingMenu('signalCooldown', '最短间隔', SIGNAL_COOLDOWNS.map(value => [value, value ? value + ' 分钟' : '不限']),
                  '从上次出现时开始计时。')}
                ${settingMenu('permissionSignalLevel', '完全权限信号干扰', [['off', '关闭'], ['light', '轻微'], ['standard', '标准']],
                  '确认切换至完全权限约 0.25 秒后播放。')}
              </section>
            </div>
          </section>
          <section data-prts-settings-section="ai-tools" data-prts-ai-tools role="tabpanel" id="prts-page-ai-tools" aria-labelledby="prts-tab-ai-tools" tabindex="0" hidden>
            <div data-prts-preview-settings data-prts-settings-group="first" data-prts-ai-permission>
            <small data-prts-ai-permission-label>权限控制 · 当前 DSH 实例</small><div data-prts-preview-master>
            ${previewSetting('aiToolsEnabled', '允许 AI 定制主题', '默认开启 · 12 个定制工具，另有只读状态入口 · 影响此 DSH 实例的所有会话')}
            </div>
            <p>开启后，AI 可以通过工具调整粒子徽记、Baker 头像和背景图片、保护区域、背景模式、遮罩与材质，以及导入、导出主题配置。关闭后停止提供定制工具，仅保留只读状态入口，提示 AI 请你手动开启开关，不自行改文件绕过。手动设置不受影响；已有对话中的工具记录不会删除。</p>
            </div>
            <section data-prts-settings-group data-prts-ai-guide>
            <h3 data-prts-settings-group-title>使用说明</h3>
            <section data-prts-ai-guide-part>
              <h4 data-prts-settings-subtitle>粒子徽记 <small>3 个工具</small></h4>
              <p>将会话中的图片制作成粒子徽记，用于新会话页面或正文轮换。</p>
              <ol><li>上传图片，或让 AI 读取已生成的图片。</li><li>让 AI 制作草稿，调整轮廓、位置和缩放，先查看预览。</li><li>满意后明确要求应用到新会话徽记，或加入正文轮换。</li></ol>
              <blockquote>“把这张图片做成粒子徽记，先给我看看效果。”</blockquote>
              <details><summary>工具说明与限制</summary><dl>
                <dt><code>prts_emblem_inspect</code></dt><dd>查看徽记配置、版本与当前会话的可用图片，不修改设置。</dd>
                <dt><code>prts_emblem_preview</code></dt><dd>制作或调整粒子徽记草稿，只生成预览，不直接应用。</dd>
                <dt><code>prts_emblem_apply</code></dt><dd>经你确认后，替换新会话徽记，或添加、替换正文轮换徽记。</dd>
              </dl><p>单张来源图片最大 8 MB。徽记设置跨工作区和会话共享。粒子预览不等同于原图；配置发生变化时，AI 需要重新核对后再应用。</p></details>
            </section>
            <section data-prts-ai-guide-part>
              <h4 data-prts-settings-subtitle>Baker 头像 <small>2 个工具</small></h4>
              <p>为用户和 AI 设置头像，调整圆形裁剪，或恢复默认头像。仅在 Baker 会话样式下显示。</p>
              <ol><li>上传图片，说明要修改用户头像还是 AI 头像。</li><li>让 AI 查看当前配置，再按你的要求替换、裁剪或恢复默认。</li></ol>
              <blockquote>“把这张图片设为 AI 头像，居中裁剪。”</blockquote>
              <details><summary>工具说明与限制</summary><dl>
                <dt><code>prts_avatar_inspect</code></dt><dd>查看头像配置、原图尺寸、裁剪参数及会话图片，不修改设置。</dd>
                <dt><code>prts_avatar_apply</code></dt><dd>替换用户或 AI 头像、基于现有原图重新裁剪，或恢复默认头像。</dd>
              </dl><p>单图最大 5 MB、2500 万像素；裁剪支持 1～4 倍缩放。修改立即影响此实例所有会话，不会自动切换会话样式。替换后不保留旧原图；恢复默认会删除自定义原图。</p></details>
            </section>
            <section data-prts-ai-guide-part>
              <h4 data-prts-settings-subtitle>会话背景 <small>4 个工具</small></h4>
              <p>使用上传、AI 生成或搜索下载的图片设置背景，也可以调整重要区域保护、背景模式、遮罩和材质。</p>
              <ol><li>提供图片，或让具备相应工具的 AI 生成、寻找图片。</li><li>让 AI 将图片设为完整背景、左侧边栏背景或会话正文背景，再启用对应模式。</li></ol>
              <blockquote>“找一张适合阅读的背景图，设为完整背景，尽量保住图中的人物。”</blockquote>
              <details><summary>工具说明与限制</summary><dl>
                <dt><code>prts_background_inspect</code></dt><dd>查看背景、模式、遮罩、材质及会话可用图片。</dd>
                <dt><code>prts_background_preview</code></dt><dd>预览候选或已保存图片的日夜遮罩、裁剪效果，不修改主题；不包含气泡、文字和毛玻璃。</dd>
                <dt><code>prts_background_apply</code></dt><dd>替换或移除图片，设置或清除保护区域。</dd>
                <dt><code>prts_background_configure</code></dt><dd>切换默认、分区或完整背景，调整遮罩及五个区域的模糊度、底色不透明度。</dd>
              </dl><p>支持 PNG、JPEG、WebP、AVIF，单图最大 10 MB、4000 万像素。图片在同一实例共享，模式、遮罩和材质在同一 profile 同步。替换或移除不保留旧图；切回默认背景会保留素材。图片列表按最近出现排序，并标记同名图片的最近版本。生成与搜索需要会话已有相应工具，下载或生成的本地图片可先用 read_image 读取，无需重新上传。工具不会自动启用主题总开关。</p></details>
            </section>
            <section data-prts-ai-guide-part>
              <h4 data-prts-settings-subtitle>主题导入与导出 <small>3 个工具</small></h4>
              <p>在会话中导出主题文件，或上传主题文件，让 AI 先检查内容再导入。</p>
              <blockquote>“导出当前主题，包含素材。” “检查这个主题文件，告诉我会覆盖哪些设置。”</blockquote>
              <details><summary>工具说明与限制</summary><dl>
                <dt><code>prts_theme_export</code></dt><dd>导出可下载的主题附件，默认包含背景、头像和徽记，也可仅导出设置。</dd>
                <dt><code>prts_theme_import_preview</code></dt><dd>预检文件，列出配置变化、素材覆盖范围和无法保留的字段，不修改主题。</dd>
                <dt><code>prts_theme_import</code></dt><dd>使用预检结果导入，先保存备份附件；失败时尝试回退已写入的素材。</dd>
              </dl><p>与设置界面文件互通，最大 160 MB。完整导入会清理被替换的旧背景和头像，并为自定义徽记生成新草稿；草稿约 200 份时清理较旧且未受保护的记录，正在使用的徽记受保护。预检 15 分钟内有效，仅限当前会话，配置发生变化后需重新预检。导入可能关闭主题或 AI 工具，请先核对变化；需要恢复时可重新导入备份文件。</p></details>
            </section>
            <details><summary>工具关闭时的提示</summary><p><code>prts_theme_status</code> 始终可用，仅报告开关状态和手动开启位置，不读取素材、不修改配置。AI 应先检查此状态；关闭时先提醒你开启，不通过脚本、接口或文件编辑绕过开关。</p></details>
            </section>
          </section>
          <section data-prts-settings-section="assistance" role="tabpanel" id="prts-page-assistance" aria-labelledby="prts-tab-assistance" tabindex="0" hidden>
            <section data-prts-preview-settings data-prts-preview-feature data-prts-settings-group="first">
              <div data-prts-preview-master>
                <div data-prts-preview-feature-heading>
                  <h3 data-prts-settings-group-title>会话状态预览</h3>
                  <button type="button" role="switch" aria-label="会话状态预览" aria-checked="false" data-prts-setting-switch="sessionPreview"><span aria-hidden="true"></span></button>
                </div>
                <p data-prts-preview-setting-description>在工作区右侧查看会话进度，无需切换当前会话</p>
              </div>
              <div data-prts-preview-options>
                <section data-prts-preview-setting-group>
                  <header><h4 data-prts-settings-subtitle>悬停预览</h4><small>选择哪些状态显示详细浮窗</small></header>
                  <div data-prts-preview-status="ongoing" role="group" aria-label="运行中预览选项">
                  ${previewSetting('previewOngoing', '运行中预览', '查看思考、输出状态及已完成的回复，最新回复置顶', 'ongoing')}
                  <div data-prts-preview-details="previewOngoing">
                  ${previewSetting('previewTools', '显示工具调用', '显示工具进度，悬停查看最新正文之后的调用记录')}
                  <label data-prts-setting-row="previewReplyLimit"><span><strong>回复条数</strong><small data-prts-preview-setting-description>仅保留最新回复</small></span><select data-prts-preview-reply-limit aria-label="最多显示回复"><option value="5">最新 5 条</option><option value="10">最新 10 条</option><option value="0">不限制</option></select></label>
                  ${previewSetting('previewFollowOngoing', '运行结束后跟随', '转为待处理或已完成时，自动切换预览')}
                  </div>
                  </div>
                  <div data-prts-preview-status="warning" role="group" aria-label="待处理预览选项">
                  ${previewSetting('previewWarning', '待处理预览（回答与审批）', '查看问题或审批请求，并直接提交选择', 'warning')}
                  <div data-prts-preview-details="previewWarning">
                  ${previewSetting('previewFollowWarning', '待处理结束后跟随', '回答或审批后继续跟随；关闭则留在待处理列表')}
                  </div>
                  </div>
                  <div data-prts-preview-status="done" role="group" aria-label="已完成预览选项">
                  ${previewSetting('previewDone', '已完成预览', '查看本轮最终回复', 'done')}
                  </div>

                </section>
                <section data-prts-preview-setting-group>
                  <header><h4 data-prts-settings-subtitle>快捷操作</h4></header>
                  ${previewSetting('previewDoubleClick', '双击浮窗进入会话', '双击正文或空白区域，打开对应会话')}
                </section>
              </div>
            </section>
            ${workspacePresetMarkup()}
          </section>
          <section data-prts-settings-common data-prts-settings-section="flow" role="tabpanel" id="prts-page-flow" aria-labelledby="prts-tab-flow" tabindex="0" hidden>
            ${cardHeightMarkup()}
            ${spineColorMarkup()}
            ${sessionPinMarkup()}
            <div data-prts-settings-common-grid data-prts-settings-group><h3 data-prts-settings-group-title>当前会话动效</h3>
              ${settingMenu('sessionPlayback', '播放模式', [['off', '关闭动效'], ['auto', '智能节能'], ['eco', '始终节能'], ['full', '持续播放']], '')}
              ${settingMenu('sessionFlowStyle', '动效样式', Object.entries(SESSION_EFFECT_STYLES))}
              ${COMMON_CONTROLS.filter(([key]) => ['sessionGlow', 'sessionFlowPalette'].includes(key)).map(([key, label, options]) => settingButtons(key, label, options)).join('')}
              ${sessionFlowColorMarkup()}
              <div data-prts-setting-row="sessionSandPalette" hidden>
                <div data-prts-sand-heading><strong>沙粒颜色</strong>
                  <span data-prts-sand-modes role="group" aria-label="沙粒编辑配色模式"><button type="button" data-prts-sand-mode="light" aria-pressed="false">☀ 日间</button><button type="button" data-prts-sand-mode="dark" aria-pressed="false">☾ 夜间</button></span>
                  <button type="button" data-prts-sand-sync role="switch" aria-checked="false" title="日间和夜间共用当前选定的沙粒配色"><span>日夜共用</span><i aria-hidden="true"></i></button>
                </div>
                <div data-prts-sand-presets role="group" aria-label="沙粒颜色">
                  ${Object.entries(SAND_PALETTES).map(([value, { label, color }]) => `<button type="button" data-prts-setting-key="sessionSandPalette" data-prts-setting-value="${value}" aria-label="${label}" title="${label}" style="--swatch:${color}"><i aria-hidden="true"></i></button>`).join('')}
                  <span data-prts-sand-custom><input type="color" data-prts-setting-color data-prts-color-caption="自定义" data-prts-setting-key="sessionSandCustomColor" aria-label="自定义沙粒颜色"></span>
                </div>
              </div>
              <label data-prts-setting-row="sessionFlowSpeed" data-prts-setting-range-row data-prts-session-flow-speed>
                <span><strong>动效速度</strong></span>
                <div><input type="range" min="0.25" max="2" step="0.25" value="1" data-prts-setting-range data-prts-setting-key="sessionFlowSpeed" aria-label="当前会话动效速度"><output data-prts-session-flow-speed-output>1× · 标准</output></div>
              </label>

            </div>
          </section>

          <section data-prts-settings-advanced data-prts-settings-section="particles" role="tabpanel" id="prts-page-particles" aria-labelledby="prts-tab-particles" tabindex="0" hidden>
            <div data-prts-settings-advanced-content>
              ${customEmblemMarkup()}
              <section data-prts-particle-detail data-prts-settings-group>
                <header><h3 data-prts-settings-group-title>粒子精度</h3><span>同时调整会话与新会话徽记</span><output data-prts-advanced-summary>标准</output></header>
                <div role="radiogroup" aria-label="粒子精度">${particleMarkup()}</div>
                <label data-prts-setting-row="particleTraversalSpeed" data-prts-setting-range-row data-prts-particle-traversal>
                  <span><strong>跟随移动速度</strong><small>控制普通会话徽记移动及破碎重组的滚动距离</small></span>
                  <div><input type="range" min="0" max="2" step="0.25" value="1" data-prts-setting-range data-prts-setting-key="particleTraversalSpeed" aria-label="粒子徽记跟随移动速度"><output data-prts-particle-traversal-output>1× · 每 1 个视口重组</output></div>
                </label>
                <span data-prts-particle-error role="alert" hidden>粒子资源加载异常，主题已使用静态后备效果</span>
              </section>
            </div>
          </section>

        </div>
        </div>

      </div>
    </dialog>`
}

export function createThemeSettingsOverlay({
  document,
  trigger,
  panel,
  backdrop,
  customEmblemStore, avatarStore, backgroundStore, themeTransfer,
  onOpen = () => {},
  onVisibilityChange = () => {},
  onPreferenceChange = () => {},
  onPreferencePreview = () => {},
  onResetVisual = () => {},
  onRetrySave = () => {},
}) {
  const window = document?.defaultView
  const renderWorkspacePresets = mountWorkspacePresets(panel, onPreferenceChange)
  const cardHeightEditor = mountCardHeights({ panel, onPreferenceChange, onPreferencePreview })
  const transferEditor = mountThemeTransfer({ panel, window, transfer: themeTransfer })
  const backgroundEditor = mountBackgroundSettings({panel,window,store:backgroundStore,onChange:onPreferenceChange})
  const avatarEditor = mountAvatarSettings({panel,window,store:avatarStore})
  const customEditor = mountCustomEmblemEditor({ panel, window, store: customEmblemStore })
  const transparencyMedia = window?.matchMedia?.('(prefers-reduced-transparency: reduce)')
  const motionMedia = window?.matchMedia?.(MOTION_QUERY)
  const nativeModal = typeof panel?.showModal === 'function' && typeof panel?.close === 'function'
  let isOpen = false
  let previousFocus
  let colorDraft = '#f0c800'
  function closeColorEditor(restoreFocus = false) {
    const editor = panel?.querySelector('[data-prts-color-editor]')
    if (!editor || editor.hidden) return
    editor.hidden = true
    panel.querySelector('[data-prts-corner-custom]').setAttribute('aria-expanded', 'false')
    onPreferencePreview(cornerKey(), currentPreferences[cornerKey()])
    if (restoreFocus) panel.querySelector('[data-prts-corner-custom]').focus()
  }
  function renderColorDraft() {
    renderColorEditor(panel.querySelector('[data-prts-color-editor]'), colorDraft)
  }
  let sandEditMode = 'dark'
  let spineEditMode = 'dark'
  let cornerEditMode = 'dark'
  const cornerMode = () => currentPreferences?.cornerColorLinked ? currentPreferences.cornerColorSource : cornerEditMode
  const cornerKey = () => cornerMode() === 'light' ? 'cornerColorLight' : 'cornerColor'
  const cornerCustomKey = () => cornerMode() === 'light' ? 'cornerCustomColorLight' : 'cornerCustomColor'
  let currentPreferences
  let currentStatus
  let currentPersistence = { phase: 'idle', revision: 0 }
  let stopPermissionSignal
  let signalFrequencyDraft
  let particleTraversalSpeedDraft
  let particleTraversalSpeedDirty = false
  let sessionFlowSpeedDraft
  let sessionFlowSpeedDirty = false
  let sessionFlowColorDrafts = {}
  const sessionFlowColorDirty = new Set()
  let savedTimer
  let feedbackTimer
  let feedbackTarget
  let renderedPersistenceRevision = -1

  function focusable() {
    return [...(panel?.querySelectorAll?.(SETTINGS_FOCUSABLE) ?? [])].filter(node => !node.hidden && !node.disabled && node.closest('[hidden]') === null)
  }

  function reducedMotion() {
    return isMotionReduced(currentPreferences?.motion, motionMedia)
  }

  function showPanel() {
    if (nativeModal) {
      if (!panel.open) panel.showModal()
      backdrop.hidden = true
      return
    }
    panel.setAttribute('open', '')
    panel.setAttribute('data-prts-dialog-fallback', '')
    backdrop.hidden = false
    backdrop.setAttribute('data-prts-settings-visible', '')
  }

  function hidePanel() {
    panel.querySelector('[data-prts-preset-editor][open]')?.close()
    stopPermissionSignal?.()
    if (nativeModal) {
      if (panel.open) panel.close()
    } else {
      panel.removeAttribute('open')
      panel.removeAttribute('data-prts-dialog-fallback')
      backdrop.removeAttribute('data-prts-settings-visible')
      backdrop.hidden = true
    }
  }

  function setResetConfirmation(visible) {
    const confirmation = panel?.querySelector?.('[data-prts-reset-confirm]')
    const reset = panel?.querySelector?.('[data-prts-reset-visual]')
    if (confirmation) confirmation.hidden = !visible
    if (reset) reset.hidden = visible
  }

  function setOpen(next, restoreFocus = true) {
    if (!panel || !backdrop || !trigger) return false
    const value = Boolean(next)
    if (value === isOpen) return isOpen
    if (!value) {
      closeColorEditor()
      if (currentPreferences) onPreferencePreview(cornerKey(), currentPreferences[cornerKey()])
      commitSignalFrequency()
      commitParticleTraversalSpeed()
      commitSessionFlowSpeed()
      commitSessionFlowColors()
      cardHeightEditor.commit()
    }
    isOpen = value
    trigger.setAttribute('aria-expanded', String(isOpen))
    document.documentElement.toggleAttribute('data-prts-settings-open', isOpen)
    panel.setAttribute('aria-hidden', String(!isOpen))
    if (isOpen) {
      onVisibilityChange(true)
      cornerEditMode = document.documentElement.getAttribute('data-prts-scheme') === 'light' ? 'light' : 'dark'
      spineEditMode = cornerEditMode
      sandEditMode = cornerEditMode
      renderPreferences()
      renderParticleError()
      renderPersistence()
      previousFocus = document.activeElement
      onOpen()
      showPanel()
      panel.setAttribute('data-prts-settings-visible', '')
      ;(panel.querySelector('[data-prts-theme-settings-close]') ?? focusable()[0] ?? panel).focus?.()
    } else {
      customEditor.close?.()
      avatarEditor.close?.()
      panel.removeAttribute('data-prts-settings-visible')
      hidePanel()
      onVisibilityChange(false)
      setResetConfirmation(false)
      if (restoreFocus) (trigger.isConnected ? trigger : previousFocus)?.focus?.()
    }
    return isOpen
  }

  function normalizeParticleTraversalSpeed(value) {
    const numeric = Number(value)
    if (!Number.isFinite(numeric)) return PARTICLE_TRAVERSAL_SPEED_DEFAULT
    const clamped = Math.min(PARTICLE_TRAVERSAL_SPEED_MAX, Math.max(PARTICLE_TRAVERSAL_SPEED_MIN, numeric))
    return Math.round(clamped / PARTICLE_TRAVERSAL_SPEED_STEP) * PARTICLE_TRAVERSAL_SPEED_STEP
  }

  function currentParticleTraversalSpeed() {
    return normalizeParticleTraversalSpeed(
      particleTraversalSpeedDirty ? particleTraversalSpeedDraft : currentPreferences?.particleTraversalSpeed,
    )
  }

  function normalizeSessionFlowSpeed(value) {
    const numeric = Number(value)
    if (!Number.isFinite(numeric)) return SESSION_FLOW_SPEED_DEFAULT
    const clamped = Math.min(SESSION_FLOW_SPEED_MAX, Math.max(SESSION_FLOW_SPEED_MIN, numeric))
    return Math.round(clamped / SESSION_FLOW_SPEED_STEP) * SESSION_FLOW_SPEED_STEP
  }

  function currentSessionFlowSpeed() {
    return normalizeSessionFlowSpeed(
      sessionFlowSpeedDirty ? sessionFlowSpeedDraft : currentPreferences?.sessionFlowSpeed,
    )
  }

  function normalizeSessionFlowColor(value, fallback = '#ffffff') {
    return typeof value === 'string' && /^#[\da-f]{6}$/i.test(value) ? value.toLowerCase() : fallback
  }

  function currentSessionFlowColor(key) {
    return normalizeSessionFlowColor(
      sessionFlowColorDirty.has(key) ? sessionFlowColorDrafts[key] : currentPreferences?.[key],
      '#ffffff',
    )
  }

  function activeSessionFlowPalette() {
    return sessionFlowColorDirty.size > 0 ? 'custom' : currentPreferences?.sessionFlowPalette
  }

  function conciseNumber(value) {
    return String(Number(Number(value).toFixed(2)))
  }

  function particleTraversalLabel(value) {
    const speed = normalizeParticleTraversalSpeed(value)
    if (speed === 0) return '0× · 静止 / 不重组'
    return `${conciseNumber(speed)}× · 每 ${conciseNumber(1 / speed)} 个视口重组`
  }

  function renderSignalFrequency() {
    const value = signalFrequencyDraft ?? currentPreferences.signalFrequency ?? DEFAULT_PREFERENCES.signalFrequency
    const range = panel.querySelector('input[data-prts-setting-key="signalFrequency"]')
    if (range.valueAsNumber !== value) range.value = String(value)
    range.setAttribute('aria-valuetext', value === 100 ? '100% · 每次' : value + '%')
    const every = panel.querySelector('button[data-prts-setting-key="signalFrequency"]')
    every.classList.toggle('is-selected', value === 100)
    every.setAttribute('aria-pressed', String(value === 100))
    setText(panel.querySelector('[data-prts-signal-frequency]'), value + '%')
  }

  function commitSignalFrequency() {
    const value = signalFrequencyDraft
    signalFrequencyDraft = undefined
    if (value != null && value !== currentPreferences.signalFrequency) onPreferenceChange('signalFrequency', value)
  }

  function renderParticleTraversal() {
    if (!panel || !currentPreferences) return
    const value = currentParticleTraversalSpeed()
    const range = panel.querySelector('input[data-prts-setting-range][data-prts-setting-key="particleTraversalSpeed"]')
    if (range && range.value !== String(value)) range.value = String(value)
    setText(panel.querySelector('[data-prts-particle-traversal-output]'), particleTraversalLabel(value))
  }

  function sessionFlowSpeedLabel(value) {
    const speed = normalizeSessionFlowSpeed(value)
    const description = speed < 1 ? '缓慢' : speed === 1 ? '标准' : speed <= 1.5 ? '快速' : '高速'
    return `${conciseNumber(speed)}× · ${description}`
  }

  function renderSessionFlowSpeed() {
    if (!panel || !currentPreferences) return
    const value = currentSessionFlowSpeed()
    const range = panel.querySelector('input[data-prts-setting-range][data-prts-setting-key="sessionFlowSpeed"]')
    if (range && range.value !== String(value)) range.value = String(value)
    setText(panel.querySelector('[data-prts-session-flow-speed-output]'), sessionFlowSpeedLabel(value))
  }

  function renderSessionFlowColors() {
    if (!panel || !currentPreferences) return
    for (const [key] of SESSION_FLOW_COLOR_CONTROLS) {
      const value = currentSessionFlowColor(key)
      const input = panel.querySelector(`input[data-prts-setting-color][data-prts-setting-key="${key}"]`)
      if (input && input.value !== value) input.value = value
      setText(panel.querySelector(`[data-prts-setting-color-output="${key}"]`), value)
    }
    const preview = panel.querySelector('[data-prts-session-flow-preview]')
    if (preview) {
      preview.dataset.prtsSessionFlowPreviewPalette = activeSessionFlowPalette() || 'triad'
      preview.style.setProperty('--prts-session-flow-back', currentSessionFlowColor('sessionFlowColorBack'))
      preview.style.setProperty('--prts-session-flow-core', currentSessionFlowColor('sessionFlowColorCore'))
      preview.style.setProperty('--prts-session-flow-front', currentSessionFlowColor('sessionFlowColorFront'))
    }
    for (const button of panel.querySelectorAll('button[data-prts-setting-key="sessionFlowPalette"]')) {
      const selected = button.dataset.prtsSettingValue === activeSessionFlowPalette()
      button.classList.toggle('is-selected', selected)
      button.setAttribute('aria-pressed', String(selected))
    }
  }

  function commitParticleTraversalSpeed() {
    if (!particleTraversalSpeedDirty || !currentPreferences) return false
    const value = currentParticleTraversalSpeed()
    particleTraversalSpeedDirty = false
    particleTraversalSpeedDraft = value
    if (value !== normalizeParticleTraversalSpeed(currentPreferences.particleTraversalSpeed)) {
      onPreferenceChange('particleTraversalSpeed', value)
    } else {
      renderParticleTraversal()
    }
    return true
  }

  function commitSessionFlowSpeed() {
    if (!sessionFlowSpeedDirty || !currentPreferences) return false
    const value = currentSessionFlowSpeed()
    sessionFlowSpeedDirty = false
    sessionFlowSpeedDraft = value
    if (value !== normalizeSessionFlowSpeed(currentPreferences.sessionFlowSpeed)) {
      onPreferenceChange('sessionFlowSpeed', value)
    } else {
      renderSessionFlowSpeed()
    }
    return true
  }

  function commitSessionFlowColor(key) {
    if (!sessionFlowColorDirty.has(key) || !currentPreferences) return false
    const value = currentSessionFlowColor(key)
    sessionFlowColorDirty.delete(key)
    sessionFlowColorDrafts[key] = value
    if (value !== normalizeSessionFlowColor(currentPreferences[key]) || currentPreferences.sessionFlowPalette !== 'custom') {
      onPreferenceChange(key, value)
    } else {
      renderSessionFlowColors()
    }
    return true
  }

  function commitSessionFlowColors() {
    let committed = false
    for (const key of [...sessionFlowColorDirty]) committed = commitSessionFlowColor(key) || committed
    return committed
  }

  function renderPersistence() {
    const status = panel?.querySelector?.('[data-prts-persistence-status]')
    const error = panel?.querySelector?.('[data-prts-persistence-error]')
    if (!status || !error) return
    const phase = currentPersistence?.phase || 'idle'
    const revision = Number(currentPersistence?.revision) || 0
    const failed = phase === 'error'
    if (error.hidden === failed) error.hidden = !failed
    if (phase === 'saved' && revision === renderedPersistenceRevision) return
    if (savedTimer !== undefined) window?.clearTimeout?.(savedTimer)
    savedTimer = undefined
    // Keep the live region in the header layout through save, ack and dismissal.
    const visible = phase === 'saved' || phase === 'saving'
    if (visible) setText(status, phase === 'saved' ? '已保存' : '正在保存…')
    status.style.visibility = visible ? 'visible' : 'hidden'
    if (phase === 'saved') {
      renderedPersistenceRevision = revision
      savedTimer = window?.setTimeout?.(() => { status.style.visibility = 'hidden'; savedTimer = undefined }, reducedMotion() ? 500 : 1200)
    }
  }

  function renderParticleError() {
    const particleError = panel.querySelector('[data-prts-particle-error]')
    if (particleError) particleError.hidden = currentStatus?.particle?.phase !== 'error'
  }

  function renderSignals() {
    const level = !currentPreferences.permissionSignal ? 'off' : currentPreferences.permissionSignalLight ? 'light' : 'standard'
    setText(panel.querySelector('#prts-permissionSignalLevel-note'), level === 'off'
      ? '切换至完全权限时不播放干扰。此项不改变权限。'
      : '确认切换至完全权限约 0.25 秒后，' + (level === 'light'
        ? '画面轻微错位一次。' : '画面短暂撕裂、分色，随后出现两次逐渐减弱的干扰。'))
    for (const key of ['signalMode', 'signalMeanMinutes', 'signalCooldown', 'permissionSignalLevel']) {
      panel.querySelector(`[data-prts-menu-select="${key}"]`).value = key === 'permissionSignalLevel' ? level : currentPreferences[key] ?? DEFAULT_PREFERENCES[key]
    }
    for (const key of ['signalFrequency', 'signalMeanMinutes', 'signalCooldown']) {
      panel.querySelector(`[data-prts-setting-row="${key}"]`).hidden = currentPreferences.signalMode === 'off'
    }
    renderSignalFrequency()
    const { signalMeanMinutes, signalCooldown } = currentPreferences
    setText(panel.querySelector('#prts-signalMeanMinutes-note'), signalMeanMinutes
      ? '任务中可多次随机出现，' + (signalCooldown ? '冷却结束后' : '') + '平均等待 ' + signalMeanMinutes + ' 分钟。'
      : '仅在每轮任务开始时判定一次。')
    setText(panel.querySelector('#prts-signalCooldown-note'), signalCooldown
      ? '从上次出现时计时，' + signalCooldown + ' 分钟内所有会话均不会出现。连续触发请选「不限」。'
      : '不设冷却时间，连续任务也可触发。')
  }

  function renderCornerColors() {
    panel.querySelector('[data-prts-corner-modes]').hidden = currentPreferences.cornerColorLinked
    panel.querySelector('[data-prts-corner-sync]').setAttribute('aria-checked', String(currentPreferences.cornerColorLinked))
    for (const mode of panel.querySelectorAll('[data-prts-corner-mode]')) mode.setAttribute('aria-pressed', String(mode.dataset.prtsCornerMode === cornerEditMode))
    const cornerColor = panel.querySelector('[data-prts-corner-color]')
    if (cornerColor) cornerColor.value = currentPreferences[cornerCustomKey()]
    panel.querySelector('[data-prts-corner-preview]')?.style.setProperty('--swatch', currentPreferences[cornerCustomKey()])
    const customButton = panel.querySelector('[data-prts-corner-custom]')
    const customApplied = currentPreferences[cornerKey()] === currentPreferences[cornerCustomKey()]
    customButton.setAttribute('aria-pressed', String(customApplied))
    customButton.title = customApplied ? '自定义颜色已应用，点击编辑' : '选择自定义颜色'
    for (const preset of panel.querySelectorAll('[data-prts-corner-preset]')) preset.setAttribute('aria-pressed', String(preset.dataset.prtsCornerPreset === currentPreferences[cornerKey()]))
  }

  function renderChoice(button, value) {
    const selected = String(value) === button.dataset.prtsSettingValue
    button.classList.toggle('is-selected', selected)
    button.setAttribute('aria-pressed', String(selected))
    if (button.getAttribute('role') === 'radio') button.setAttribute('aria-checked', String(selected))
  }

  function renderSandColors() {
    const sandMode = currentPreferences.sessionSandColorLinked ? currentPreferences.sessionSandColorSource : sandEditMode
    const sandSuffix = sandMode === 'light' ? 'Light' : ''
    const paletteKey = 'sessionSandPalette' + sandSuffix
    const customKey = 'sessionSandCustomColor' + sandSuffix
    panel.querySelector('[data-prts-sand-modes]').hidden = currentPreferences.sessionSandColorLinked
    panel.querySelector('[data-prts-sand-sync]').setAttribute('aria-checked', String(currentPreferences.sessionSandColorLinked))
    for (const button of panel.querySelectorAll('[data-prts-sand-mode]')) button.setAttribute('aria-pressed', String(button.dataset.prtsSandMode === sandMode))
    for (const button of panel.querySelectorAll('[data-prts-sand-presets] > button')) {
      button.dataset.prtsSettingKey = paletteKey
      renderChoice(button, currentPreferences[paletteKey])
    }
    const sandPicker = panel.querySelector('[data-prts-sand-custom]')
    const sandInput = sandPicker.querySelector('input')
    sandInput.dataset.prtsSettingKey = customKey
    sandInput.value = currentPreferences[customKey] ?? DEFAULT_PREFERENCES[customKey]
    sandPicker.querySelector('button')?.setAttribute('aria-pressed', String(currentPreferences[paletteKey] === 'custom'))
  }

  function renderSessionEffect() {
    const { sessionFlow, sessionFlowStyle: style = 'resonance', sessionPlayback = 'auto' } = currentPreferences
    const mode = sessionFlow === false ? 'off' : sessionPlayback
    const flow = style === 'flow'
    const still = mode === 'eco' && !flow
    panel.querySelector('[data-prts-menu-select="sessionPlayback"]').value = mode
    panel.querySelector('[data-prts-menu-select="sessionFlowStyle"]').value = style
    const saving = flow ? '流线保持原速，每秒约 12 帧' : style === 'electric' ? '电弧收成水平线' : '粒子静止在底部'
    setText(panel.querySelector('#prts-sessionPlayback-note'), mode === 'off' ? '隐藏当前会话动效，保留样式设置。'
      : mode === 'full' ? '空闲时仍按设定速度播放。'
      : (mode === 'auto' ? '无操作 15 秒后，' : '') + saving + '。')
    const show = (key, visible = true) => {
      panel.querySelector(`[data-prts-setting-row="${key}"]`).hidden = mode === 'off' || !visible
    }
    show('sessionFlowStyle')
    show('sessionSandPalette', style === 'resonance')
    show('sessionGlow', flow)
    show('sessionFlowPalette', flow)
    show('sessionFlowColors', flow && activeSessionFlowPalette() === 'custom')
    show('sessionFlowSpeed', !still)
  }

  // Opening the workbench initializes every control. Later updates can include
  // several keys (presets, imports or host sync), even on different tabs.
  function renderPreferences(previous) {
    const preferences = currentPreferences
    if (!preferences) return
    const changed = key => !previous || previous[key] !== preferences[key]
    if (changed('conversationStyle')) {
      const emblemNote = panel.querySelector('[data-prts-emblem-baker-note]')
      if (emblemNote) emblemNote.hidden = preferences?.conversationStyle !== 'deck-chat'
      panel.querySelector('[data-prts-classic-options]').hidden = preferences?.conversationStyle === 'deck-chat'
      panel.querySelector('[data-prts-baker-options]').hidden = preferences?.conversationStyle !== 'deck-chat'
      panel.querySelector('[data-prts-avatars]').hidden = preferences?.conversationStyle !== 'deck-chat'
    }
    if (changed('backgroundMode')) {
      const customBackground = preferences.backgroundMode !== 'off'
      panel.querySelector('[data-prts-background-hero-setting]').hidden = !customBackground
      panel.querySelector('[data-prts-composer-glass-setting]').hidden = customBackground
      panel.querySelector('[data-prts-composer-glass-required]').hidden = !customBackground
    }
    if (changed('conversationStyle') || PREFERENCE_GROUPS.background.some(changed)) backgroundEditor.update(preferences)
    if (SIGNAL_KEYS.some(changed)) renderSignals()
    if (Object.keys(CARD_HEIGHT_DEFAULTS).some(changed)) cardHeightEditor.update(preferences)
    if (Object.keys(SPINE_COLOR_DEFAULTS).some(changed)) renderSpineColors(panel, preferences, spineEditMode)
    if (['cornerColorLinked', 'cornerColorSource', cornerKey(), cornerCustomKey()].some(changed)) renderCornerColors()
    if (changed('cursor')) {
      const cursorSelect = panel.querySelector('[data-prts-cursor-mode]')
      if (cursorSelect) cursorSelect.value = currentPreferences.cursor
      const cursorDescription = panel.querySelector('[data-prts-cursor-description]')
      setText(cursorDescription, CURSOR_DESCRIPTIONS[currentPreferences.cursor])
    }
    if (changed('previewReplyLimit')) panel.querySelector('[data-prts-preview-reply-limit]').value = String(preferences.previewReplyLimit)
    if (changed('previewOngoing')) panel.querySelector('[data-prts-setting-row="previewReplyLimit"]').hidden = preferences.previewOngoing === false
    if (changed('workspaceOrganizer') || changed('workspacePresetsOnly') || changed('workspacePresets')) renderWorkspacePresets(preferences)
    if (changed('sessionPreview')) panel.querySelector('[data-prts-preview-options]').hidden = preferences.sessionPreview === false
    for (const details of panel.querySelectorAll('[data-prts-preview-details]')) {
      const key = details.dataset.prtsPreviewDetails
      if (changed(key)) details.hidden = preferences[key] === false
    }
    if (['sessionFlow', 'sessionFlowStyle', 'sessionPlayback', 'sessionFlowPalette'].some(changed)) renderSessionEffect()
    if (PREFERENCE_GROUPS.conversation.some(key => key.startsWith('sessionSand') && changed(key))) renderSandColors()
    if (changed('sessionFlowPalette') || SESSION_FLOW_COLOR_CONTROLS.some(([key]) => changed(key))) renderSessionFlowColors()
    if (changed('sessionFlowSpeed')) renderSessionFlowSpeed()
    if (changed('particleTraversalSpeed')) renderParticleTraversal()
    if (changed('motion') || changed('glass')) renderMediaState()
    for (const toggle of panel.querySelectorAll('[data-prts-setting-switch]')) {
      const key = toggle.dataset.prtsSettingSwitch
      if (!changed(key)) continue
      const enabled = key === 'cursor' ? currentPreferences.cursor === 'prts'
        : key === 'railDefaultHidden' ? currentPreferences[key] === true : currentPreferences[key] !== false
      toggle.setAttribute('aria-checked', String(enabled))
      toggle.classList.toggle('is-active', enabled)
    }
    const detailChanged = changed('conversationParticleDensity') || changed('heroParticleDensity')
    const particleDetail = detailChanged && resolveParticleDetail(preferences)
    if (detailChanged) {
      const detailSummary = panel.querySelector('[data-prts-advanced-summary]')
      setText(detailSummary, PARTICLE_OPTIONS.find(([value]) => value === particleDetail)?.[1] ?? '标准')
    }
    for (const button of panel.querySelectorAll('button[data-prts-setting-key]')) {
      const key = button.dataset.prtsSettingKey
      // These controls also track drafts or the selected day/night color mode.
      if (key === 'signalFrequency' || key === 'sessionFlowPalette' || key.startsWith('sessionSandPalette')) continue
      if (key === 'particleDetail') {
        if (detailChanged) renderChoice(button, particleDetail)
      } else if (changed(key)) renderChoice(button, preferences[key])
    }
  }

  function markFeedback(target) {
    if (!target) return
    if (feedbackTimer !== undefined) window?.clearTimeout?.(feedbackTimer)
    feedbackTarget?.removeAttribute?.('data-prts-setting-feedback')
    feedbackTarget = target
    target.setAttribute('data-prts-setting-feedback', '')
    feedbackTimer = window?.setTimeout?.(() => {
      target.removeAttribute('data-prts-setting-feedback')
      if (feedbackTarget === target) feedbackTarget = undefined
      feedbackTimer = undefined
    }, 300)
  }

  let activeSection = 'appearance'
  const sectionScroll = new Map()
  function selectSection(key, focus = false) {
    const scroller = panel?.querySelector('[data-prts-theme-settings-scroll]')
    const section = panel?.querySelector(`[data-prts-settings-section="${key}"]`)
    if (!scroller || !section) return
    if (key === 'particles') void customEditor.prefetch?.()
    if (key !== activeSection) {
      stopPermissionSignal?.()
      sectionScroll.set(activeSection, scroller.scrollTop)
      customEditor.cancelReorder?.()
      for (const page of panel.querySelectorAll('[data-prts-settings-section]')) page.hidden = page !== section
      activeSection = key
      scroller.scrollTop = sectionScroll.get(key) || 0
      setResetConfirmation(false)
    }
    for (const tab of panel.querySelectorAll('[data-prts-settings-jump]')) {
      const selected = tab.dataset.prtsSettingsJump === key
      tab.setAttribute('aria-selected', String(selected))
      tab.tabIndex = selected ? 0 : -1
      if (selected && focus) {
        tab.focus({ preventScroll: true })
        tab.scrollIntoView?.({ block: 'nearest', inline: 'nearest' })
      }
    }
  }

  function onPanelClick(event) {
    if (event.target === panel) { setOpen(false); return }
    if (!event.target?.closest?.('[data-prts-corner-picker]')) closeColorEditor()
    const target = event.target?.closest?.('button')
    if (!target) return
    if (target.hasAttribute('data-prts-sand-mode')) {
      sandEditMode = target.dataset.prtsSandMode
      renderSandColors()
      return
    }
    if (target.hasAttribute('data-prts-sand-sync')) {
      if (currentPreferences.sessionSandColorLinked) sandEditMode = currentPreferences.sessionSandColorSource
      onPreferenceChange('sessionSandColorLink', currentPreferences.sessionSandColorLinked ? false : sandEditMode)
      return
    }
    if (target.hasAttribute('data-prts-spine-swatch')) { onPreferenceChange(target.dataset.prtsSpineKey, target.dataset.prtsSettingValue); return }
    if (target.hasAttribute('data-prts-spine-mode')) { spineEditMode = target.dataset.prtsSpineMode; renderSpineColors(panel, currentPreferences, spineEditMode); return }
    if (target.hasAttribute('data-prts-spine-sync')) { if (currentPreferences.spineColorLinked) spineEditMode = currentPreferences.spineColorSource; onPreferenceChange('spineColorLink', currentPreferences.spineColorLinked ? false : spineEditMode); return }
    if (target.hasAttribute('data-prts-spine-reset')) { spineEditMode = document.documentElement.dataset.prtsScheme === 'light' ? 'light' : 'dark'; onPreferenceChange('spineColorsReset'); return }
    if (target.hasAttribute('data-prts-corner-mode')) { onPreferencePreview(cornerKey(), currentPreferences[cornerKey()]); cornerEditMode = target.dataset.prtsCornerMode; renderCornerColors(); return }
    if (target.hasAttribute('data-prts-corner-sync')) { if (currentPreferences.cornerColorLinked) cornerEditMode = currentPreferences.cornerColorSource; onPreferenceChange('cornerColorLink', currentPreferences.cornerColorLinked ? false : cornerEditMode); return }
    if (target.hasAttribute('data-prts-color-cancel')) { closeColorEditor(true); return }
    if (target.hasAttribute('data-prts-color-apply')) {
      if (panel.querySelector('[data-prts-color-hex]').getAttribute('aria-invalid') === 'true') return
      onPreferenceChange(cornerCustomKey(), colorDraft); closeColorEditor(true); return
    }
    if (target.hasAttribute('data-prts-corner-custom')) {
      const editor = panel.querySelector('[data-prts-color-editor]')
      if (!editor.hidden) { closeColorEditor(); return }
      colorDraft = currentPreferences[cornerCustomKey()]
      renderColorDraft(); editor.hidden = false
      editor.removeAttribute('data-open-below')
      const scroller = panel.querySelector('[data-prts-theme-settings-scroll]')
      if (editor.getBoundingClientRect().top < (scroller?.getBoundingClientRect().top ?? 0)) editor.setAttribute('data-open-below', '')
      target.setAttribute('aria-expanded', 'true')
      editor.querySelector('[data-prts-color-hex]').focus()
      return
    }
    if (target.hasAttribute('data-prts-corner-preset')) { onPreferenceChange(cornerKey(), target.dataset.prtsCornerPreset); return }
    if (target.hasAttribute('data-prts-settings-jump')) {
      selectSection(target.dataset.prtsSettingsJump)
      return
    }
    if (target.hasAttribute('data-prts-theme-settings-close')) { setOpen(false); return }
    if (target.hasAttribute('data-prts-setting-switch')) {
      const key = target.dataset.prtsSettingSwitch
      const enabled = target.getAttribute('aria-checked') === 'true'
      onPreferenceChange(key, key === 'cursor' ? (enabled ? 'system' : 'prts') : !enabled)
      return
    }
    if (target.hasAttribute('data-prts-setting-key')) {
      const raw = target.dataset.prtsSettingValue
      if (target.dataset.prtsSettingKey === 'sessionPinStyle') {
        playSessionPin(target.querySelector('[data-prts-pin-sample]'))
        if (currentPreferences.sessionPinStyle === raw) return
      }
      if (target.dataset.prtsSettingKey === 'sessionFlowPalette') {
        sessionFlowColorDirty.clear()
        sessionFlowColorDrafts = {}
      }
      markFeedback(target)
      const key = target.dataset.prtsSettingKey
      const value = key === 'signalFrequency' ? Number(raw)
        : raw === 'true' ? true : raw === 'false' ? false : raw
      onPreferenceChange(key, value)
      return
    }
    if (target.hasAttribute('data-prts-retry-save')) { onRetrySave(); return }
    if (target.hasAttribute('data-prts-reset-visual')) { setResetConfirmation(true); return }
    if (target.hasAttribute('data-prts-reset-cancel')) { setResetConfirmation(false); return }
    if (target.hasAttribute('data-prts-reset-confirm-action')) {
      particleTraversalSpeedDirty = false
      particleTraversalSpeedDraft = undefined
      sessionFlowSpeedDirty = false
      sessionFlowSpeedDraft = undefined
      sessionFlowColorDirty.clear()
      sessionFlowColorDrafts = {}
      setResetConfirmation(false)
      onResetVisual()
    }
  }

  function onPanelInput(event) {
    const target = event.target
    if (target?.matches?.('[data-prts-color-channel-index], [data-prts-color-hex]')) {
      if (target.hasAttribute('data-prts-color-hex')) {
        const value = target.value.trim()
        if (!/^#?[0-9a-f]{6}$/i.test(value)) { target.setAttribute('aria-invalid', 'true'); panel.querySelector('[data-prts-color-apply]').disabled = true; return }
        colorDraft = (value.startsWith('#') ? value : '#' + value).toLowerCase()
      } else {
        const channels = [...panel.querySelectorAll('[data-prts-color-channel-index]')].map(input => Number(input.value).toString(16).padStart(2, '0'))
        colorDraft = '#' + channels.join('')
      }
      renderColorDraft()
      onPreferencePreview(cornerKey(), colorDraft)
      return
    }
    if (target?.matches?.('[data-prts-corner-color]')) { onPreferencePreview(cornerKey(), target.value); return }
    if (target?.matches?.('[data-prts-preview-reply-limit]')) { onPreferenceChange('previewReplyLimit', Number(target.value)); return }
    if (target?.matches?.('[data-prts-spine-color]')) { onPreferencePreview(target.dataset.prtsSettingKey, target.value); return }
    if (target?.matches?.('[data-prts-sand-custom] input')) { onPreferencePreview(target.dataset.prtsSettingKey, target.value); return }
    if (target?.matches?.('input[data-prts-setting-color]')) {
      const key = target.dataset.prtsSettingKey
      const value = normalizeSessionFlowColor(target.value, currentSessionFlowColor(key))
      sessionFlowColorDrafts[key] = value
      sessionFlowColorDirty.add(key)
      renderSessionFlowColors()
      onPreferencePreview(key, value)
      return
    }
    if (!target?.matches?.('input[data-prts-setting-range]')) return
    const value = Number(target.value)
    if (!Number.isFinite(value)) return
    if (target.dataset.prtsSettingKey === 'signalFrequency') {
      signalFrequencyDraft = value
      renderSignalFrequency()
      return
    }
    if (target.dataset.prtsSettingKey === 'particleTraversalSpeed') {
      particleTraversalSpeedDraft = normalizeParticleTraversalSpeed(value)
      particleTraversalSpeedDirty = true
      renderParticleTraversal()
      onPreferencePreview('particleTraversalSpeed', particleTraversalSpeedDraft)
      return
    } else if (target.dataset.prtsSettingKey === 'sessionFlowSpeed') {
      sessionFlowSpeedDraft = normalizeSessionFlowSpeed(value)
      sessionFlowSpeedDirty = true
      renderSessionFlowSpeed()
      onPreferencePreview('sessionFlowSpeed', sessionFlowSpeedDraft)
      return
    } else {
      return
    }
  }

  function onKeydown(event) {
    if (!isOpen) return
    const tab = event.target.closest?.('[data-prts-settings-jump]')
    if (tab && ['ArrowUp','ArrowDown','ArrowLeft','ArrowRight','Home','End'].includes(event.key)) {
      event.preventDefault()
      const tabs = [...panel.querySelectorAll('[data-prts-settings-jump]')]
      const index = tabs.indexOf(tab)
      const next = event.key === 'Home' ? 0 : event.key === 'End' ? tabs.length-1
        : (index + (['ArrowRight','ArrowDown'].includes(event.key) ? 1 : -1) + tabs.length) % tabs.length
      selectSection(tabs[next].dataset.prtsSettingsJump, true)
      return
    }
    if (event.key === 'Escape') { event.preventDefault(); if (!panel.querySelector('[data-prts-color-editor]').hidden) { event.stopPropagation(); closeColorEditor(true) } else setOpen(false); return }
    if (nativeModal || event.key !== 'Tab') return
    const nodes = focusable()
    if (!nodes.length) return
    const first = nodes[0]
    const last = nodes.at(-1)
    if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus() }
    else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus() }
  }

  function onCancel(event) {
    // File inputs also emit bubbling cancel events when their picker is dismissed.
    if (event.target !== panel) return
    event.preventDefault(); setOpen(false)
  }
  const toggle = () => setOpen(!isOpen)
  const closeFromBackdrop = () => setOpen(false)
  function renderMediaState() {
    if (!isOpen || !currentPreferences) return
    if (reducedMotion()) stopPermissionSignal?.()
    const motionStatus = panel.querySelector('[data-prts-effective-motion]')
    const message = !motionMedia?.matches || currentPreferences.motion === 'reduced' ? ''
      : currentPreferences.motion === 'on' ? '已独立开启动效' : '系统已减少动态效果'
    motionStatus.hidden = !message
    setText(motionStatus, message)
    const transparency = panel.querySelector('[data-prts-transparency-status]')
    if (transparency) transparency.hidden = !(currentPreferences.glass !== 'off' && transparencyMedia?.matches)
  }
  const commitFromControl = event => {
    const target = event.target
    if (target?.matches?.('[data-prts-menu-select]')) {
      const key = target.dataset.prtsMenuSelect
      if (event.type !== 'change') return
      if (key === 'permissionSignalLevel') {
        stopPermissionSignal?.()
        if (target.value !== 'off' && !reducedMotion()) {
          stopPermissionSignal = playPermissionSignal(target.closest('[data-prts-settings-section]'), 'settings', target.value === 'light')
        }
      }
      const numeric = key === 'signalCooldown' || key === 'signalMeanMinutes'
      onPreferenceChange(key, numeric ? Number(target.value) : target.value)
      return
    }
    if (target?.matches?.('[data-prts-cursor-mode]')) { if (event.type === 'change') onPreferenceChange('cursor', target.value); return }
    if (target?.matches?.('[data-prts-sand-custom] input')) { if (event.type === 'change') onPreferenceChange(target.dataset.prtsSettingKey, target.value); return }
    if (target?.matches?.('[data-prts-corner-color]')) { if (event.type === 'change') onPreferenceChange(cornerCustomKey(), target.value); return }
    if (target?.matches?.('[data-prts-spine-color]')) {
      if (event.type === 'change') onPreferenceChange(spineCustomColorKey(target.dataset.prtsSettingKey), target.value)
      return
    }
    if (target?.matches?.('input[data-prts-setting-color]')) {
      if (event.type === 'change' || event.type === 'focusout') commitSessionFlowColor(target.dataset.prtsSettingKey)
      return
    }
    if (!target?.matches?.('input[data-prts-setting-range]')) return
    if (target.dataset.prtsSettingKey === 'signalFrequency') commitSignalFrequency()
    if (target.dataset.prtsSettingKey === 'particleTraversalSpeed') commitParticleTraversalSpeed()
    if (target.dataset.prtsSettingKey === 'sessionFlowSpeed') commitSessionFlowSpeed()
  }

  const pageControls = mountPageControls({ panel, window, onColorPreview(control, draft) {
    const key = control.dataset.prtsSettingKey
    if (key === 'sessionSandCustomColor' || key === 'sessionSandCustomColorLight') {
      onPreferencePreview(key, draft)
      return
    }
    const value = draft ?? currentPreferences?.[key]
    if (value === undefined) return
    onPreferencePreview(key, value)
    if (key?.startsWith('sessionFlowColor')) {
      panel.querySelector('[data-prts-session-flow-preview]')?.style.setProperty('--prts-session-flow-' + key.slice(16).toLowerCase(), value)
    }
  } })
  trigger?.addEventListener('click', toggle)
  panel?.addEventListener('click', onPanelClick)
  selectSection('appearance')
  panel?.addEventListener('cancel', onCancel)
  panel?.addEventListener('input', onPanelInput)
  panel?.addEventListener('change', commitFromControl)
  panel?.addEventListener('pointerup', commitFromControl)
  panel?.addEventListener('focusout', commitFromControl)
  backdrop?.addEventListener('click', closeFromBackdrop)
  document.addEventListener('keydown', onKeydown)
  transparencyMedia?.addEventListener?.('change', renderMediaState)
  motionMedia?.addEventListener?.('change', renderMediaState)

  return {
    update(preferences, status, persistenceState = currentPersistence) {
      const previous = currentPreferences
      const controlsChanged = preferences !== previous
      const particleChanged = status?.particle?.phase !== currentStatus?.particle?.phase
      const persistenceChanged = persistenceState?.revision !== currentPersistence?.revision
        || persistenceState?.phase !== currentPersistence?.phase
      currentPreferences = preferences
      currentStatus = status
      currentPersistence = persistenceState ?? { phase: 'idle', revision: 0 }
      if (!isOpen) return
      if (!preferences.permissionSignal) stopPermissionSignal?.()
      if (controlsChanged) renderPreferences(previous)
      if (particleChanged) renderParticleError()
      if (persistenceChanged) renderPersistence()
    },
    open: () => setOpen(true),
    close: () => setOpen(false),
    toggle,
    dispose() {
      pageControls.dispose()
      cardHeightEditor.dispose()
      transferEditor.dispose()
      customEditor.dispose()
      avatarEditor.dispose()
      backgroundEditor.dispose()
      isOpen = false
      hidePanel()
      onVisibilityChange(false)
      if (savedTimer !== undefined) window?.clearTimeout?.(savedTimer)
      if (feedbackTimer !== undefined) window?.clearTimeout?.(feedbackTimer)
      feedbackTarget?.removeAttribute?.('data-prts-setting-feedback')
      trigger?.setAttribute('aria-expanded', 'false')
      trigger?.removeEventListener('click', toggle)
      panel?.removeEventListener('click', onPanelClick)
      panel?.removeEventListener('cancel', onCancel)
      panel?.removeEventListener('input', onPanelInput)
      panel?.removeEventListener('change', commitFromControl)
      panel?.removeEventListener('pointerup', commitFromControl)
      panel?.removeEventListener('focusout', commitFromControl)
      backdrop?.removeEventListener('click', closeFromBackdrop)
      document.removeEventListener('keydown', onKeydown)
      transparencyMedia?.removeEventListener?.('change', renderMediaState)
      motionMedia?.removeEventListener?.('change', renderMediaState)
      document.documentElement.removeAttribute('data-prts-settings-open')
    },
  }
}
