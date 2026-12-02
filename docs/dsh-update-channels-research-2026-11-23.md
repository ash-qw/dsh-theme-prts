# DSH 桌面更新双渠道与主题维护调研

调研日期：2026-11-23（Asia/Shanghai）。本记录用于维护策略判断，不扩大主题兼容声明。未安装开发版、修改主题代码或执行部署。

## 判断

建议继续以正式渠道为主要支持对象，将开发渠道用于有限频率的提前适配；暂不承诺逐个开发版本跟进，也不立即维护两套独立主题。

开发版适配有机会成为下一轮正式渠道适配的积累，但上游没有可据此保证的“开发分支最终原样整体合入稳定分支”规则。可以确认的是发布线修复回流主线，以及两个渠道可以独立选择分发版本。

## 1. 当前渠道和命名

直接读取官方生产更新清单，2026-11-23 得到：

| 平台 | 正式渠道 stable | 开发渠道 nightly |
| --- | --- | --- |
| Windows x64 | 0.2.2-rc.5 | 0.2.3-alpha.2 |
| macOS arm64 | 0.2.2-rc.5 | 0.2.3-alpha.2 |
| macOS x64 | stable 清单返回 HTTP 404 | 0.2.1-rc.4 |

这些是本次请求取得的清单状态，不代表所有安装用户已收到更新。Windows x64、macOS arm64 的两个渠道清单均含 `stagingPercentage: 10`。macOS x64 结果只能说明该公开清单的当前状态，不能推导该平台的官方支持政策。

Windows 与 arm64 开发清单的 `releaseDate` 分别为北京时间 2026-11-23 11:03、11:12；正式清单均为 11 月 18 日。这是清单中的日期字段，不是全量放量时间。

官方文档明确：渠道独立于版本后缀，stable 和 nightly 都可以提供正式版本或预发布版本。因此 `rc` 不自动等于开发渠道，`alpha` 也不是判断渠道的硬规则。官方 `0.2.2-rc.2` Release 已宣布可在设置中切换正式版与开发版。

生产桌面包通常跟随 dsh 产品版本；测试构建还支持在基础版本后追加 `.YYYYMMDD.index` 或 `.YYYYMMDD.run.attempt`，无预发布后缀的基础版本使用 `-test`。**测试部署、开发更新渠道、alpha/rc 版本阶段是不同维度，不能混为一谈。**

当前 npm dist-tags 为 `latest=0.2.2-rc.5`、`next=0.2.2-rc.5`、`alpha=0.2.3-alpha.2`；这些可变别名同样不是桌面渠道本身。

来源：

