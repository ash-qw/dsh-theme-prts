# DSH 0.2.3-alpha.3 源码兼容性审计

日期为 2026-12-02（北京时间）。主题对象为本地已安装的 P.R.T.S. `4.5.0-next.1`。本次记录功能缺口、接入优化和后续样式项。

## 对照范围

主要基线为正式渠道使用的 `0.2.2-rc.5`。逐段比较 `rc.5 → alpha.1 → alpha.2 → alpha.3`，用完整标签归档核对，另对照 Release 和迁移指南。统计采用 `packages/`、`apps/`、`plugins/` 下位于 `src/` 的 TS、JS、CSS、HTML、JSON、YAML 等文件路径。路径移动计为一删一增。文件数用于说明变更范围。

| 对照 | 变动路径 | `packages/client/` 内 |
| --- | ---: | ---: |
| `rc.5 → alpha.3` | 2,580 | 1,233，涉及 80 个目录 |
| `rc.5 → alpha.1` | 1,386 | 476 |
| `alpha.1 → alpha.2` | 3 | 0 |
| `alpha.2 → alpha.3` | 1,752 | 1,018 |

Alpha.1 带入会话状态区、会话已读状态、右栏拖入会话、连接鉴权与设置迁移。Alpha.2 的 Release 主要更新 Node.js 要求。Alpha.3 带入 React 19、Slot 根元素、按包隔离、工具与轨迹行调整，以及新增或扩展的宿主界面。以下结论聚焦会与主题交互的代码。

