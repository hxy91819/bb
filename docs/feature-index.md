# 功能维护与插件更新索引

Update ownership here when features, responsibilities, plugin IDs or repositories change. Check installed paths and versions on the target.

## 按功能找维护位置

按问题查表，进入目标源码仓库后读它的 `AGENTS.md`、README 和相关实现。排查某台 BB 实例时，用 `bb plugin list --json` 找运行时 ID，再用 `bb plugin source <id> --json` 核对实际安装来源。

### 插件集合

集合成员、安装名和相对路径以 [`.bb/plugins.json`](https://github.com/hxy91819/bb-plugins/blob/main/.bb/plugins.json) 为准。表中的 ID 用于运行时查询，安装集合成员用清单中的名称。

| 遇到的问题 | 维护仓库或目录 | 从这里查起 |
| --- | --- | --- |
| Todo and Bookmarks | `plugins/todo`, `plugins/bookmarks` | Official plugins with independent settings. Check existing registrations during migration. |
| Sidebar, grouping and preferences | `plugins/thread-list` | Preserve multi-selection and existing preferences. |
| Search, message navigation and mobile editing | `apps/app` | Use native interactions. See [migration ownership](migration/capability-disposition.md). |
| 本地文件下载、HTML 下载、Original、Download 工具栏 | 集合 [`plugins/file-download`](https://github.com/hxy91819/bb-plugins/tree/main/plugins/file-download)，插件 ID 与 collection 名均为 `file-download` | 使用公开 `fileOpener` 委托原生预览，无需核心补丁；直接显示 Original 原生预览，不添加重复工具栏；下载统一使用原生预览三个点菜单中的 Download |
| Profile labels and provider branding | `apps/app` and external collection | Compact labels belong to the app. Optional branding remains external. |
| ACP configuration and registry | `plugins/provider-acp` | Keep provider-specific integrations external. |
| ACP 第三方协议兼容、专用 steer 扩展、DSH 同轮消息、代理启动入口 | 集合 [`plugins/acp-compat`](https://github.com/hxy91819/bb-plugins/tree/main/plugins/acp-compat)，安装名与 ID `acp-compat` | `src/proxy.ts` 负责通用生命周期，`src/adapters/` 隔离协议差异；DSH 由 `src/dsh-proxy.ts` 与 [`dsh-plugins/plugins/acp-steering`](https://github.com/hxy91819/dsh-plugins/tree/main/plugins/acp-steering) 通过私有管道接入原生 `agent.steer()`，不再维护 DSH 核心 steering 补丁；`bb acp-compat launch` 准备宿主启动命令，现有 ACP 插件继续持有 provider ID、模型和权限 |
| 自托管机器入口、香港网关、多机器接入、机器访问凭据 | 集合 [`plugins/machine-gateway`](https://github.com/hxy91819/bb-plugins/tree/main/plugins/machine-gateway)，ID `machine-gateway` | `server.ts` 注册公共 server-access provider；HTTPS 网关转发与认证由部署仓库维护，BB 核心无需修改 |

### 独立仓库与 BB 内维护的插件

| 遇到的问题 | 维护仓库或目录 | 从这里查起 |
| --- | --- | --- |
| 订阅额度看板、Account Limits、多来源/账号池额度展示、重置预测、每周节奏 | [`bb-plugin-account-limits`](https://github.com/hxy91819/bb-plugin-account-limits)，ID `account-limits` | 该仓库 README 与架构说明；读取公共额度接口，不注册可执行 agent，也不改变账号或模型路由 |
| 本地 token 用量、费用估算、Usage 采集与报表 | [`bb-plugin-usage`](https://github.com/hxy91819/bb-plugin-usage)，ID `usage` | 使用个人 fork 的安装来源与发布说明；AGY 采集支持 `transcript.jsonl` 与 `conversations/<cid>.db` 的 `steps.metadata` 回退；token/费用与订阅剩余额度是两个不同 owner |
| Machine CLI points to an older installation | [Deployment skill](../.bb/skills/local-aggregate-deploy/SKILL.md) | Check both launchers with `scripts/fork-cutover.mjs` and `scripts/fork-machine-cli.mjs`. |
| BB 升级、重启后恢复线程、升级继续消息、恢复批次 | [`bb-plugin-upgrade-resume`](https://github.com/hxy91819/bb-plugin-upgrade-resume)，ID `upgrade-resume` | `src/recovery.ts`、`src/store.ts`、`src/server.ts`；插件记录与续跑，实际服务替换走[部署技能](../.bb/skills/local-aggregate-deploy/SKILL.md) |
| 账号池、Codex 凭据文件导入、`--auth-file`、额度路由、AI fallback | 本仓库 [`plugins/account-pool`](../plugins/account-pool) | `src/cli.ts`、`src/credentials.ts`、`src/operations.ts`、`src/hub.ts`；这是随 BB 打包的现有插件，随 BB 升级 |
| Automatic retries and child notifications | `plugins/provider-retry` and `apps/server/src/services/threads/child-thread-notifications.ts` | Check both provider and parent notification settings. |

### BB 核心与配套工具

| 遇到的问题 | 维护仓库或目录 | 从这里查起 |
| --- | --- | --- |
| ACP resume, configuration, steering, checkpoints, history, protocol translation and model errors | `packages/provider-bridge-acp`, `packages/agent-runtime`, `apps/server` | Keep shared behavior in core, including explicit model enforcement and `provider.modelFallback` reporting. |
| Reload diagnostics | `apps/app/src/lib/page-start.ts` and server system routes | Inspect the recorded reload cause. |
| 前端性能、切换会话、滚动与静置开销 | [插件集合 `scripts/browser-benchmark.mjs`](https://github.com/hxy91819/bb-plugins/blob/main/scripts/browser-benchmark.mjs)、本仓库 `apps/app` | 实际外置侧栏与键盘联动在插件集合测。发布包对比用集合的 [每周发布包趋势](https://github.com/hxy91819/bb-plugins/blob/main/README.md#每周发布包趋势)（`benchmark:trend`），由 BB 脚本自动化每周运行。隔离源码环境造数用根目录 `seed:perf`，内置列表基准用 `apps/app` 的 `bench`，两者都不能替代外置插件验收 |
| Touch navigation, focus, Queue and Steer | `apps/app` | Check the native composer and overlay lifecycle. |
| 插件扩展点、创建上下文、列表贡献、活动查询、消息定位、常驻插件标签 | 本仓库 [`packages/plugin-sdk`](../packages/plugin-sdk)、[`packages/sdk`](../packages/sdk)、[`apps/server`](../apps/server)、[`apps/app`](../apps/app)、[`apps/cli`](../apps/cli) | 公共扩展及 CLI/SDK/UI 共用实现；API 契约与用法以 Plugin Guide 为准 |
| Codex/Claude/Pi provider 本身、provider 选择器、公共额度接口 | 本仓库 [`plugins`](../plugins) 及实际公共界面 | 在既有 provider 插件和公共实现修复；独立 ACP 适配器本身的登录、模型和技能注入归适配器仓库，如 [cursor-acp](https://github.com/hxy91819/cursor-acp) |
| Mermaid, Markdown, dependencies, server, daemon, wire and resuming after environment changes | `apps/` and `packages/` | Core owns environment changes. Upgrade recovery has a separate lifecycle. |
| AGY ACP 执行、模型列表预热、同轮 steer、原生 hook 插件 | [`hxy91819/antigravity-acp`](https://github.com/hxy91819/antigravity-acp)，第三方 ACP 的个人 fork | 启动预热入口及锁定依赖由集合 [`tools/agy-launch`](https://github.com/hxy91819/bb-plugins/tree/main/tools/agy-launch) 管理；适配器源码 `src/acp/agent.ts`、`src/acp/adapter.ts`、`src/acp/steering.ts`、`plugin/`；显式模型绑定、`AGY_ACP_STATE_DIR` 隔离及 `conversations/<cid>.db` 的 `steps.metadata` 模型回读见 [AGY ACP 配置](agy-acp.md)；通过 PreInvocation/PostInvocation 注入同轮输入，以 SQLite 用户行确认回执。PreToolUse 拦截 BB 会话中的原生 `schedule`；`acp-agy` 在手动安装时的注册、模型和用量桥接由集合 `plugins/provider-acp` 持有，不属于账号反代池 |
| 账号池对外调用、香港 Responses 入口、外部 Codex Key | 运维仓库 `workspace/docs/operations/bb-pool-gateway/` | 复用现有 Caddy 与内置账号池；只开放模型目录及 Responses，OAuth 仍由 BB 管理，不导入到 Magpie 或其他服务 |
| Enhanced Linux packages | [Distribution](enhanced-distribution.md) and [ADR 0001](adr/0001-enhanced-distribution.md) | One archive per architecture with offline dependencies |
| Linux updates | `packages/config`, `packages/bb-app` | invclaw/bb GitHub Releases and `scripts/fork-release/smoke-runtime.mjs` |
| Windows x64 desktop | `.github/workflows/fork-release.yml` | NSIS installer and `fork-desktop-latest` |
| Release, SDK and recovery | [Release bb from main](fork-maintenance.md) | GitHub Actions |

The built-in `provider-codex` and host argument handling support multiple Codex homes and independent launcher commands. Keep paths and credentials on the host.

Use `provider-claude-code` homeBindings for separate CLAUDE_CONFIG_DIR values, endpoints, reasoning and Fast settings. See [Claude Code profiles](claude-code-profiles.md).

Keep the `/side` shortcut and native side chat together. Use long press for Queue and Steer on mobile. See [migration decisions](migration/capability-disposition.md).

## 相关维护资料

AGY 启动器、hook、完整 provider 模板、定时续办与模型目录排查见 [AGY ACP 配置](agy-acp.md)。BB 内使用指向原线程的 agent automation 定时续办。

## Account Limits

Install the external `account-limits` plugin from its own repository.

```sh
bb plugin install 'git:https://github.com/hxy91819/bb-plugin-account-limits.git@main' --yes
```

Verify with `bb plugin source account-limits --json` and `bb plugin list --json`. Preserve settings when updating. For Git installations tracking main use `bb plugin update account-limits --yes`. For local installations follow the path update instructions below.

未配置 CLI Proxy 的环境仍可显示 BB Account Pooler 提供的额度，不显示空的 CLI Proxy 分组。Account Limits 只读取额度，不改变账号或模型路由。

## 升级时同步外置插件

已授权的 BB 升级、环境更新和插件维护任务，默认同时检查上表中已安装的外置插件，有新版本就更新到目标 BB 可兼容、CI 已通过的最新提交。单独发布 BB 安装包时交付插件来源与兼容性信息；有目标实例更新授权时继续完成安装与验收，不另问是否顺带更新插件。

### 先辨认来源与更新内容

1. 用 `bb status --json`、`bb plugin list --json` 和 `bb plugin source <id> --json` 确认目标实例、实际来源和启停状态。私有保存更新前的源码 commit、配置、ACP provider ID、侧栏选择与偏好、书签数量和首条 ID，以及可回退的源码位置。运行路径和用户数据不写入本索引或 Git。
2. 按实际安装通道查询涉及仓库的远端 `main` 或最新兼容 Release 及对应 CI。若外置插件属于私有仓库且 GitHub Actions 因私有仓库额度/账单无法启动，以目标提交在本地跑完该仓库完整检查与构建（如 `npm ci && npm run check && npm run build`）作为验证门禁，并在交付中注明远端 CI 因私有额度跳过，不因账单阻塞更新。比较 commit 与插件目录的实际差异，不能只看 `package.json.version`；同一版本号可能已有新的修复。集合只拉取一次，再处理其中已安装且有变化的成员；只有文档变化时记录已核对，无需重载业务插件。
3. 按目标 BB 的版本、实际 SDK 和插件 `engines`、README、供应记录确认兼容性。集合的 `bb-runtime.json` 是构建基线，可能早于待部署 BB；保留各插件 lockfile 的 SDK URL/integrity，使用匹配本机平台、tag 和 source 的基线包构建。不要把构建基线自动改成最新 BB 包，也不要用同版本的上游 npm SDK 替换 fork SDK。

### 按安装类型执行

| 实际来源                                            | 更新方式                                                                                                                                                                     | 完成凭据                                                                                    |
| --------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------- |
| 跟踪分支或版本范围的 `git:` / `npm:`                | 用 `bb plugin outdated --json` 核对候选，再逐个执行 `bb plugin update <id> --yes`，等待更新任务结束                                                                          | `bb plugin source <id> --json` 的 resolved commit/版本已前进，目标插件状态与更新前一致      |
| `path:`，工作树干净且可快进到该仓库的已验证 `main`  | `git fetch origin main` 后 `git merge --ff-only --no-autostash origin/main`，按仓库 README 安装锁定依赖并构建；只对已启用且代码变化的插件执行 `bb plugin reload <id> --json` | 本地 commit 与选定远端一致，构建成功，重载结果及实际接口读回通过；原停用插件继续停用        |
| `path:`，有他人改动、开发分支或不能快进             | 保留原工作树，在稳定目录建立独立干净 checkout，构建后用 `bb plugin install path:<新插件目录> --yes --json` 移动同 ID 的安装来源                                              | source 已切换且 ID、启停状态、设置、secrets、schedules、数据库和 KV 保留；原源码留作回退    |
| `path:`，来源是解压的 Release 归档、没有 Git 工作树 | 从索引对应仓库检查最新兼容 Release，校验资产与 SHA256，在新的稳定目录解压，按其 README 准备后用 `bb plugin install path:<新插件目录> --yes --json` 移动同 ID 来源            | 核对版本、源码来源回执与新路径，保留原路径及配置数据；不对归档目录执行 `git pull`           |
| `builtin:`                                          | 随目标 BB 的已验证运行包更新                                                                                                                                                 | 包的 `release.json.source` 和实际加载状态一致；账号池和内置 provider 等无需从旧独立仓库另装 |
| 固定 Git tag/commit 或精确 npm 版本                 | 核对是否为用户保留的固定版本及可用新版本；普通更新命令不会移动固定来源。需要换来源时使用保留配置与存储的已验证迁移流程，不能把 `remove` 当作无损升级                         | 明确记录实际版本和迁移结果；不能安全迁移或暂不兼容时报告原因，不能记为“已更新”              |

`bb plugin update --all` 会跳过本地路径和内置插件，不能代替这份检查。外置插件可按各仓库说明使用稳定本地 checkout；路径本身不提供远端更新通道。首次从旧 ID/旧仓库迁移时，先读集合的 [docs/migration.md](https://github.com/hxy91819/bb-plugins/blob/main/docs/migration.md)，只对实际需要迁移的插件执行脚本；后续普通更新保留新 ID，不重跑首次迁移。

### 与服务切换一起收尾

- 旧 BB 能加载的新插件在停服前完成更新；`upgrade-resume` 的持久安装目录、停服前检查和重启后批次核验按[部署技能](../.bb/skills/local-aggregate-deploy/SKILL.md#3-cutover-from-bb-or-an-external-agent)执行。只兼容新 BB 的插件先准备好源码和构建，在新服务可用后继续更新；未完成时保留明确的待办原因。
- 更换或重载 `acp-extensions` 前确认 ACP 会话空闲，避免中断正在执行的任务。保持 `acp-*` provider ID、customAgents 和其余配置；旧内置 `provider-acp`、`thread-list` 的停用状态不因升级而恢复。
- 更新失败时回到已保存的源码 commit 或原路径并按原启停状态加载，保留迁移回执和用户数据；若版本含数据库迁移，按插件自己的迁移/回退契约处理。
- 验收读回插件状态、关键配置、书签数据、侧栏偏好和 ACP provider，核对恢复批次实际结果。交付各仓库/插件的更新前后 commit/版本、更新结果及尚未完成的项目。只有 BB 包已换新、插件源码仍旧，不能宣称整个环境更新完成。
