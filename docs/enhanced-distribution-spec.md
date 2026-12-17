# Linux x64 和 ARM64 单机增强版

## Problem Statement

朋友下载早期标准版后，仍需自己找到适配器版本、安装插件和运行时、处理 Hook 和配置。只登录官方客户端无法获得这套增强能力。

## Solution

Linux x64 和 ARM64 各发布一个默认包含增强能力的归档。用户照常运行 BB，AGY 用户安装并登录官方 CLI，Cursor 用户只登录 Cursor SDK。其余组件随包提供并一起升级。两种增强可分别使用或关闭。

## User Stories

1. 作为新用户，我想一次下载增强版，解压后不访问依赖仓库就能启动，也能找到可选插件清单。
2. 作为 AGY 用户，我希望 BB 自动发现已安装的 CLI 并准备 Hook，显示 Full access、模型和用量，旧版本或 Hook 异常时仍能使用可用功能并看到修复方法。
3. 作为 Cursor 用户，我希望没有官方 CLI 也能找到 SDK 登录入口，登录后选择模型并使用 Auto Review。
4. 作为已有用户，我希望重启和升级保留关闭状态、原接入和会话，遇到同名配置时看到切换说明。
5. 作为两个 Agent 的用户，我希望从成功轮次或末尾 Fork 并使用 Side Chat，分支与原对话独立。
6. 作为 AGY 用户，我希望运行中追加的消息在同一轮只处理一次，定时续办回到原线程。
7. 作为已有用户，我希望下载脚本、解压目录和其他提供方行为保持兼容。

## Implementation Decisions

- 遵循[发行决定](adr/0001-enhanced-distribution.md)。各架构在原生 Linux runner 构建，固定配套适配器的源码版本及依赖，随包提供运行时和必要插件。使用 `bb-<tag>-linux-<arch>.tar.gz` 和同名解压目录。
- 合并 AGY 的分叉与 Steer 改进。AGY 只提供 Full access。Cursor 使用独立的 SDK 登录和 Auto Review。不会复制开发机账户、路径或插件数据。
- 复用现有登录、提供方启停、模型选择、历史检查点和侧聊入口。增强接入避免重复注册。保留原配置优先，提供切换指引。
- 按实际能力展示功能。旧版本、Hook 失败或登录失效仅影响对应能力，修复后可重新检测。历史分叉不能静默改为末尾分叉。

## Testing Decisions

沿用发行包解压启动检查、BB 的提供方 API 和 ACP 会话测试，只断言用户能观察到的行为。真实账号验证覆盖本地模拟无法证明的上下文和工具执行。

| Story | Boundary    | Risk                             | Proven by                                                            |
| ----- | ----------- | -------------------------------- | -------------------------------------------------------------------- |
| 1     | integration | 解压后仍要安装依赖               | 干净环境断开依赖源启动增强包，检查两套入口和清单                     |
| 2     | api         | 错报能力或阻塞其他 Agent         | BB 提供方和 ACP 探测，验证权限、用量、旧版及 Hook 故障与恢复         |
| 3     | api         | 依赖 Cursor CLI 或丢失登录入口   | 无 CLI 时检查登录命令，登录后验证 SDK 模型、默认审批和会话           |
| 4     | integration | 升级覆盖配置或重开已关闭项       | 已有配置、手动关闭后换目录重启，回读配置、旧会话及切换提示           |
| 5     | integration | 分支泄漏后续对话                 | 两种真实账号分别执行双标记历史分叉、Side Chat 和末尾分叉，再独立续聊 |
| 6     | integration | Steer 重复投递或定时任务目标错误 | 真机 AGY 同轮追加和定时续办检查                                      |
| 7     | integration | 升级路径或提供方退化             | 检查唯一归档、校验文件和目录名，解压后核对增强接入及其他提供方权限   |

## Out of Scope

多机部署、其他平台增强包、插件市场、自动迁移私人配置、补建旧轮次检查点。

## Further Notes

See the [delivery plan](enhanced-distribution.md) for provider acceptance and [release procedure](fork-maintenance.md) for verification of both Linux architectures at the selected main commit.
