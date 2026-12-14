# Codebase Guidelines

Lints, tests and CI enforce most conventions; their failure messages say what to do. This file holds only what they cannot check.

## Code And Contracts

- When renaming a domain concept, search project-wide for stale names in variables, files, query keys, constants, tests, and docs; TypeScript only catches type references.
- Parse and validate data at system boundaries, then pass typed values internally. Restrict `unknown` and `as X` casts to genuinely unknowable boundaries and narrow immediately.
- Keep one-off types local; share types only for real cross-package contracts.
- Optional or nullable fields must represent meaningful absence. Fill defaults once at the server boundary and pass explicit values through internal routes, commands, and persisted events.
- Delete accepted-but-ignored route or command fields, or implement them end to end.

## Server And Daemon

- The server owns product policy: defaults, instructions, manager behavior, tool lists, and thread behavior. The host daemon owns host-local primitives, provider translation, runtime/session management, and workspace execution. Return raw host-local data from the daemon and assemble product behavior on the server.

## CLI And Plugin API

- Every end-user feature must also be usable through the SDK and `bb` CLI; ship them with the UI and document them in the in-CLI guide (`packages/templates/src/templates/bb-guide-*.md`) or the owning plugin's skill.
- A plugin API that performs a core action must be the path core uses for that action: extract core's implementation and route core's controls, shortcuts, and the API through it. If core cannot use the API, it is not ready to ship.

## Data Access

- Use targeted `WHERE`/`JOIN` queries instead of loading all rows and filtering in JavaScript. Add indexes only when a query needs them.

## UI

- Touch-editable controls must compute to at least 16 CSS px at every viewport width, including PWA and plugin panels. Use the shared input typography token with cascade protection against later plugin utilities. Verify emitted CSS and focus/type with host and plugin styles loaded; report iOS Simulator/device verification separately from desktop browser emulation. Preserve user pinch zoom in the viewport configuration.

## Build And Test

- Run builds, typechecks, and tests through Turbo so dependencies build first: `pnpm exec turbo run <task> --filter=<package name>` (add `-- <paths>` for specific test files). Lint with `pnpm exec oxlint <paths>`, format with `pnpm exec oxfmt <paths>`, and run `node scripts/check-repo-rules.mjs`.
- Test plausible failure modes; skip trivial getters/setters and framework wiring.

## Issues, Pull Requests, And Operations

- End every agent-created issue and PR body with `> AGENT GENERATED`; use `.github/PULL_REQUEST_TEMPLATE.md` for PRs.
- Never tail the production bb connect gate (`bb-connect`) with `wrangler tail` or live logs: attaching resets its Durable Objects and drops every tunnel. Query stored Workers Logs or the GraphQL Analytics API, or reproduce against `bb-connect-staging`.

<!-- fork-maintenance:start -->

## Fork 维护

本仓库是个人 fork（远端 `origin` = hxy91819/bb，上游 `upstream` = get-bb/bb）。目标只有三个：每个改动是独立、可追溯的分支（用户规则：不再向 get-bb/bb 提 PR）；方便本机聚合打包；能纳入上游稳定版。完整流程见 [docs/fork-maintenance.md](docs/fork-maintenance.md)，不要引入领域分支、补丁登记表或冻结清单；`security/baseline` 是唯一的安全基线例外。维护脚本与完整文档以 `origin/fork-tooling` 为准；安全入口未包含文档时用 `git show origin/fork-tooling:docs/fork-maintenance.md` 读取，在 tooling worktree 中执行维护脚本。

- 根目录永远检出 `main`，个人 fork 的默认分支也设为 `main`：它等于 `fork-base/<tag>`（上游稳定 tag + `security/baseline`），普通 clone 和 BB 默认 worktree 因此包含安全修复。`origin/HEAD` 指向 `origin/main`；`scripts/fork-base` 同步远端 main 与干净的本地 main。不在根目录写产品代码；可以从已同步的 main 拉独立分支。
- **功能路由**：修改功能或排查问题前，先查[功能维护与插件更新索引](https://github.com/hxy91819/bb/blob/fork-tooling/docs/feature-index.md)，按症状找到维护仓库、插件 ID 和源码入口，再进入对应目录。默认 `main` 可用 `git show origin/fork-tooling:docs/feature-index.md` 读取。新增功能、改变职责、插件 ID 或迁仓时同步索引。业务定制优先使用公开插件扩展点。
- 新功能/修复：在 `fork-tooling` 的 worktree 中用 `scripts/fork-worktree <name>`，从 `fork-base/<base>`（基线 tag + `security/baseline`）拉 `feature/<name>` 或 `fix/<name>`；只有依赖另一 fork 分支时才叠在它上面。完成后推送到 `origin`，并在 `fork-tooling` 分支的 `.fork/branches` 登记一行。
- 安全基线：`security/baseline` 是所有 worktree 与聚合的唯一安全祖先，收纳已验收的安全修复及其必需的代码/测试适配；修复分支保留在个人 fork 作为本地材料，不再向 get-bb/bb 提 PR。安全修复完成后先合入 `security/baseline`、推送并运行 `scripts/fork-base --base <tag>` 更新 `fork-base/<tag>` 和 main；main 换 tag 可 force-with-lease，其他分支普通推送。新 worktree 默认从 main / origin/main 创建，也可显式选 fork-base；禁止从裸 tag、aggregate 或上游默认分支创建。已有 worktree 用 `git merge fork-base/<tag>` 后重新 `pnpm install --frozen-lockfile && pnpm prune`。
- 聚合打包：在 `fork-tooling` 的独立 worktree 中运行 `scripts/fork-package`，一条命令完成聚合、验证、提升、构建、发布 tag，串行执行，不要手工拆开并行；聚合只提升到 `aggregate` / `origin/aggregate`，根目录 main 保持安全基线。分支与上游冲突 → 回该分支 rebase 修复；分支之间冲突 → 在聚合 worktree 里只合并两边，rerere 记住。产品修复不写进聚合的 merge 提交。
- 发布收尾：功能、修复及影响安装产物的依赖改动完成必要验证与适用的 review 后，默认在整项任务最后统一执行 [发布流程](docs/fork-maintenance.md#3-发布预编译聚合包)，完成聚合、推送、tag 触发流水线及 Release 核验；已有持续授权，无需另问是否打包。纯规则与文档改动、已有发布的复用和用户明确要求不发布的处理以该流程为准；分支推送或清单登记完成不等于产品已发布。
- 上游反馈：用户规则（2026-12-08）：不再向 get-bb/bb 创建、更新或重开 PR；issue/评论仍需用户逐项确认。分支保留在个人 fork 作为本地材料，状态记在 `.fork/branches`（新修复用 `fork-only`，历史 PR 链接仅存档）。
- 会停止、重启或替换当前 BB 服务的操作需要用户明确授权，使用 [local-aggregate-deploy](.bb/skills/local-aggregate-deploy/SKILL.md)。允许从 BB 线程内发起并在恢复后完成核验；停服到重新启动及失败回退由独立于目标服务的 systemd 任务执行，线程恢复使用 upgrade-resume 插件。不需要重启服务的 provider 配置、账号绑定和 dispatch alias 修改可由 BB 线程在用户已授权范围内直接完成并验证。

<!-- fork-maintenance:end -->
