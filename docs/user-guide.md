# 安装与使用指南

[返回项目主页](../README.md) · [English overview](../README.en.md)

## 安装

### 方式一：DSH 插件页

在 DSH「自定义 → 插件 → 添加插件」中输入增强版包名 `@zianyx6/dsh-codex-style-enhanced`（发布后可用），或从 [Releases](https://github.com/zianyx6/DSH-Codex-Style/releases) 下载 ZIP。

### 方式二：Windows ZIP（推荐）

1. 从 [Releases](https://github.com/zianyx6/DSH-Codex-Style/releases) 下载 `dsh-codex-style-enhanced-*.zip`；
2. **完全退出 DSH**；
3. 解压后运行 `install.cmd`（需要 Node.js 20+）；
4. 重新启动 DSH。

两个插件不可同时启用。安装器会写入独立受管目录 `dsh-codex-style-enhanced/`（原版使用 `dsh-codex-style/`），检测到原版已安装时会停止并提示先卸载原版。

## 从旧版 Codex Style 迁移

1. 记下你需要的设置（通常无需操作，增强版沿用 `dsh-codex-style:*` 本地存储键）；
2. 在 DSH 插件页卸载原版 `@xinxing1708/dsh-codex-style`，退出 DSH；
3. 按上面的方式安装增强版并重启；
4. 主题、外观、侧栏宽度等设置会自动沿用；如未生效，在设置 → 外观里重新选择一次即可。

## 更新与回滚

- **更新**：插件页更新，或下载新 ZIP 覆盖安装（完全退出 DSH 后再运行安装器。安装器保留旧版本与回滚记录。通过 file: 安装的本地副本需要原始目录仍存在且包清单一致）。
- **回滚**：`install.cmd` 安装的版本可在 DSH 退出后运行 `node "安装器输出的 rollback 路径"` 回退到上一版。请使用备份目录中和 installation.json 同级的脚本。配置发生变化时脚本会停止，以免覆盖后续更改；插件页安装的版本可用 DSH 插件页卸载后重装旧版。
- **卸载**：插件页卸载即可；`install.cmd` 安装的版本会清理自己写入的 profile 条目，不影响原版或用户配置。

## 个人主页统计

打开齿轮菜单中的「个人」查看本机用量。点击刷新按钮可以重新读取余额与会话。插件通过 DSH 的只读历史接口分页统计，关闭面板会停止后续请求。统计过程不保存对话正文，也不会将对话发送到外部统计服务。

- Token 来自会话中记录的输入、缓存读写及输出，推理 Token 已在输出中计算。最长任务用时按单个已结束回合的起止时间计算，含等待时间。
- 热力图按本地日期统计每天发起回合的会话数。当天同一会话只计一次。会话总数来自非空主会话目录，分支历史、子代理及读取失败的会话不参与用量汇总。
- 本月和累计金额是本机可计价会话的人民币估算，按 [DeepSeek 公开单价](https://api-docs.deepseek.com/zh-cn/quick_start/pricing/)（2026-12-28 快照）计算 Flash 和 V4 Pro 模型费用。本月按本地日历划分，分时价格按消息记录的北京时间及工作日时段估算，未单独校正节假日、历史调价、折扣和其他服务费用。
- 充值余额与赠送余额来自账号接口。估算不区分本机曾使用的不同账号，实际消费请查看 [DeepSeek 平台用量](https://platform.deepseek.com/usage)。

## 兼容性

- DSH：`>=0.2.1-rc.2 <0.3.0-0` 或 `>=0.4.0-rc.1 <0.4.1-0`。0.3.x 暂未适配。
- Node.js：>= 20（仅安装器需要）。
- 平台：Windows 优先（安装器面向 Windows），Web/桌面客户端均可加载。
- 已知问题：主题包与个人页依赖 DSH 的公开槽位与 `data-*` 标记；宿主大版本升级后可能需要适配，见 [维护文档](maintenance/)。

