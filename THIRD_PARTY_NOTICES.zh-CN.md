# 第三方及明日方舟相关素材说明

[English](THIRD_PARTY_NOTICES.md) | 简体中文

本文件仅记录素材来源和许可边界，不构成、也不暗示本项目已获准收录、发布或再分发下列任何第三方素材。

## 信号干扰

`src/client/signal-glitch.js` 参考了 `pixi-filters` 6.1.5（MIT）中 [PixiJS GlitchFilter](https://pixijs.io/filters/docs/GlitchFilter.html) 的位移纹理和 RGB 分通道采样方法，使用 SVG 独立实现。包内未引入 PixiJS 运行时或着色器源码。

## 菜单装饰字

- 文件：`src/assets/menu-lettering/rail.svg`、`header.svg` 和 `captions.svg`，依次使用 Google Fonts 仓库中 Saira Stencil One Regular、字体作者 `JulietaUla/Montserrat` 仓库中 Montserrat SemiBold 和 `theleagueof/orbitron` 仓库中 Orbitron Bold 的固定文案矢量轮廓。票头使用 Montserrat 近似官网的宽体几何风格，不复制官网字库。
- 原字体版权、SIL Open Font License 1.1 许可全文、源文件哈希和转换说明保留在 `src/assets/menu-lettering/`。这些不是明日方舟官方字体。
- 客户端仅内嵌必要文案轮廓，不包含完整字体或字体解析器，不请求网络字体，也不依赖用户本机字体；不修改正文和原生交互。

## 时间线分支图标

时间线进度栏和侧栏使用 [Phosphor Icons 2.1.1](https://www.npmjs.com/package/@phosphor-icons/core/v/2.1.1) 的常规版 Git Fork 图标，通过 CSS 旋转显示。原始 SVG 和 [MIT 许可全文](src/vendor/phosphor/LICENSE) 保存在 `src/vendor/phosphor/`，客户端构建也包含许可全文。

## 代码

本包中的 JavaScript、CSS、构建脚本、测试，以及面向 DSH 独立创作的矢量界面设计，适用 `LICENSE` 中的 MIT 许可证。

## 具有明日方舟识别特征的第三方素材

“明日方舟”（Arknights）、罗德岛（Rhodes Island）、P.R.T.S.、RIIC 及相关名称、角色、符号和视觉标识，涉及其各自权利人的权益，包括鹰角网络及游戏各地区发行方。

以下随包提供的素材明确不属于 MIT 许可证的授权范围：

- `src/client/signal-lines.js` 中的八句台词节选自《明日方舟》中文剧情，文本核对自 PRTS 玩家 Wiki 的 [M8-8](https://prts.wiki/w/M8-8_苏醒，浮出梦乡/END) · [15-16](https://prts.wiki/w/15-16_永恒与此刻的误差/NBT) · [15-17](https://prts.wiki/w/15-17_“她”/BEG) · [15-20](https://prts.wiki/w/15-20_得以重回/END) · [15-21](https://prts.wiki/w/15-21_大地与一隅的归宿/NBT)。
- `src/client/signal-eye.js` 中串线时出现的阿米娅单眼动画，参考项目维护者提供的《明日方舟》阿米娅动态立绘录屏绘制。安装包不包含原始视频或截帧。
- `src/assets/signals/*.webp` — 会话彩蛋使用的普瑞赛斯立绘和四张剧情画面，由项目维护者提供。立绘裁去透明留白后与三张剧情图转存为 WebP。另一张剧情图（60_i25）用作 `src/client/signal-eye.js` 单眼动画的绘制参考。对应资料页为 [portrait](https://arknights.wiki.gg/wiki/File:Priestess.png) · [window](https://arknights.wiki.gg/wiki/File:50_i16.png) · [gaze](https://arknights.wiki.gg/wiki/File:60_i25.png) · [hands](https://arknights.wiki.gg/wiki/File:Avg_8_9.png) · [deck](https://arknights.wiki.gg/wiki/File:Avg_ac8mi_Pre.png)。
- `src/assets/faction-emblems/*.png`：从鹰角网络公开的[明日方舟官方网站](https://ak.hypergryph.com/) 获取的透明阵营标识原图，未经修改，包括罗德岛、龙门、企鹅物流、莱茵生命和整合运动。源文件可公开访问，本身并不授予再利用或再分发权利；
- `src/assets/rhodes-dsh.svg`：基于具有可识别特征的罗德岛徽记重新绘制的衍生图形，用于 P.R.T.S. 顶栏；
- `src/assets/session-pins/*.svg` 为会话置顶标记绘制的简化图形，包内未收录参考原图。
  - 赤霄的轮廓参考[现代赤霄设定图](https://arknights.wiki.gg/wiki/File:Chi_Xiao_full_size.jpg)，红色取自[陈的精二立绘](https://prts.wiki/w/陈)。阿米娅的图形参考三目YYB 绘制的近卫时装[「于万千宇宙之中」](https://prts.wiki/w/时装回廊/忒斯特收藏#于万千宇宙之中)的两种动作形态。
  - 深海的轮廓与配色参考[斯卡蒂](https://prts.wiki/w/斯卡蒂)的立绘。
  - 拉普兰德的双剑参考[《明日方舟官方美术设定集 VOL.1 RESET》](https://prts.wiki/w/明日方舟官方美术设定集VOL.1_RESET)第 181 页的[干员设定图](https://arknights.wiki.gg/wiki/File:Lappland_Concept_Art.png)。武器名称「幼狼的牙齿」出自[拉普兰德的模组故事](https://prts.wiki/w/拉普兰德#“幼狼的牙齿”)。
  - 羽毛笔的镰刀参考[《明日方舟官方美术设定集 VOL.3》](https://prts.wiki/w/明日方舟官方美术设定集VOL.3#目录)第 55 页的武器设定图和[羽毛笔的原版立绘](https://prts.wiki/w/羽毛笔)。
- `src/assets/prts-original-avatar.png`：从 [Arknights Wiki 对应页面](https://arknights.wiki.gg/wiki/File:PRTS.png) 获取的 180×180 P.R.T.S. 头像原图。该 Wiki 页面的合理使用标注仅适用于其页面，并不授予本包或其用户再利用、再分发该图像的许可；
- `src/assets/task-stamp.png`：PRTS [任务印章文件页](https://prts.wiki/w/文件:任务_印章.png)收录的 39×39 蓝色任务印章原图，于 2026-11-25 从 `https://media.prts.wiki/1/1f/任务_印章.png` 获取，未修改。仅用于任务清单抬头装饰，不向 DSH 添加游戏奖励印章的功能；
- 为呈现同人主题而使用的、具有作品识别特征的名称标签及界面视觉元素。

P.R.T.S. 头像、阵营标识及衍生徽记仅收录于个人、非商业同人主题构建中，不作重新授权。免费或非商业使用本身不意味着已经获得权利人许可。

本项目不授予复制、修改、再分发、再许可或商业使用上述排除素材的权利。所需许可应由相应权利人授予。本说明本身不使这些素材的收录或公开分发获得授权。

## 关联关系与权利归属

本项目为非官方项目，不主张获得原作品相关方的背书、隶属关系或授权，也不主张拥有原作品权利。相关角色、美术、符号、商标及作品权利，仍归各自权利人所有，包括鹰角网络及游戏各地区发行方。

## 政策参考

明日方舟国际服官网公布了 [Terms and Conditions of Re-creation](https://www.arknights.global/fankit/guidelines)（再创作条款）及单独的 [Fan Kit Terms and Conditions of Use](https://www.arknights.global/fankit/precautions)（素材包使用条款），可供参考。这些条款可能变更，也可能仅适用于特定地区或素材，不构成针对本包的专门许可。

## 权利人请求

相关权利人或其授权代表可通过本仓库的 Issue 提交移除或署名请求。为便于识别和核查，请说明请求人身份、涉及的文件或素材、相关权利，以及后续联系渠道。

收到可核实的请求后，项目维护者会及时审查，并可能暂停相关版本的公开分发、移除或替换相关素材，或更新署名及来源记录。此流程不表示相关素材此前已获授权，也不限制或放弃权利人的任何权利或救济途径。

## PRTS 手形、文本与调整大小光标

- 文件：`src/assets/cursors/prts-hand*.png`、`prts-link*.png`、`prts-text*.png`、`prts-resize-*.png`, `prts-grab.png`, `prts-grabbing.png`, `prts-not-allowed.png` 及 `animation.json`。
- 来源：[crowninggg/prts-cursor v1.1.4 的 PRTS-Windows-1.1.4.zip](https://github.com/crowninggg/prts-cursor/releases/tag/v1.1.4)，获取日期为 2026-10-09。使用其中 `程序文件/PRTS-Setup.exe` 内嵌的 `PRTS-Replica-v8-96x-normal.cur`、`normal_hold.cur`、`normal_press.ani`、`normal_release.ani`、`beam.cur`、`beam_click.ani`、`link.cur`、`link_hold.cur`、`link_press.ani`、`link_release.ani` 及 `sel_1_static.cur` 至 `sel_4_static.cur` 资源。提取时仅读取资源，未运行安装程序。
- 适配方式：每张 96×96 手形帧裁剪至矩形 (18, 10, 82, 84)，再缩放为 42×48；原始点击热点 (28, 20) 映射为 (7, 6)。ANI 帧时长保留在清单中，末尾 60 秒停留帧在运行时由静态按住或静止状态代替。文本帧保留完整的 96×96 画布，缩放至 48×48，热点为 (24, 24)。链接帧裁剪至 (18, 10, 96, 96)，缩放为 51×56，热点为 (7, 7)，保留箭头。四种静态调整大小光标保留完整画布，缩放至 32×32，热点为 (16, 16)。文本点击帧保留在源码素材中，但不再打包或播放；未收录持续循环的文本动画。
- 权利说明：上游 `Credits.txt` 将其描述为非官方自用衍生工具，并注明明日方舟角色及界面素材归原权利人所有。在已检查的安装包中，未发现这些美术素材的明确再分发许可。它们不属于本项目 MIT 许可证的授权范围；本项目收录这些素材并不授予原美术作品的相关权利。

- 2026-10-12 补充同一发行包中的抓握与禁止素材：取 `grab_enter_0011.cur` 和 `grab_loop_0000.cur` 为静态可抓取、握住状态，裁剪 (18, 40, 86, 96)，缩放至 45×37，网页抓握热点设为手形中心 (22, 19)。取 `unavail1_static.cur` 为禁止状态，裁剪 (18, 10, 96, 96)，缩放至 51×56，热点 (7, 7)。未运行安装程序，未播放循环动画。

## Markdown 预览渲染

会话悬停预览使用 [markdown-it](https://github.com/markdown-it/markdown-it) 14.3.3（MIT）。
构建时将其浏览器版本及所包含的 entities、linkify-it、mdurl、punycode.js、uc.micro 一并打包；
对应版权与许可全文保留在生成的 lib/client.js 中。该依赖仅用于构建，不要求 DSH 在运行时另行安装。
预览禁用原始 HTML 和远程图片加载。

## React Bits — GlassSurface

- 作者：David Haz
- 来源：https://github.com/DavidHDev/react-bits/tree/main/src/content/Components/GlassSurface
- 获取日期：2026-10-17
- 许可证：MIT + Commons Clause License Condition v1.0，并非纯 MIT。
- 基于上游的组件、样式及完整许可证位于 `src/vendor/react-bits/`。浏览器构建使用限定作用域的样式绘制原生输入框下方的装饰层。
- 输入框使用原生 5px 背景模糊与 50% 底色不透明度。凹槽、描边与高光由 CSS 绘制，装饰层在首次绘制前挂载。
- 输入框附属菜单复用宿主已有背景层，通过 CSS 调整底色和模糊参数。

## React Bits Comet Dial

- 参考：[Comet Dial](https://www.reactbits.dev/micro/comet-dial)，[DavidHDev/react-bits](https://github.com/DavidHDev/react-bits) 中的 `src/content/Micro/CometDial/CometDial.jsx` 与 `CometDial.css`，获取日期为 2026-10-19。
- `src/client/opacity-dial.js` 将圆环几何与交互设计适配到主题的 DOM 设置界面，采用短方向拖尾、百分比输入与松手保存，不引入 React、Motion 或惯性数值变化。
- 适配组件遵循上游 MIT + Commons Clause 条款，全文见 `src/vendor/react-bits/LICENSE.md`，不改授本项目的普通 MIT 许可。