- [Windows stable 清单](https://download.deepseek.com/dsh-desk/feeds/win-x64/stable.yml)、[Windows nightly 清单](https://download.deepseek.com/dsh-desk/feeds/win-x64/nightly.yml)。
- [macOS arm64 stable 清单](https://download.deepseek.com/dsh-desk/feeds/mac-arm64/stable-mac.yml)、[macOS arm64 nightly 清单](https://download.deepseek.com/dsh-desk/feeds/mac-arm64/nightly-mac.yml)。
- [macOS x64 stable 地址](https://download.deepseek.com/dsh-desk/feeds/mac-x64/stable-mac.yml)、[macOS x64 nightly 清单](https://download.deepseek.com/dsh-desk/feeds/mac-x64/nightly-mac.yml)。
- [桌面设置与渠道规则](https://github.com/deepseek-ai/deepseek-harness/blob/4b399c39a6d1479cd84ca591b4d7c88e24d38a96/apps/desktop/README.zh.md#local-desktop-settings)。
- [桌面发布版本规则](https://github.com/deepseek-ai/deepseek-harness/blob/4b399c39a6d1479cd84ca591b4d7c88e24d38a96/apps/desktop/packaging/README.zh.md#release-versions)。
- [0.2.2-rc.2 Release](https://github.com/deepseek-ai/deepseek-harness/releases/tag/dsh-v0.2.2-rc.2)、[npm 原始元数据](https://registry.npmjs.org/@deepseek-ai%2fdsh)。

## 2. 发布频率：能证实什么

没有找到官方固定每日或每周发布开发渠道的承诺。公开发布文档描述的是人工选择源码、渠道、版本模式并审核发布的流程；`nightly` 这个名字本身不能证明每天构建并分发。

从 npm 包元数据的 `time` 字段统计独立版本，使用北京时间半开区间：

| 时间窗口 | alpha | rc | 合计 |
| --- | ---: | ---: | ---: |
| 2026-10-24 00:00 至 2026-11-23 00:00，30 天 | 4 | 7 | 11 |
| 2026-09-24 00:00 至 2026-11-23 00:00，60 天 | 9 | 13 | 22 |

60 天内相邻 alpha 发布间隔中位数约 5.66 天，最短约 6.2 小时，最长约 18.83 天。样本很小，不能把中位数当作后续排期承诺。

近 30 天 alpha 的 npm 发布时间：

| 版本 | 北京时间 |
| --- | --- |
| 0.2.2-alpha.2 | 10 月 28 日 03:10 |
| 0.2.2-alpha.3 | 11 月 3 日 15:48 |
| 0.2.3-alpha.1 | 11 月 22 日 11:45 |
| 0.2.3-alpha.2 | 11 月 22 日 17:57 |

**以上是产品包发布频率，不是桌面 nightly 的完整分发频率。** 桌面更新清单只显示当前目标，没有给出完整历史。公开镜像此次没有 `desktop-v*` 标签可用于复原生产桌面发布时间线。

另外，Windows 历史安装包的只读 HEAD 检查中，`0.2.3-alpha.1`、`0.2.2-rc.4` 对应的普通二进制路径返回 404，而部分其他版本存在；这不能证明那些版本从未分发，但足以说明不能把每条 npm/GitHub Release 机械计作一次桌面更新。

维护规划应允许突发连发，也允许阶段性停更；不适合承诺“每次 nightly 更新立即适配”。

来源：[npm 元数据](https://registry.npmjs.org/@deepseek-ai%2fdsh)、[GitHub Releases](https://github.com/deepseek-ai/deepseek-harness/releases)、[桌面 CI 打包与发布流程](https://github.com/deepseek-ai/deepseek-harness/blob/4b399c39a6d1479cd84ca591b4d7c88e24d38a96/apps/desktop/publishing/ci/README.zh.md#package-and-publish)。

## 3. 开发分支是否整体合入稳定分支

本次公开仓库 `git ls-remote --heads` 只列出 `master`。但历史提交明确包含 `release/dsh-0.2.2` 发布线及回流记录，不能因为公开分支列表只有 master，就断言上游内部不存在发布分支。

可核实的例子：

- [e8f7b93a34](https://github.com/deepseek-ai/deepseek-harness/commit/e8f7b93a344964de3dca1ace9e72b6e4d6de87cb)：2026-11-11，`release(dsh): sync 0.2.2-rc.2 back to master`。
- [e252633945](https://github.com/deepseek-ai/deepseek-harness/commit/e252633945fac6b4a20ddad85a901346dba19f2f)：2026-11-18，`chore(release): sync release/dsh-0.2.2 0.2.2-rc.5 to master`。
- [2e39e70496](https://github.com/deepseek-ai/deepseek-harness/commit/2e39e70496aa02986ca6a820c5d497e816b69d7e)：同日另一条同名同步合并，包含 master 独有包版本对齐。
- 本地 Git 祖先检查确认，`dsh-v0.2.2-rc.5` 的提交 `9c2670d3bce5275e0d1610272958121af87787bb` 是 `dsh-v0.2.3-alpha.1` 及本次 master 的祖先。

这说明发布线修复进入后续主线开发。**它没有证明当前开发版全部功能将按原样进入下一个 stable 渠道版本，也没有证明稳定发布分支会持续全量合入 master。** 当前正式渠道停留在 0.2.2，而开发渠道已经进入 0.2.3，本身就显示两个渠道可以处于不同产品阶段。

合理的维护假设是：开发版适配中针对宿主新结构的工作可能复用，但新结构在进入正式渠道前仍可能修改或撤回，需要再次验证。

## 4. 对 P.R.T.S. 的实际影响

主题当前为 4.2.1，`engines.dsh` 精确支持 `0.2.2-rc.2 || 0.2.2-rc.3 || 0.2.2-rc.5`，没有声明支持当前开发版。

比较官方标签 `dsh-v0.2.2-rc.5` 与 `dsh-v0.2.3-alpha.1`，`packages/client/` 下有 473 个 `src` 文件路径发生增删改，涉及 64 个客户端包。此数字排除了清单版本号变化，但不代表 473 个主题问题，也不代表每个文件都需要人工逐一适配。它说明这轮开发版与当前正式版之间存在大批累计变化。

已经找到的直接相关接口变化：

1. 开发版删除 `settings.plugins.tab` 及旧插件设置包。主题在 `src/client/index.js` 中仍注册这个 slot，需要评估迁移到 `settings.section` 或插件页入口；仅扩大版本范围不足以完成适配。
2. Client 样式的安装方式改变，部分静态库 CSS Modules 类名从 `_<local>_<hash>` 改为 `<hash>_<local>`。主题还保留对宿主生成类名的匹配，需要核查受影响范围，优先采用稳定的 `data-*` 或语义接口。
3. 新会话状态区域、会话拖入右侧栏和侧栏行为变化会影响主题布局、材质、状态标记等适配面，需要真实页面验证。

注意：开发主线的升级说明有些位于名为 `v0.2.2-rc.2`、`v0.2.2-rc.3` 的目录中，但前两份相关指南在正式标签 `dsh-v0.2.2-rc.5` 上不存在；旧设置包的入口则在正式标签上存在、在 alpha.1 中被删除。不能只看指南目录名就声称当前正式版已经包含变化。

本轮只核查源码和接口，没有运行开发版，因此不宣称完整故障清单或具体修复工时。

来源：

- [rc.5 至 alpha.1 的官方差异](https://github.com/deepseek-ai/deepseek-harness/compare/dsh-v0.2.2-rc.5...dsh-v0.2.3-alpha.1)。
- [alpha.1 插件设置迁移说明](https://github.com/deepseek-ai/deepseek-harness/blob/d98f5d68519215da48f3002da2cb9c9d2068d81d/docs/upgrade-guide/v0.2.2-rc.3/settings-section-plugins-page/guide.zh.md)。
- [alpha.1 Client 样式迁移说明](https://github.com/deepseek-ai/deepseek-harness/blob/d98f5d68519215da48f3002da2cb9c9d2068d81d/docs/upgrade-guide/v0.2.2-rc.2/client-module-metadata/guide.zh.md)。
- [正式 rc.5 旧设置入口](https://github.com/deepseek-ai/deepseek-harness/blob/9c2670d3bce5275e0d1610272958121af87787bb/packages/client/ui-settings-plugins/src/client/index.ts)。
- [alpha.1 Release](https://github.com/deepseek-ai/deepseek-harness/releases/tag/dsh-v0.2.3-alpha.1)。

## 5. 建议的个人维护边界

| 策略 | 适用判断 |
| --- | --- |
| 只支持正式渠道 | 工作量边界最清晰，但新一轮适配集中在正式渠道升级时 |
| 正式渠道负责兼容，开发渠道限额预适配 | 推荐；能提前消化迁移，保留暂停跟进的余地 |
| 两渠道每版同步、同等保证 | 当前不建议；突发连发、版本组合和验证工作量难以控制 |

建议具体约定：

- 正式渠道最新已验证版本为主，旧宿主保留已发布主题版本，不无限累加支持矩阵。
- 开发渠道最多选一个已验证目标；每周评估一次可作为自己的工作节奏，跳过无关小改动，遇到大幅重构可以暂停。
- 先做当前 0.2.3 开发版的一次有预算的兼容审计，分清设置入口、布局、构建接口和选择器成本，再决定是否提供预览包；目前无法给出可靠的小时数或倍数估算。
- 共用主题核心与按能力选择的适配层，只有实证表明无法共用时才考虑长期分支。不要用渠道名判断 DOM 结构。
- 如果提供开发预览，可使用同一 npm 包的预发布版本和独立 dist-tag；该机制只负责分发，不会跳过 `engines.dsh`，也不会自动证明兼容。
- 补充核查正式标签 `dsh-v0.2.2-rc.5` 和开发标签 `dsh-v0.2.3-alpha.2`：插件管理器枚举所有较新版本，常规更新候选排除 SemVer 预发布版本，并不按 `latest`／`next` 过滤。因此预览包应同时使用预发布版本号（如 `4.3.0-next.1`）和 `next` 标签；单把 `4.3.0` 发布到 `next` 不能隔离更新提示。预发布版本默认不进入展开列表，用户勾选“显示预发布版本”后可见，但详情摘要仍可能提示存在其他较新版本。已安装预览包也不意味着插件管理器自动跟随 `next`。相关源码：[候选筛选](https://github.com/deepseek-ai/deepseek-harness/blob/9c2670d3bce5275e0d1610272958121af87787bb/packages/client/ui-plugin-manager/src/client/manager-store.ts#L350)、[版本列表与摘要](https://github.com/deepseek-ai/deepseek-harness/blob/9c2670d3bce5275e0d1610272958121af87787bb/packages/client/ui-plugin-manager/src/client/versions.tsx#L73)。
- 只声明实际验证过的宿主版本，不把 `>=0.2.2`、删除兼容限制或永久豁免当作双渠道支持。
- 开发版预览至少核对加载、设置保存与重新加载、会话与侧栏、弹窗及日夜主题；桌面专有窗口区域还需桌面实机验证。

适合对外表达的政策是：“主要支持官方正式更新渠道；开发渠道不保证逐版兼容，可能为部分已验证版本提供预览支持。”这保留以后扩大支持的空间，同时让用户预期与单人维护能力一致。