[RC.5 至 Alpha.3 差异](https://github.com/deepseek-ai/deepseek-harness/compare/dsh-v0.2.2-rc.5...dsh-v0.2.3-alpha.3) · [Alpha.1 Release](https://github.com/deepseek-ai/deepseek-harness/releases/tag/dsh-v0.2.3-alpha.1) · [Alpha.2 Release](https://github.com/deepseek-ai/deepseek-harness/releases/tag/dsh-v0.2.3-alpha.2) · [Alpha.3 Release](https://github.com/deepseek-ai/deepseek-harness/releases/tag/dsh-v0.2.3-alpha.3)

## 本轮优化

- 侧栏预览现已请求 `conversation` facet。沿用现有的短时复用和引用上限，显式关闭时释放引用。 [预览代码](../src/client/session-summary-preview.js)
- 侧栏摘要现有独立的「失败未查看」状态。待处理和运行中的会话继续按主状态归组，并用同一条摘要保留子智能体运行及未读结果。 [侧栏摘要](../src/client/sidebar-control-adapter.js)
- 侧栏行菜单优先识别 `contextMenu.button` Factory。菜单底板按原生 `data-menu-material` 容器识别，嵌套菜单沿用外层模糊。 [侧栏菜单](../src/client/sidebar-control-adapter.js#L113) · [菜单外观](../src/styles/menu-card.css)

本地 Alpha.3 已验证后台预览能显示正文，预览打开和显式关闭时的 facet 计数为 `0 → 1 → 0`。工作区、会话菜单通过 1440px 和 390px 浏览器验证，覆盖键盘进入及关闭后焦点恢复。验证时仅在隔离浏览器内临时启用主题，容器中现有主题开关仍为关闭。

## 审计发现的主题功能缺口

| 功能 | 优化前的表现与证据 | 可验证的修复目标 |
| --- | --- | --- |
| **侧栏悬浮预览读取后台会话** | Alpha 只有在引用持有 `conversation` facet 时才组装会话。主题调用 `retain(id, { source: 'prtsSummaryPreview' })` 后订阅 `target('chat')`，缺少这个 facet。用本地 Alpha.3 浏览器在同一个后台会话和同一个 Chat store 对照，旧调用有 0 个节点，增加 facet 后有 18 个节点。主视图或右栏已经在看该会话时，其他引用可能让旧调用碰巧读到内容。 | 预览持有 `facets: { conversation: true }`，覆盖从未在当前页面打开的后台会话、快速换悬浮目标与关闭后释放。注意现有预览会短暂保留引用以复用缓存，增加 facet 后需要验证空闲时的投影成本。 [主题预览](../src/client/session-summary-preview.js#L806) · [上游组装](https://github.com/deepseek-ai/deepseek-harness/blob/dsh-v0.2.3-alpha.3/packages/client/ui-conversation/src/client/conversation/assembly.ts#L372) · [迁移指南](https://github.com/deepseek-ai/deepseek-harness/blob/dsh-v0.2.3-alpha.3/docs/upgrade-guide/v0.2.2-rc.3/session-retain-conversation-facet/guide.zh.md) |
| **侧栏摘要区保留未读失败和并存状态** | 上游 `completionUnread` 和 `completionFailed` 分开，原生会话行也可以同时显示待处理、子智能体运行及未读结果。主题摘要按优先级只取一个状态，未读失败走 `done`，DOM 补充路径也排除了 `error`。因此 P.R.T.S. 的摘要与预览标题会丢掉失败语义或次要状态。原生会话行的失败标记和已读菜单仍由宿主渲染。此项为源码确认，未改写真实会话的已读记录。 | 先保留未读失败的语义和标签，再决定摘要区怎样显示并存状态。覆盖失败未读、手动标已读，以及同会话还有待审批或子智能体运行的情况。 [主题摘要](../src/client/sidebar-control-adapter.js#L78) · [摘要合并](../src/client/sidebar-control-adapter.js#L779) · [预览标题](../src/client/session-summary-preview.js#L659) · [宿主状态](https://github.com/deepseek-ai/deepseek-harness/blob/dsh-v0.2.3-alpha.3/packages/client/ui-session-status/src/client/status.ts#L17) · [宿主会话行](https://github.com/deepseek-ai/deepseek-harness/blob/dsh-v0.2.3-alpha.3/packages/client/ui-workspace/src/client/rows/Rows.tsx#L304) |

## 新增宿主能力与主题的边界

- **主会话之外的对话。** Alpha.1 支持把普通会话拖进右栏。Alpha.3 完善了子智能体右栏输入，并提供可选的 `/side` 分支聊天。宿主管理会话身份、草稿、发送和停止。主题已有通用 Dock 和输入框材质，但 Baker 头像分组与渐入、回到底部反馈、正文粒子及任务下达增强都以主操作区为观察起点。本轮已按原生 `data-sidebar-chat` 会话实例接入 Baker 气泡、头像分组、回复渐入、输入框菜单、回到底部和任务下达装饰；观察器随标签移除清理，头像仍按独立滚动区分组。正文粒子场继续属于主操作区。发送和停止仍完全由宿主管理，本轮不发起模型请求。 [主题 Baker 观察范围](../src/client/assistant-glass-adapter.js#L405) · [回到底部](../src/client/to-bottom-adapter.js#L62) · [输入框底板](../src/client/composer-glass-surface.js#L15) · [上游右栏输入](https://github.com/deepseek-ai/deepseek-harness/blob/dsh-v0.2.3-alpha.3/packages/client/ui-subagent/src/client/sidebar-chat/index.tsx) · [上游侧栏对话](https://github.com/deepseek-ai/deepseek-harness/blob/dsh-v0.2.3-alpha.3/packages/experimental/client-ui-sidechat/README.zh.md)
- **语音、IM 和原生 Office。** 云端语音识别、朗读播放、群聊或私聊发任务、桌面 Office 渲染与放映属于宿主或其可选插件。P.R.T.S. 没有相应的服务或交互实现，后续可以只补外壳视觉和检查主题开启后原生控件可用。Office 嵌入内容及全屏需要桌面实机。 [语音输入](https://github.com/deepseek-ai/deepseek-harness/blob/dsh-v0.2.3-alpha.3/docs/upgrade-guide/v0.2.3-alpha.2/voice-input-cloud-default/guide.zh.md) · [朗读](https://github.com/deepseek-ai/deepseek-harness/blob/dsh-v0.2.3-alpha.3/packages/experimental/client-ui-read-aloud/README.zh.md) · [IM](https://github.com/deepseek-ai/deepseek-harness/blob/dsh-v0.2.3-alpha.3/packages/experimental/im/README.zh.md) · [Office](https://github.com/deepseek-ai/deepseek-harness/blob/dsh-v0.2.3-alpha.3/packages/experimental/client-ui-office-frame-forwarding/README.zh.md)
- **审阅、连接器、任务和轨迹。** GitHub/GitLab 审阅、切换工作树和文件引用、连接器授权与 MCP 测试、时间线和待办提醒、模型重试跳轨迹、系统指令来源与 `@插件` 都由 DSH 处理。P.R.T.S. 文件变更纸带和待办面板继续消费原生标记，推荐用现有入口验证交互和结果，样式差异列在下节。文件根路径、分支来源、PTC 执行、SQLite、SDK 和 CUA 没有对应的 P.R.T.S. 功能入口。 [宿主 Release](https://github.com/deepseek-ai/deepseek-harness/releases/tag/dsh-v0.2.3-alpha.3) · [代码审阅](https://github.com/deepseek-ai/deepseek-harness/blob/dsh-v0.2.3-alpha.3/packages/experimental/client-ui-forge/README.zh.md) · [主题纸带](../src/styles/engineering-record.css) · [主题待办面板](../src/styles/task-register.css)

## 样式记录，置后

“部分继承”指仍可能用到主题色板、通用菜单或 Dock 外壳。专用样式是否齐全以对应界面的宽窄屏、明暗和键盘实测为准。

| 界面 | 待补或待核对的样式 |
| --- | --- |
| **会话状态区** | 已用 `data-session-panel` 接回统一会话面板的凭证外观，标识为 SESSION；旧专用子智能体菜单保留 TEAM。停靠、滚动、拖柄和键盘行为仍由宿主管理，桌面及 390px 覆盖面板已验证。 [面板契约](https://github.com/deepseek-ai/deepseek-harness/blob/dsh-v0.2.3-alpha.3/packages/client/ui-session-panel/README.zh.md) |
| **右栏会话、子智能体和 `/side`** | 已补齐独立会话的 Baker 气泡与头像分组、输入框菜单和反馈控件；按面板宽度而非视口宽度切换紧凑布局。标签移除清理、多会话隔离、明暗与 390px/1440px 已回归；原生嵌入会话已用隔离回放验证。可选插件自有附件和浮窗工具条保持宿主布局。 [主题右栏](../src/styles/right-sidebar.css) · [宿主 Sidechat 视图](https://github.com/deepseek-ai/deepseek-harness/blob/dsh-v0.2.3-alpha.3/packages/experimental/client-ui-sidechat/src/client/views.tsx) |
| **语音输入、朗读与 `@插件`** | 为录音、转写、准备态、朗读播放和取消状态做视觉复查。插件引用、语音波形、麦克风选择和朗读按钮没有专用规则。 [语音输入组件](https://github.com/deepseek-ai/deepseek-harness/blob/dsh-v0.2.3-alpha.3/packages/experimental/client-ui-voice-input/src/client/VoiceInput.tsx) · [朗读控制](https://github.com/deepseek-ai/deepseek-harness/blob/dsh-v0.2.3-alpha.3/packages/experimental/client-ui-read-aloud/src/client/ReadControl.tsx) · [插件引用组件](https://github.com/deepseek-ai/deepseek-harness/blob/dsh-v0.2.3-alpha.3/packages/client/ui-plugin-manager/src/client/PluginReference.tsx) |
| **会话事件、工具与轨迹** | 新的系统指令分组、交付与重试状态、PTC 父行及嵌套子调用可以先使用原生排版。后续检查经典/Baker、查看按钮、大型 Markdown、既有问答卡和纸带是否仍各自得到正确的样式。主题的粒子徽记工具仍注册 `tool.call.toolview`，上游仍分发此 Slot，Native／PTC 实际工具执行及嵌套预览已补验，范围见文末。 [系统指令行](https://github.com/deepseek-ai/deepseek-harness/blob/dsh-v0.2.3-alpha.3/packages/client/ui-chat/src/client/chat/SystemPromptRow.tsx) · [宿主工具行](https://github.com/deepseek-ai/deepseek-harness/blob/dsh-v0.2.3-alpha.3/packages/client/ui-tool/src/client/tool/ToolCallTree.tsx#L23) · [主题徽记工具视图](../src/client/emblem-tool-preview.js) |
| **独立业务页** | 连接器标签、Forge 审阅、实验时间线和 Office 原生预览可能继承全局色板。页面卡片、差异颜色、进度/阻塞状态、原生文档外框另记，先保留宿主布局。 [连接器页面](https://github.com/deepseek-ai/deepseek-harness/blob/dsh-v0.2.3-alpha.3/packages/experimental/client-ui-connectors/src/client/ConnectorsTab.tsx) · [时间线](https://github.com/deepseek-ai/deepseek-harness/blob/dsh-v0.2.3-alpha.3/packages/experimental/timeline/README.zh.md) |
| **设置与桌面** | 设置档案夹已接回。后续看通用设置分组、模型拖动与替换密钥在宽窄屏的可读性和可操作性。macOS 全屏侧栏新加入宿主不透明底色，需要与壁纸及毛玻璃规则一起检查。 [通用设置分组](https://github.com/deepseek-ai/deepseek-harness/blob/dsh-v0.2.3-alpha.3/docs/upgrade-guide/v0.2.3-alpha.2/general-settings-group-slots/guide.zh.md) · [macOS 全屏侧栏样式](https://github.com/deepseek-ai/deepseek-harness/blob/dsh-v0.2.3-alpha.3/packages/client/ui-layout/src/client/AppFrame.module.css#L130) |

## 可优化的主题接入

1. **把宿主兼容判断集中在接入层。** 当前在客户端入口通过 `window.__DSH_BOOT__.release.version` 精确分流旧设置 Slot 与新会话状态服务。版本仍由包的 `engines.dsh` 精确控制。以后追加宿主目标时，可用声明就绪的 Slot 或注入服务决定运行路径，并处理服务尚未装载的情况。避免把更多版本串或 RC/Alpha 分支散到视觉适配器。 [主题入口](../src/client/index.js#L43) · [会话状态迁移](https://github.com/deepseek-ai/deepseek-harness/blob/dsh-v0.2.3-alpha.3/docs/upgrade-guide/v0.2.2-rc.2/session-status-package/guide.zh.md) · [设置入口迁移](https://github.com/deepseek-ai/deepseek-harness/blob/dsh-v0.2.3-alpha.3/docs/upgrade-guide/v0.2.2-rc.3/settings-section-plugins-page/guide.zh.md)
2. **收窄对宿主 DOM 形状和生成类名的依赖。** Alpha.3 的 `data-slot-item`、`data-slot-factory`、`data-slot-children` 使用 `display: contents`，参与 DOM 查询却没有布局盒。设置窗口已经为此修过一处。下一批优先核对框架区域推导、侧栏行按钮、工具条和菜单材质。主题仍有精确的 `_7KE1Ra_menu`、`_material_` 等匹配，以及用 `parentElement` 推断布局的代码。优先用 `data-menu-material`、Slot、角色或可测量的语义容器；分别覆盖旧结构和新包装层，保持第三方自有菜单材质。 [区域推导](../src/client/rc7-adapter.js#L23) · [菜单样式](../src/styles/prts.css#L1617) · [行根迁移](https://github.com/deepseek-ai/deepseek-harness/blob/dsh-v0.2.3-alpha.3/docs/upgrade-guide/v0.2.3-alpha.2/list-item-roots/guide.zh.md) · [Factory 根迁移](https://github.com/deepseek-ai/deepseek-harness/blob/dsh-v0.2.3-alpha.3/docs/upgrade-guide/v0.2.3-alpha.2/factory-content-roots/guide.zh.md) · [HOC 包装迁移](https://github.com/deepseek-ai/deepseek-harness/blob/dsh-v0.2.3-alpha.3/docs/upgrade-guide/v0.2.3-alpha.2/hoc-slot-children-outlet/guide.zh.md)
3. **分别验证模块装载、样式隔离和功能。** 当前客户端加载宿主 React 和共享 store，已在默认 Alpha.3 Web 环境运行。脚本隔离为实验选项，P.R.T.S. 入口直接使用全局 `window`、`document`，并声明 `immediately: true`；上游拒绝对立即加载行启用脚本隔离。宿主将包样式放进元素作用域，但默认未隔离的主题仍能作用于这些元素。以未来需要为准，再考虑标准 `useDocumentPortal`、`useDocumentViewport` 或 `useTheme` 给新增 Slot 组件取环境，现有主题切换和全局样式无需因此整体重写。 [主题客户端入口](../src/client/index.js#L453) · [脚本隔离限制](https://github.com/deepseek-ai/deepseek-harness/blob/dsh-v0.2.3-alpha.3/packages/client/modules/README.zh.md#script-isolated-packages) · [包样式隔离](https://github.com/deepseek-ai/deepseek-harness/blob/dsh-v0.2.3-alpha.3/packages/client/ui-renderer/README.zh.md#package-style-isolation) · [React 19 指南](https://github.com/deepseek-ai/deepseek-harness/blob/dsh-v0.2.3-alpha.3/docs/upgrade-guide/v0.2.3-alpha.2/react-19-client-runtime/guide.zh.md)
4. **保留端到端契约验证。** 三组素材路由已接收 WebServer 传入的认证 peer，并保留旧宿主准入路径。功能补验覆盖直接连接容器地址的认证／未认证请求、SSE 断开和重连，以及设置导航和插件组件配置两个入口的保存、重载。主题工具仍通过 `ctx.tools.register(tool)` 注册；用已安装 Alpha.3 的 Native 与 PTC 管线实际执行状态查询、徽记预览，并验证关闭定制工具后的拒绝行为。详见文末的执行范围与复现入口。 [主题 HTTP 准入](../src/server/api.js#L12) · [主题工具注册](../src/index.js#L38) · [上游工具注册表](https://github.com/deepseek-ai/deepseek-harness/blob/dsh-v0.2.3-alpha.3/docs/upgrade-guide/v0.2.3-alpha.2/tool-registry-roots/guide.zh.md)

## 证据范围

本轮用四个完整标签的源码归档重算路径统计，按主题接入面核对改动。后台会话缺少 facet 的结果来自本地 Alpha.3 浏览器的临时探针，只记录节点与引用计数，随后释放引用。当前本地客户端加载了会话状态面板模块。可选的 Sidechat、时间线、语音、朗读、Forge、连接器和 Office 等主要以源码核对为准。桌面原生行为、隔离环境和上述可选能力的端到端交互尚未实测。

## 剩余问题处理：预览、独立会话与切换开销

- 预览的滚动容器会裁掉 CSS 伪元素搭建的过渡区。现在在面板定位后缓存相邻面板之间的间隙矩形，鼠标经过时保留预览；离开过渡区后恢复原有关闭延时。鼠标移动过程中不读取布局，关闭时移除监听。单选、多选测试都在间隙停留 450ms 后继续回答。
- 折叠工作区展开时，选中卡片已正确使用独立的 `--prts-current-session-spine-color`。旧测试误将其与通用 `--prts-yellow` 比较，现已修正断言。
- CSS 嵌套改为构建时展开：先后进行选择器索引，通常由 esbuild 展开；若子树在嵌套规则之后仍有声明，则先由 PostCSS 按现代规范保留声明次序，再统一压缩。保留嵌套特异性和声明次序，运行时不做编译。明暗、经典/Baker、1440px/390px 的计算样式对照通过；原始客户端增大约 51KiB，gzip 增量不到 1KiB。
- 用同一对真实会话、无其它浏览器测试并行，按「原构建→展开构建→展开构建→原构建」交错测量。最终构建的短会话点击到显示中位数为 2.08s→1.70s，长会话为 3.22s→2.68s；本组是已加载过的会话，每种构建各两次。350ms 间隔连续点击六次时，第六次输入排队中位数为 6.73s→4.26s。快速连续点击仍会受到宿主会话恢复和渲染队列影响，不能据此宣称卡顿完全消除。
- Git 快照/diff 的 3 秒超时，以及当前会话后台任务列表为空时隐藏入口，均保留 Alpha.3 的原生行为。主题不修改宿主超时、任务归属、导航或消息处理逻辑。

验证：`npm run check` 的 694 项检查通过；198 项 Chromium 回归通过，最终编译路径又通过 11 项计算样式、独立会话和过程标题检查，覆盖嵌入会话、构建前后计算样式、预览答题、Baker 分组、菜单、右栏材质及压缩行边界。原生 Alpha.3 以隔离历史回放验证停靠会话、380px 浮窗及关闭，浮窗横向内容宽度与容器均为 380px。测试没有发送真实消息。

本地部署：已安装 `4.5.0-next.1` 并重启 `deepseek-harness`，容器为 healthy。已安装客户端与当前构建 SHA-256 均为 `c8236040eb039ec73147eb58b82f15211729b8e52191f6bc087d641c7158e34d`；已登录浏览器确认实际响应含同一构建。安装后再次验证删除工作区警示色、原生压缩摘要入口、右栏停靠与浮窗关闭，均通过。未推送发布标签或触发 npm 发布。

## 发布前功能补验

本轮功能补验通过，没有发现新的主题运行代码问题。样式待办继续保留，不扩大可选插件或官方桌面端的支持承诺。

| 验证面 | 实际验证与结果 |
| --- | --- |
| Native／PTC 工具执行 | 使用容器内安装的 Alpha.3 工具注册表、执行管线和 Node PTC 运行时，挂载已安装主题。13 个主题工具注册成功；Native 和 `run_code` 中的主题状态查询、徽记预览均成功。预览实际处理临时图片，返回粒子、草稿和图片结果，`applied=false`，配置版本保持 0。PTC 嵌套分发及结果事件正确关联父调用。关闭 AI 工具后仅保留状态查询，两种调用路径均拒绝徽记预览。 |
| 实际结果的客户端呈现 | 将上述执行产生的会话事件和预览图片隔离回放到 Alpha.3 原生客户端。1440px／390px 均显示 Native 徽记预览；PTC 父行展开后显示嵌套预览，折叠、再次展开正常，无页面异常。图片宽度为 384px，保留“未应用”状态。 |
| 设置保存与重载 | 1440px／390px 下，从「设置 → P.R.T.S.」和「插件 → P.R.T.S. → 组件配置」分别切换启动动画，等待宿主接受保存，再刷新页面并检查两处入口的实际值。修改后的值持久化正常，最终恢复原设置；主题及 AI 工具开关保持开启。 |
| 素材接口鉴权 | 徽记、头像、背景三个接口通过容器的非回环地址直接连接，保留浏览器已认证的 Host。认证读取成功；未认证及无效凭证读取配置、订阅事件均返回 401；认证但缺少写入标记的请求返回 403，配置未变化。此项验证浏览器 Cookie 准入，不等于对所有远程认证方式完成验收。 |
| SSE 与清理 | 临时 HTTP 转发器只转发测试用的三条真实素材事件流。主动切断已建立连接后，EventSource 收到错误并自动重连、重新取得同一配置版本；关闭后进入 CLOSED。另用 3 项服务端契约测试检查连续断开、重连以及卸载时订阅数量恢复到 0，整个测试进程正常退出。未重启或断开用户的 DSH 服务来制造故障。 |

可重复执行的入口：

- [`tests/integration/alpha-host-tools.mjs`](../tests/integration/alpha-host-tools.mjs)：在安装了 Alpha.3 的容器中运行；默认从官方 CLI 安装目录加载宿主包，从 Web profile 加载主题。`PRTS_DSH_PACKAGE`、`PRTS_PLUGIN_ROOT` 可覆盖安装位置，`PRTS_TOOL_OUTPUT` 可指定测试事件和图片的输出目录。资产和会话都属于独立进程，临时主题目录在结束时删除。
- [`tests/e2e/alpha-function-live.spec.mjs`](../tests/e2e/alpha-function-live.spec.mjs)：设置 `PRTS_FUNCTION_STATE` 指向已认证浏览器状态后运行；保存测试会真实改变启动动画设置并在 `finally` 中恢复。`PRTS_LIVE_URL` 指定 Web 地址，`PRTS_LIVE_REMOTE_URL` 可指定容器直连地址。预览回放还需 `PRTS_TOOL_OUTPUT` 和 `PRTS_FUNCTION_SESSION`；后者仅用于当前浏览器的隔离回放，服务端返回的会话内容不被写入修改。
- [`tests/api-lifecycle.test.mjs`](../tests/api-lifecycle.test.mjs)：随普通 `npm test` 执行，新增三组事件流生命周期检查。

新增 5 项 Web 功能检查经测试脚本修正与复测后均通过，697 项单元检查通过。早期脚本遇到的是插件页可访问名称、插件管理会跳转离开设置弹窗、移动侧栏状态，以及 Chromium 离线模拟不关闭既有 SSE 连接的测试假设问题；最终用原生入口及主动断开测试流验证。测试期间的偏好已恢复，没有发送模型请求或写入真实会话消息。可选语音、朗读、Office、Forge 等完整业务交互仍不在本轮验收范围。

候选包最终验收：干净依赖安装、697 项检查和 `npm publish --dry-run --tag next` 通过，依赖审计为 0 漏洞。发行包共 243 个文件，包含运行时、双语 README、变更记录与许可文件；测试、审计文档、发布维护说明及本地审核文件未进入发行包。候选包已重新部署到本地，容器为 healthy；部署后 Native／PTC 集成脚本再次通过，5 项功能浏览器验收在同一次运行中全部通过，浏览器实际加载的客户端与仓库构建一致。公开基线仍为 `v4.4.0`，`4.5.0-next.1` 尚未占用；完整 Release 正文和标签注释已准备供审核，尚未提交、推送或发布。
