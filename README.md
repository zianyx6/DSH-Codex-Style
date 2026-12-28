<div align="center">

# DSH Codex Style Enhanced

**为 DeepSeek Harness 提供 Codex 风格的工作区。**

在侧栏切换项目与会话，按喜好调整主题和布局，在个人主页查看本机用量与预估费用。

[English](README.en.md) · [下载](https://github.com/zianyx6/DSH-Codex-Style/releases/latest) · [使用指南](docs/user-guide.md) · [更新日志](CHANGELOG.md) · [问题反馈](https://github.com/zianyx6/DSH-Codex-Style/issues)

![MIT License](https://img.shields.io/badge/license-MIT-555555)
![DSH 0.2.x + 0.4.0](https://img.shields.io/badge/DSH-0.2.x%20%2B%200.4.0-555555)

</div>

![浅色工作区，左侧是项目与会话，底部可选择权限和模型](assets/screenshots/01-home.png)

## 核心体验

| 功能 | 介绍 |
| --- | --- |
| 桌面工作区 | Codex 风格导航、可收起侧栏、项目与会话管理、模型及权限控制。 |
| 个性化外观 | 内置 30 套主题配色，支持明暗模式、自定义颜色、字体、界面密度与侧栏宽度。 |
| 个人主页 | 分开查看账户余额、本机 Token 用量、缓存命中率和近 12 个月的活动热力图。费用按本机可计价请求估算，实际扣费以平台账单为准。[统计说明](docs/user-guide.md#个人主页统计) |
| Remote 适配 | 统一 IDE 工作台、文件树、编辑器及弹窗的布局与视觉风格。 |
| 对话体验 | 回合耗时、过程折叠、流式显示、Markdown 与代码块优化。 |

## 界面预览

<p align="center">
  <a href="assets/screenshots/03-appearance-themes.png"><img src="assets/screenshots/03-appearance-themes.png" width="48%" alt="选择主题包，分别设置强调色、背景色和文字颜色" /></a>
  <a href="assets/screenshots/04-appearance.png"><img src="assets/screenshots/04-appearance.png" width="48%" alt="设置浅色、深色或跟随系统，调整界面密度与侧栏宽度" /></a>
</p>
<p align="center"><sub>主题配色 · 外观设置　点击图片查看原图</sub></p>

## 快速开始

**Windows ZIP 安装（推荐）**

如果已安装原版 Codex Style，请在 DSH 插件页卸载原版后再安装增强版。详见[迁移与回滚说明](docs/user-guide.md)。

1. 前往 [Releases](https://github.com/zianyx6/DSH-Codex-Style/releases/latest)，下载增强版 ZIP。
2. 从系统托盘完全退出 DSH，解压安装包。
3. 运行 `install.cmd`（需要 Node.js 20 或更高版本）。
4. 重新启动 DSH。

插件包名：`@zianyx6/dsh-codex-style-enhanced`。待包发布至对应注册表后，也可通过 DSH 插件页安装。

| 环境 | 要求 |
| --- | --- |
| DSH | `>=0.2.1-rc.2 <0.3.0-0` 或 `>=0.4.0-rc.1 <0.4.1-0` |
| Node.js | 20+（安装器） |
| 平台 | Windows 安装器；Web 与桌面客户端加载 |

> 兼容范围表示允许安装与加载，不代表所有宿主版本均已实机验证。

## 开发与反馈

```bash
npm install
npm run build
npm test
```

- [问题反馈与功能建议](https://github.com/zianyx6/DSH-Codex-Style/issues)：建议附上 DSH 版本、插件版本、复现步骤及截图。
- [维护文档](docs/maintenance/)：版本策略与兼容性维护。
- [更新日志](CHANGELOG.md)：版本变更及历史记录。

## 关于项目

DSH Codex Style Enhanced 自 1.0.0 起由 [@zianyx6](https://github.com/zianyx6) 独立维护，拥有独立插件标识、安装目录与发布流程。这是非官方插件，与 DeepSeek 和 OpenAI 均无隶属关系。增强版问题请在本仓库反馈。

项目采用 [MIT 许可证](LICENSE)。历史代码来自 [DSH-Codex-Style](https://github.com/xinxing1708/DSH-Codex-Style)，保留原版权声明；主题数据来自 dsh-theme，采用 Apache-2.0 许可。完整署名与许可见 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)。
