# P.R.T.S. 主题 · DeepSeek Harness

[English](README.en.md) · [使用指南](docs/guide.md) · [更多截图](https://github.com/ash-qw/dsh-theme-prts/tree/main/docs/screenshots) · [更新记录](CHANGELOG.md)

面向 DSH Web 和官方桌面客户端的非官方《明日方舟》同人主题，仅供个人非商业使用。可在经典会话和 Baker 通讯气泡之间切换，悬停查看其他会话的进度，自定义背景、头像和粒子徽记。

![深色 Baker 会话，左侧是工作区和会话卡片，右侧是带头像的消息气泡](https://raw.githubusercontent.com/ash-qw/dsh-theme-prts/main/docs/screenshots/prts-baker-dark.png)

## 兼容性

**允许加载的版本**　当前源码支持 DSH `0.3.0` 和 `0.4.0` 两个系列从 `rc.1` 起的候选版，范围为 `>=0.3.0-rc.1 <0.3.0 || >=0.4.0-rc.1 <0.4.0`。正式版和其他版本线需另行验证。已发布的主题 `5.4.0` 仅支持 `0.3.0` 系列候选版。

**Web 实测记录**　在隔离的 `0.4.0-rc.1` Web 环境中验证了主题加载、两个设置入口、开关保存、素材接口鉴权、侧栏菜单和轨迹页背景。`0.3.0-rc.1` 至 `0.3.0-rc.5` 沿用此前的验证记录。后续 RC 在实测前仍可能存在兼容问题。官方桌面端使用同一个包，尚未实机验证。旧版 DSH 请查阅[历史版本对照表](#历史版本对照表)。

## 安装与启用

在运行 DSH Web 的环境中执行以下命令。重新执行可更新到最新正式版。

```bash
npx @deepseek-ai/dsh plugin --profile web add @ash-qw/dsh-theme-prts
```

1. 重启 DSH Web 服务或官方桌面客户端。**首次安装默认关闭。**
2. 打开 **设置 → P.R.T.S.**，开启「启用 P.R.T.S. 主题」。也可在插件详情页点击「包含的组件」下的主题名称进入配置。
3. 点击左上角的**罗德岛徽记**，选择会话主题、调整背景或导入已有配置。

[头像](docs/guide.md#会话与头像) · [背景](docs/guide.md#会话背景) · [会话状态预览](docs/guide.md#会话状态预览) · [导入与备份](docs/guide.md#导入与备份) · [让 AI 调整主题](docs/guide.md#让-ai-调整主题)

## 恢复与卸载

页面无法操作时，在 Web 地址后加 `?prts-safe=1`，已有查询参数时加 `&prts-safe=1`。安全模式只暂停当前页面的主题显示。若要保持停用，请在 DSH「插件」页停用 `@ash-qw/dsh-theme-prts`，再移除参数。清理浏览器缓存不会重置服务端设置。

如需卸载，在 Web 环境执行以下命令并重启服务。

```bash
npx @deepseek-ai/dsh plugin --profile web remove @ash-qw/dsh-theme-prts
```

## 历史版本对照表

以下 DSH 版本已停止支持。请按第一列的完整版本号查找对应主题。如需使用主题 `5.4.0`，请先升级 DSH。

| DSH 版本 | 主题版本 | 说明 |
| --- | --- | --- |
| `0.2.3-alpha.3` | `4.5.0-next.1` | 预发布版 |
| `0.2.2-rc.2`、`0.2.2-rc.3`、`0.2.2-rc.5` | `4.5.1` | 最后声明支持的版本，部分组合仍有兼容问题 |
| `0.2.2-rc.1` | `3.2.1` | 建议固定此版本 |
| `0.2.1-rc.3`、`0.2.1-rc.5` | `2.7.2` | 最后声明支持的版本 |
| `0.2.1-rc.2` | `2.6.1` | 建议固定此版本，避免升级至 `2.7.x` |
| `0.2.0-rc.2` | `1.4.2` | 建议固定此版本 |
| `0.1.7-rc.2` | `1.0.2` | 建议固定此版本 |
| `0.1.2`、`0.1.5` | `0.1.102` | 适用于这两条发布线 |

例如，DSH `0.2.2-rc.1` 用户可指定安装 `@ash-qw/dsh-theme-prts@3.2.1`。

DSH `0.2.2` 历史验证记录见 [rc.2](https://github.com/ash-qw/dsh-theme-prts/blob/main/docs/compatibility-audit-2026-11-12.md)、[rc.3](https://github.com/ash-qw/dsh-theme-prts/blob/main/docs/compatibility-audit-2026-11-13.md)、[rc.5](https://github.com/ash-qw/dsh-theme-prts/blob/main/docs/compatibility-audit-2026-11-19.md)。

## 开发与许可

需要 Node.js 20.9 或更高版本，推荐 Node.js 24。克隆仓库后运行 `npm ci` 安装依赖。以下命令都会先构建一次客户端。

- `npm run check` 运行 Node.js 单元与集成测试，包含实际加载构建产物的检查。
- `npm run test:coverage` 使用 Node.js 24 统计 `src` 下的代码覆盖率。行、分支和函数覆盖率下限分别为 90%、83% 和 85%。如果有 JavaScript 模块没有出现在报告里，检查也会失败并列出这些文件。
- `npx playwright install chromium` 安装浏览器后，运行 `npm run test:e2e` 在隔离的测试页面验证交互和截图。连接真实 DSH 的 `@live` 用例由 `npm run test:e2e:live` 单独运行。

参见[发布流程](https://github.com/ash-qw/dsh-theme-prts/blob/main/RELEASING.md)和[代码许可](LICENSE)。

> [!IMPORTANT]
> 本项目是个人制作的非官方《明日方舟》同人主题，与上海鹰角网络科技有限公司及相关发行方不存在隶属、合作、授权或背书关系。
>
> MIT 许可证仅覆盖本项目原创代码。安装包中若干可识别的《明日方舟》名称、角色图像、徽记及其衍生素材不属于 MIT 授权范围，本项目不向使用者授予复制、修改、再分发、再许可或商业使用这些第三方素材的权利。
>
> 素材可从公开网页访问不代表获得再利用或再分发授权；免费、非商业使用也不当然构成授权。素材来源与许可边界详见 [第三方素材说明](THIRD_PARTY_NOTICES.zh-CN.md)。
>
> 本项目及其发行包可能因权利人请求、平台政策或维护者决定，随时暂停发布、限制下载或移除相关素材，不保证持续提供。
