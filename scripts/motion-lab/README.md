# 当前会话动效对照

开发用的离线页面，使用仓库中的会话卡片路径、流线函数、粒子序列帧和电弧动画。页面独立控制时间，不连接 DSH 或修改用户设置。对照页独立演示四种方案，正式主题按动效类型选择策略。

从仓库根目录使用 Node.js 24。初次运行先安装项目依赖并运行 `npm run build`，确保 `lib/session-sand.png` 是当前素材。

```bash
node scripts/motion-lab/build.mjs
node scripts/motion-lab/check.mjs
```

用 Chromium 打开 `artifacts/motion-lab.html`。选择单项可以放大并暂停其余动效。「重播过渡」从相同起点演示活跃到空闲，「恢复活跃」可以观察唤醒过程。减少动态效果模式下默认暂停。浏览器需支持 SVG 的 CSS 路径动画。

- A 保留原速。粒子按原始序列帧播放，流线使用逐帧计算，电弧通过 Web Animations API 插值。
- B 只限制更新频率。流线按绝对时间调度，粒子和电弧将整个动画周期的进度分成等长小段。取整和显示器刷新可能产生微小帧率差异。
- C 在限帧基础上降低时间推进速度。粒子每秒不同素材帧数还受 24 FPS 原始素材和倍率限制。
- D 逐渐减速，粒子向底部收回，曲线减小起伏，电弧收成水平线，然后停止调度。粒子收拢使用现有序列帧按高度衰减。

## 可选的硬件测量

测量脚本面向 Linux 和 Intel 核显，要求能读取 RAPL 封装计数器、i915 DRM fdinfo，并安装 Playwright 的完整版 Chromium。硬件条件无法满足时仍可使用不带测量数据的页面。

```bash
node scripts/motion-lab/measure.mjs
node scripts/motion-lab/build.mjs artifacts/motion-lab.html artifacts/motion-results.json
node scripts/motion-lab/check.mjs
```

每次只渲染一个 240 × 42 的样本，切换顺序和起始相位。每次预热 1 秒、采样 5 秒，共 5 轮，页面展示中位数。CPU 用量通过 Chromium 各进程 CPU 时间计算，100% 等于一个逻辑核心。GPU 读取浏览器 GPU 进程各 DRM 客户端的渲染引擎忙碌时间。封装功耗来自整颗处理器，包含系统中其他任务的消耗。比较稳定状态，未测过渡能耗。浏览器进程以外的负载会影响功耗，请在安静环境复测。

实测数值固定在生成时的参数。修改滑杆只影响动画，页面可以导出原始采样。检查脚本通过读取 SVG 路径和粒子帧变换统计视觉更新次数，独立于功耗采样运行。
