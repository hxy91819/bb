# 功能维护与插件更新索引

新增功能、改变职责、插件 ID 或迁仓时，同步本页的维护位置。核心活跃分支查 `.fork/branches`，安装版本和路径查目标实例。

## 按功能找维护位置

按问题查表，进入目标源码仓库后读它的 `AGENTS.md`、README 和相关实现。排查某台 BB 实例时，用 `bb plugin list --json` 找运行时 ID，再用 `bb plugin source <id> --json` 核对实际安装来源。

### 插件集合

集合成员、安装名和相对路径以 [`.bb/plugins.json`](https://github.com/hxy91819/bb-plugins/blob/main/.bb/plugins.json) 为准。表中的 ID 用于运行时查询，安装集合成员用清单中的名称。

| 遇到的问题 | 维护仓库或目录 | 从这里查起 |
| --- | --- | --- |
| Todo 待办、标题与备注布局、拖动排序、Shift 批量选择、Tab 进入备注、待办扫描、会话胶囊、Agent 建议、`bb todo` | 集合 [`plugins/todo`](https://github.com/hxy91819/bb-plugins/tree/main/plugins/todo)，插件 ID 与 collection 名均为 `todo` | 界面看 `app.tsx`，命令与存储看 `server.ts`，RPC 与实时更新看 `contract.ts`。原生任务和 Work Map 各自维护。 |
| 会话书签、选中文字、收藏、右侧常驻书签、书签界面 | 集合 [`plugins/bookmarks`](https://github.com/hxy91819/bb-plugins/tree/main/plugins/bookmarks)，ID `bookmarks` | `server.ts`、`app.tsx`、`contract.ts`、`messages.ts`；界面统一英文，历史验收见[书签工作簿](steward/message-bookmarks.md) |
| 侧栏项目名、日期分组、项目标签宽度、移动端列表、按需查看更多、减少会话动效、父会话独立未读提示、side chat 未读与浏览、自动化会话独立分组与未读数、父子行操作、侧栏偏好 | 集合 [`plugins/thread-list`](https://github.com/hxy91819/bb-plugins/tree/main/plugins/thread-list)，安装名 `thread-list`，ID `thread-list-extras` | `app/rows/ThreadRow.tsx`、`app/model/`、`app/list/AutomationThreadsSection.tsx`、`app/preferences/activity-motion.tsx`、`shared/preferences.ts`；BB 0.52 分页需开启 `sidebarPagination` 实验选项。未含 `fix/sidebar-implicit-full` 的版本选用增强侧栏后可停用内置 `thread-list`，避免旧菜单额外请求全量。共存验证在插件集合执行 `npm run --silent check:sidebar -- "$BB_052_DIR"`。列表和移动菜单共用 `useSidebarQuery`；新定制先用贡献插槽，避免继续复制列表 |
| 会话内全文搜索、消息时间、倒序分页、正文高亮、搜索快捷键 | 集合 [`plugins/thread-search`](https://github.com/hxy91819/bb-plugins/tree/main/plugins/thread-search)，ID `thread-search`；核心 `feature/thread-content-search` | 插件提供搜索面板、快捷键、消息定位与正文高亮；核心 `threads.experimental_searchMessages`、`bb thread search --thread` 共用按会话查询与现有搜索索引，以原消息事件时间倒序分页；`feature/thread-message-navigation` 提供消息锚点，`fix/thread-message-reveal` 负责折叠详情展开、分页与精确定位 |
| 移动端引用小叉、逐段删除引用、清空输入草稿、iPad 输入框聚焦防抖动 | 集合 [`plugins/composer-tools`](https://github.com/hxy91819/bb-plugins/tree/main/plugins/composer-tools)，ID `composer-tools` | `app.tsx`、`quote-controls.tsx`、`draft.ts`；使用公开 composer 接口编辑草稿，原生输入框外的覆盖层负责引用按钮与滚动定位。`ipad-focus.ts` 在宽屏 iPad 轻点时请求聚焦不滚动，视口高度仍由 BB 调整 |
| 本地文件下载、HTML 下载、Original、Download 工具栏 | 集合 [`plugins/file-download`](https://github.com/hxy91819/bb-plugins/tree/main/plugins/file-download)，插件 ID 与 collection 名均为 `file-download` | 使用公开 `fileOpener` 委托原生预览，无需核心补丁；直接显示 Original 原生预览，不添加重复工具栏；下载统一使用原生预览三个点菜单中的 Download |
| 团队、成员、Admin、身份头像、线程归属、成员活动 | 集合 [`plugins/team`](https://github.com/hxy91819/bb-plugins/tree/main/plugins/team)，ID `team` | `src/members.ts`、`src/thread-list.ts`、`server.ts`、`app.tsx`；历史验收见[团队工作簿](steward/team-collaboration.md) |
| ACP 图标、provider 头像、图标主题色、模型选择器 profile 紧凑标签 | 集合 [`plugins/acp-profile-icons`](https://github.com/hxy91819/bb-plugins/tree/main/plugins/acp-profile-icons)，ID `acp-profile-icons` | `server.ts`、`app.tsx`、`compact-tabs.ts` 及该目录 README 的图标规范；插件隐藏 profile 全名并以颜色区分，悬停保留全名；原生图标点击区域错误归 BB |
| 自定义 ACP agent、DSH 注册与 Approve for me、能力声明与探测、fork 策略、AGY 用量桥接、关闭内置 ACP 后使用随包 AGY 和 Cursor SDK | 集合 [`plugins/provider-acp`](https://github.com/hxy91819/bb-plugins/tree/main/plugins/provider-acp)，安装名 `acp`，ID `acp-extensions` | `src/bundled.ts`、`src/configured-agents.ts`、`src/agents.ts`、`src/probe-capabilities.ts`、`src/usage-bridge.ts`、`src/dsh-auto-review/`；DSH 配套插件统一维护在 [`hxy91819/dsh-plugins`](https://github.com/hxy91819/dsh-plugins) 的 `plugins/session-permission`，BB 固定引用 SHA 并只生成部署副本；原 `acp-dsh` 选择原生 auto，审查拒绝转 BB 人工确认，保留 Full access；设置用 `bb plugin config acp-extensions` |
| ACP 第三方协议兼容、专用 steer 扩展、DSH 同轮消息、代理启动入口 | 集合 [`plugins/acp-compat`](https://github.com/hxy91819/bb-plugins/tree/main/plugins/acp-compat)，安装名与 ID `acp-compat` | `src/proxy.ts` 负责通用生命周期，`src/adapters/` 隔离协议差异；DSH 由 `src/dsh-proxy.ts` 与 [`dsh-plugins/plugins/acp-steering`](https://github.com/hxy91819/dsh-plugins/tree/main/plugins/acp-steering) 通过私有管道接入原生 `agent.steer()`，不再维护 DSH 核心 steering 补丁；`bb acp-compat launch` 准备宿主启动命令，现有 ACP 插件继续持有 provider ID、模型和权限 |
| 自托管机器入口、香港网关、多机器接入、机器访问凭据 | 集合 [`plugins/machine-gateway`](https://github.com/hxy91819/bb-plugins/tree/main/plugins/machine-gateway)，ID `machine-gateway` | `server.ts` 注册公共 server-access provider；HTTPS 网关转发与认证由部署仓库维护，BB 核心无需修改 |

### 独立仓库与 BB 内维护的插件

| 遇到的问题 | 维护仓库或目录 | 从这里查起 |
| --- | --- | --- |
| 订阅额度看板、Account Limits、多来源/账号池额度展示、重置预测、每周节奏 | [`bb-plugin-account-limits`](https://github.com/hxy91819/bb-plugin-account-limits)，ID `account-limits` | 该仓库 README 与架构说明；读取公共额度接口，不注册可执行 agent，也不改变账号或模型路由 |
| 本地 token 用量、费用估算、Usage 采集与报表 | [`bb-plugin-usage`](https://github.com/hxy91819/bb-plugin-usage)，ID `usage` | 使用个人 fork 的安装来源与发布说明；AGY 采集支持 `transcript.jsonl` 与 `conversations/<cid>.db` 的 `steps.metadata` 回退；token/费用与订阅剩余额度是两个不同 owner |
| fork 服务部署后机器级 `bb` 版本落后、shim 指向旧包 | 本仓库 `fork-tooling` | [部署技能](../.bb/skills/local-aggregate-deploy/SKILL.md)、`scripts/fork-cutover.mjs` 和 `scripts/fork-machine-cli.mjs`；机器注册安装看 `apps/server/src/assets/install-machine.sh`，Release 直接启动脚本看 `packages/bb-app/src/cli-launcher.ts` 和 [CLI 配置](local-aggregate-web-maintenance.md#多目标配置) |
| BB 升级、重启后恢复线程、升级继续消息、恢复批次 | [`bb-plugin-upgrade-resume`](https://github.com/hxy91819/bb-plugin-upgrade-resume)，ID `upgrade-resume` | `src/recovery.ts`、`src/store.ts`、`src/server.ts`；插件记录与续跑，实际服务替换走[部署技能](../.bb/skills/local-aggregate-deploy/SKILL.md) |
| 账号池、Codex 凭据文件导入、`--auth-file`、额度路由、AI fallback | 本仓库 [`plugins/account-pool`](../plugins/account-pool) | `src/cli.ts`、`src/credentials.ts`、`src/operations.ts`、`src/hub.ts`；这是随 BB 打包的现有插件，随 BB 升级 |
| 自动重试、子线程失败与父会话通知 | 本仓库 [`plugins/provider-retry`](../plugins/provider-retry) 与 [`apps/server/src/services/threads/child-thread-notifications.ts`](../apps/server/src/services/threads/child-thread-notifications.ts) | 重试策略归插件；核心等待异步决定后检查实际重试队列，重试期间不报失败，最终失败、完成或取消仍通知父会话；维护分支 `fix/retry-parent-notifications` |

### BB 核心与配套工具

| 遇到的问题 | 维护仓库或目录 | 从这里查起 |
| --- | --- | --- |
| ACP resume/config、steer 投递、checkpoint/history、协议翻译、模型错误 | 本仓库 [`packages/provider-bridge-acp`](../packages/provider-bridge-acp)、[`packages/agent-runtime`](../packages/agent-runtime)、[`apps/server`](../apps/server) | 多个 agent 和原生界面共用的协议与状态修复；`fix/acp-explicit-model-enforcement` 强制显式模型 Fail-Fast 与运行中漂移 `provider.modelFallback` 上报；在 `.fork/branches` 对应核心分支维护，外置插件调用公共路径 |
| 整页白屏重载、主动刷新来源 | 本仓库 `fix/reload-cause-diagnostics`，[`apps/app/src/lib/page-start.ts`](https://github.com/hxy91819/bb/blob/fix/reload-cause-diagnostics/apps/app/src/lib/page-start.ts)、`apps/server/src/routes/system.ts` | 用 `bb diagnostics page-starts --json`、SDK `system.experimental_pageStarts()` 查询最近 100 条启动记录，或查服务端日志 `BB page start`。无标记重载无法单独区分用户刷新和进程退出 |
| 前端性能、切换会话、滚动与静置开销 | [插件集合 `scripts/browser-benchmark.mjs`](https://github.com/hxy91819/bb-plugins/blob/main/scripts/browser-benchmark.mjs)、本仓库 `apps/app` | 实际外置侧栏与键盘联动在插件集合测。发布包对比用集合的 [每周发布包趋势](https://github.com/hxy91819/bb-plugins/blob/main/README.md#每周发布包趋势)（`benchmark:trend`），由 BB 脚本自动化每周运行。隔离源码环境造数用根目录 `seed:perf`，内置列表基准用 `apps/app` 的 `bench`，两者都不能替代外置插件验收 |
| 原生触屏导航、持续阅读自动已读、输入框焦点、Add to chat、Queue/Steer、overlay 生命周期 | 本仓库 [`apps/app`](../apps/app) 及集合的 [`plugins/thread-list`](https://github.com/hxy91819/bb-plugins/tree/main/plugins/thread-list) | 核心 `fix/focused-thread-read` 维护持续聚焦阅读的自动已读；只影响外置列表定制的布局与偏好时回到集合 |
| 插件扩展点、创建上下文、列表贡献、活动查询、消息定位、常驻插件标签 | 本仓库 [`packages/plugin-sdk`](../packages/plugin-sdk)、[`packages/sdk`](../packages/sdk)、[`apps/server`](../apps/server)、[`apps/app`](../apps/app)、[`apps/cli`](../apps/cli) | 公共扩展及 CLI/SDK/UI 共用实现；API 契约与用法以 Plugin Guide 为准 |
| Codex/Claude/Pi provider 本身、provider 选择器、公共额度接口 | 本仓库 [`plugins`](../plugins) 及实际公共界面 | 在既有 provider 插件和公共实现修复；独立 ACP 适配器本身的登录、模型和技能注入归适配器仓库，如 [cursor-acp](https://github.com/hxy91819/cursor-acp) |
| Mermaid、Markdown、依赖漏洞、server/daemon、wire 协议、环境切换后继续 | 本仓库对应 `apps/`、`packages/` 与 `.fork/branches` 分支 | “切换环境后继续”属于核心，与上面的“升级重启后续跑”分开维护 |
| AGY ACP 执行、模型列表预热、同轮 steer、原生 hook 插件 | [`hxy91819/antigravity-acp`](https://github.com/hxy91819/antigravity-acp)，第三方 ACP 的个人 fork | 启动预热入口及锁定依赖由集合 [`tools/agy-launch`](https://github.com/hxy91819/bb-plugins/tree/main/tools/agy-launch) 管理；适配器源码 `src/acp/agent.ts`、`src/acp/adapter.ts`、`src/acp/steering.ts`、`plugin/`；显式模型绑定、`AGY_ACP_STATE_DIR` 隔离及 `conversations/<cid>.db` 的 `steps.metadata` 模型回读见 [AGY ACP 配置](agy-acp.md)；通过 PreInvocation/PostInvocation 注入同轮输入，以 SQLite 用户行确认回执。PreToolUse 拦截 BB 会话中的原生 `schedule`；`acp-agy` 在手动安装时的注册、模型和用量桥接由集合 `plugins/provider-acp` 持有，不属于账号反代池 |
| 账号池对外调用、香港 Responses 入口、外部 Codex Key | 运维仓库 `workspace/docs/operations/bb-pool-gateway/` | 复用现有 Caddy 与内置账号池；只开放模型目录及 Responses，OAuth 仍由 BB 管理，不导入到 Magpie 或其他服务 |
| Linux x64 / ARM64 单机增强版、AGY 和 Cursor 随包接入 | [增强版交付计划](enhanced-distribution.md)、[发行决定](adr/0001-enhanced-distribution.md) | 打包、依赖锁和[使用说明](../scripts/fork-release/enhanced/README.md)在 fork-tooling 的 scripts/fork-release/enhanced。内置 provider-acp 接入及选择器在 feature/enhanced-providers。Linux x64 只发布一个默认包，增强组件随包升级，其他定制插件按需安装 |
| Linux x64 / ARM64 单机更新通道、升级回退验收 | 核心 `feature/linux-fork-feed` 和 `feature/arm64-feed`，打包 `fork-tooling` 的 `scripts/fork-release/package-runtime.mjs` | bin/bb-app 从 hxy91819/bb 的 GitHub Releases 检查、校验并切换完整 Linux 包。打包时运行 `scripts/fork-release/smoke-runtime.mjs` 验证回退、重试和重启。首次迁移与恢复见[发行说明](fork-maintenance.md#3-发布预编译聚合包) |
| Windows 桌面安装包、fork 桌面自动更新 | 本仓库 `fork-tooling` 的 `.github/workflows/fork-release.yml`、`scripts/fork-release/`；核心 `feature/desktop-release-feed` | 每次 fork tag 经 Windows x64 runner 构建和 Electron smoke，发布 NSIS 安装器与来源哈希；只更新本 fork 的 `fork-desktop-latest`，保留上游默认构建行为 |
| fork 分支、聚合、定向预检、失败接续、SDK 供应、打包发布、部署规则、本索引 | 本仓库 `fork-tooling` 的 [`docs/fork-maintenance.md`](fork-maintenance.md)、[`scripts`](../scripts)、[部署技能](../.bb/skills/local-aggregate-deploy/SKILL.md) | [首次准备与远端聚合](fork-maintenance.md#首次准备)用 `scripts/fork-package --setup`，[手动发布和 release-request](fork-maintenance.md#向维护机请求打包)用 `scripts/fork-request-launch`。根目录 `main` 保存安全基线，聚合产物在 `aggregate`；维护分支是规则与索引的源；其他机器读取远端 `fork-tooling`，避免使用旧聚合里的旧规则 |

原生 Codex 多 home 入口（`Codex`、`Codex · L`）由内置 `provider-codex` 与核心参数传递共同实现，聚合输入为 `feature/codex-home-bindings`；独立凭据启动器的通用 `command` 配置与健康探测由叠放分支 `feature/codex-home-launchers` 维护，机器路径和凭据不进入源码；保留要求见 `.fork/branches`。

原生 Claude Code 多配置目录入口由内置 `provider-claude-code` 的 `homeBindings` 维护，聚合分支为 `feature/claude-home-bindings`（叠在 `feature/codex-home-bindings` 上复用主机参数传递）。每个入口使用独立 `CLAUDE_CONFIG_DIR`，可声明自定义 endpoint 的思考档位和 Fast 能力；机器路径、endpoint 凭据与模型窗口参数保存在主机原生设置，不进入源码。跨环境配置、GLM 5.3 Flash / Ollama Cloud 的完整示例、500K 压缩窗口与验证步骤见 [Claude Code 多 profile 配置指南](claude-code-profiles.md)。

`/side` 主输入框快捷入口与原生侧聊入口一起保留。移动端使用原生长按 Queue/Steer，不恢复常驻第二排队按钮。迁出决定、旧分支映射和验收历史见[插件迁出说明](steward/plugin-extraction.md)。

## 相关维护资料

构建链路重构、缓存及验证提效见[管家工作簿](steward/bb-build-efficiency.md)。

本波近期修复的统一发布、安装验收与耗时复盘见[管家工作簿](steward/bb-consolidated-delivery.md)。

AGY 启动器、hook、完整 provider 模板、定时续办与模型目录排查见 [AGY ACP 配置](agy-acp.md)。BB 内使用指向原线程的 agent automation 定时续办。

## 聚合环境中的 Account Limits

Account Limits（ID `account-limits`）是个人 BB 聚合环境的外置插件，维护来源为上表的独立仓库。新环境首次安装：

```sh
bb plugin install 'git:https://github.com/hxy91819/bb-plugin-account-limits.git@main' --yes
```

安装后用 `bb plugin source account-limits --json` 核对实际来源，并用 `bb plugin list --json` 确认运行状态。已安装环境按下方流程保留配置更新；Git 跟踪 `main` 的安装可使用 `bb plugin update account-limits --yes`，本地路径安装按对应路径流程更新。BB 安装包本身不包含该插件，`.fork/branches` 仅提供本索引入口；插件代码和配置继续由独立仓库及目标实例管理。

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

2026-11-05 本地遗留目录已收口：旧 local-agents、注册 provider 的 account-limits 0.5.0 与停用的 local-providers 源码保存于集合 [archive/unmanaged-local-20261105](https://github.com/hxy91819/bb-plugins/tree/archive/unmanaged-local-20261105)，不再作为安装来源。CodeBuddy 沿用集合 acp-compat；当前独立 Account Limits 看板的仓库和安装源保持原样。

2026-12-16 管家插件（steward）按用户要求改为非必装并从本机卸载；源码分支 `feature/steward` 保留，需要时按插件 README 手动 path 安装，不再随聚合。
