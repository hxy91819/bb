# BB Linux x64 和 ARM64

按 `uname -m` 下载对应归档，`x86_64` 选 `bb-<tag>-linux-x64.tar.gz`，`aarch64` 选 `bb-<tag>-linux-arm64.tar.gz`，在解压目录运行 `bin/bb-app`。Agent 运行时和内置插件随包升级，无需安装 Bun 或执行 npm。登录和模型调用需要联网。

在 Settings → Updates 或 `bin/bb updates app status` 查看本 fork 的新版本。用 `bin/bb updates app apply --when-idle` 等待线程空闲后安装并重启。保留当前解压目录和启动命令。旧版如果仍显示 npm，先手动换到带有 GitHub 更新通道的包。

- AGY 需要自行安装并登录官方 CLI。用 `bin/bb-agy status` 检查能力。历史分叉需要 1.5.28 及以上版本。升级官方 CLI 后重启 BB 再检测。Hook 缺失时可运行 `bin/bb-agy repair`。增强版 AGY 使用 Full access，执行工具不会逐次询问。
- Cursor 使用 SDK 账号。在 BB 首次引导或终端运行 `bin/bb-cursor login`。用 `bin/bb-cursor status` 检查登录。无需安装 cursor-agent。新会话默认 Auto Review。
- 在 Settings → Providers 分别关闭或重新启用。内置 ACP 和已启用的 acp-extensions 插件中已有的同名 customAgents 条目优先。使用内置 ACP 时，如需切换，在 ACP 插件设置里备份并移除对应的 agy 或 cursor-sdk 条目，保留其他条目，然后重启 BB。原生 Antigravity 和增强版 AGY 各有独立会话，已有会话请继续使用原提供方。

## 已经使用外置 ACP

如果已停用内置 `provider-acp`，请将外置 `acp-extensions` 更新到下方集合版本或更新版本，保留原来的停用状态。插件会从正在运行的发行包中加载 AGY 和 Cursor SDK。Cursor SDK 与旧版 Cursor CLI 各自保留启停设置。

原来手动接入的 AGY 默认沿用原命令。要改用随包启动器，在 ACP 会话空闲时运行 `bin/bb plugin config acp-extensions set preferBundledAgy true`。改回 `false` 即可恢复原命令。两种方式使用同一个 `acp-agy`，无需改动 DSH、Amp 和 Devin。用 `bin/bb-agy status` 检查 Hook。若提示修复，先备份手动安装的 agy-acp-steer，再运行 `bin/bb-agy repair`。切回旧版启动器时一起恢复原 Hook。

## 手机连接

在 BB 手机 App 的 Add server 中通过 Direct URL 输入手机能访问的 BB 服务地址，或用 BB Connect 配对。AGY 和 Cursor SDK 在运行 BB 的机器上配置。手机加载该服务提供的会话与插件界面，无需在手机上安装这两个 Agent。

## 可选插件

其他定制功能按需安装。在解压目录运行以下命令，将 `bookmarks` 替换成所需的安装名。

```sh
bin/bb plugin install git:https://github.com/hxy91819/bb-plugins.git@aee0529b2e492ee7aa494ab8131062f4df732888 --plugin bookmarks
```

| 安装名 | 功能 |
| --- | --- |
| bookmarks | 消息书签 |
| thread-search | 会话全文查找 |
| thread-list | 增强侧栏，先按集合的迁移说明处理原侧栏 |
| composer-tools | 移动端编辑和 iPad 键盘重复唤起时的聚焦处理 |
| file-download | 文件下载 |
| todo | 待办 |
| team | 团队身份，需配置成员 |
| machine-gateway | 自托管网关，需配置访问地址和凭据 |

详见[插件集合](https://github.com/hxy91819/bb-plugins)。增强版已经提供 ACP 接入，勿同时启用另一套同名提供方。

### 会话切换与 iPad

在运行 BB 的机器上安装两个外置插件。以下步骤适合全新环境。有自定义侧栏偏好时先按[迁移说明](https://github.com/hxy91819/bb-plugins/blob/aee0529b2e492ee7aa494ab8131062f4df732888/docs/migration.md#迁出的内置插件)保留设置。已安装 `thread-list-extras` 或 `composer-tools` 时按原来源更新对应插件。升级 BB 本身不会更新它们。

```sh
collection=git:https://github.com/hxy91819/bb-plugins.git@aee0529b2e492ee7aa494ab8131062f4df732888
bin/bb plugin install "$collection" --plugin thread-list --yes
bin/bb plugin install "$collection" --plugin composer-tools --yes
bin/bb settings ui set sidebar.threadListProvider thread-list-extras/thread-list
bin/bb plugin disable thread-list
bin/bb settings experiment sidebarPagination true
```

刷新页面后在 Settings → Thread list extras → This device 调整 Reduce motion。触屏设备默认开启。侧栏按时间从新到旧排列且未按环境或未读分组时，可用 Show more 追加会话。
