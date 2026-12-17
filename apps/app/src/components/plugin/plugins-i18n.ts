import {
  BROWSE_ARCHETYPES,
  UTILITY_EXAMPLES,
  briefPrompt,
} from "@bb/client-core";
import {
  createSharedTranslator,
  getDocumentLocale,
  type SharedUiLocale,
} from "@bb/shared-ui/lib/document-locale";

export const pluginsI18n = createSharedTranslator({
  en: {
    plugins: "Plugins",
    browse: "Browse",
    installed: "Installed",
    browsePlugins: "Browse plugins",
    installedPlugins: "Installed plugins",
    createAPlugin: "Create a plugin",
    pluginFallback: "Plugin",
    pluginDetails: "Plugin details",
    browseDescription:
      "Discover plugins for bb. Install one, or describe your own and build it from a prompt.",
    installedDescription:
      "The plugins installed on this bb host. Turn one on or off, apply updates, or open it for settings and details.",
    newPlugin: "New plugin",
    installFromSource: "Install from source",
    examplesGroup: "Examples",
    capabilitiesGroup: "Capabilities",
    heroAriaLabel: "What you can build with bb plugins",
    heroHeadlineLead: "Turn bb into",
    heroComposingNoun: "whatever you need",
    heroTablistLabel: "Plugin examples",
    heroFrameBadge: "Plugin",
    heroComposerPlaceholder: "Describe the plugin you want to build…",
    startFromExample: "Start from an example",
    exploreCapabilities: "Explore plugin capabilities",
    pluginGuide: "Plugin Guide",
    couldNotOpenPluginGuide: "Could not open Plugin Guide",
    couldntRefreshPlugins: "Couldn’t refresh plugins.",
    pluginSingular: "plugin",
    pluginPlural: "plugins",
    catalogUnavailable: "The plugin catalog is not available.",
    shelfNotFound: "Shelf not found.",
    noPluginsMatchSearch: "No plugins match this search.",
    searchUnavailable: "The plugin search is not available.",
    noPluginsMatchCategoryFilters: "No plugins match these category filters.",
    loadingPlugins: "Loading plugins",
    viewAll: "View all",
    viewAllShelf: "View all {shelf}",
    morePluginsShelf: "More plugins",
    searchInstalledPlugins: "Search installed plugins",
    couldntLoadPlugins: "Couldn't load plugins.",
    noPluginsMatchFilters: "No plugins match these filters.",
    noPluginsMatchQueryWithFilters:
      'No plugins match "{query}" with these filters.',
    noPluginsMatchQuery: 'No plugins match "{query}"',
    noPluginsInstalled:
      "No plugins installed. Browse the catalog, create a plugin, or run bb plugin install <source>.",
    localSource: "Local",
    bbOfficial: "BB Official",
    openPluginDetailsAria: "{name} plugin details",
    openCatalogDetailsAria: "Open {name} details",
    notRunning: "not running",
    disablePluginAria: "Disable {name}",
    enablePluginAria: "Enable {name}",
    builtInBadge: "Built in",
    newBadge: "New",
    installSingular: "install",
    installPlural: "installs",
    fullTrustWarning:
      "Plugins run as full-trust code with access to your computer. Only install from sources you trust.",
    rollbackNote:
      "Your plugin data is snapshotted first — if {toVersion} fails to start, bb restores {fromVersion} and its data automatically.",
    jobQueued: "Queued",
    jobInstalling: "Installing…",
    jobCancelling: "Cancelling…",
    cancellingInstallTooltip: "Cancelling the {name} install",
    queuedInstallTooltip:
      "Waiting for another install to finish. Click to cancel.",
    installingClickCancelTooltip: "Installing {name}. Click to cancel.",
    cancellingInstallAria: "Cancelling {name} install",
    cancelInstallingAria: "Cancel installing {name}",
    includedWithBb: "Included with BB",
    installedLabel: "Installed",
    installLabel: "Install",
    unavailableForVersion: "Unavailable for this version of BB.",
    installNamed: "Install {name}",
    namedInstalled: "{name} installed",
    installDialogNamedTitle: "Install {name}?",
    addPluginTitle: "Add plugin",
    addPluginDirectDesc: "Install from npm, a Git repository, or a local path.",
    installBundledDesc: "Install this plugin, bundled with BB.",
    installNpmDesc:
      "Install this {publisher} plugin from its listed npm package.",
    installRepoDesc:
      "Install this {publisher} plugin from its listed source repository.",
    pluginSourceAria: "Plugin source",
    resolvingSource: "Resolving the listed source…",
    sourceAccessDenied: "Source access denied. Check repository permissions.",
    sourceNotFound: "Source not found. Check the marketplace listing.",
    sourceUnavailable: "Source unavailable. Try again.",
    sourceInvalid: "Invalid source. Check the marketplace listing.",
    retry: "Retry",
    cancel: "Cancel",
    copyMarketplaceLink: "Copy marketplace link",
    marketplaceLinkCopied: "Marketplace link copied",
    failedToCopyMarketplaceLink: "Failed to copy marketplace link.",
    removeFromBb: "Remove from bb",
    uninstall: "Uninstall",
    removeLocalConfirmDesc:
      'Remove "{id}" from bb and delete its settings, secrets, stored files, and schedules? Its source files stay on disk. To move it to another directory, install the new path instead; that keeps its settings.',
    uninstallConfirmDesc:
      'Uninstall "{id}" and delete its managed files, settings, secrets, stored files, and schedules?',
    removePluginTitle: "Remove plugin from bb?",
    uninstallPluginTitle: "Uninstall plugin?",
    pluginRemovedToast: "Plugin removed from bb",
    pluginUninstalledToast: "Plugin uninstalled",
    pluginRemovalFailedToast: "Plugin removal failed",
    pluginUninstallFailedToast: "Plugin uninstall failed",
    couldntLoadPlugin: "Couldn't load plugin.",
    couldntLoadInstalledPlugin: "Couldn't load the installed plugin.",
    pluginNotFound: "Plugin not found.",
    sourceSection: "Source",
    openSource: "Open source",
    noEditorConfigured: "No editor configured",
    copied: "Copied",
    copyPath: "Copy path",
    failedToCopyPath: "Failed to copy path.",
    installFromSection: "Install from",
    updateBbToInstall: "Update bb to install this plugin",
    anotherPluginUsesId: "Another plugin uses this ID",
    viewInstalledPlugin: "View installed plugin",
    viewListing: "View listing",
    updatesWithBb: "Updates with bb",
    loadingEllipsis: "Loading…",
    installDateUnavailable: "Install date unavailable",
    edit: "Edit",
    includedDisableInstead: "Included with BB; disable this plugin instead.",
    settingsTooltip: "Settings",
    noPluginDescription: "This plugin does not describe itself.",
    detailsSection: "Details",
    deliveryLabel: "Delivery",
    versionLabel: "Version",
    installedByLabel: "Installed by",
    installedByAuto: "{source}, automatically",
    installedByYou: "You, from {source}",
    updateLabel: "Update",
    backgroundServices: "Background services",
    scheduledJobs: "Scheduled jobs",
  },
  "zh-CN": {
    plugins: "插件",
    browse: "浏览",
    installed: "已安装",
    browsePlugins: "浏览插件",
    installedPlugins: "已安装插件",
    createAPlugin: "创建插件",
    pluginFallback: "插件",
    pluginDetails: "插件详情",
    browseDescription:
      "探索适用于 bb 的插件。直接安装现成插件，或用一句话描述需求让智能体为你构建。",
    installedDescription:
      "当前 bb 主机上已安装的插件。可在此开启或停用插件、应用更新，或查看详细设置。",
    newPlugin: "新建插件",
    installFromSource: "从源码或地址安装",
    examplesGroup: "示例模板",
    capabilitiesGroup: "插件能力",
    heroAriaLabel: "使用 bb 插件可以构建的应用",
    heroHeadlineLead: "将 bb 打造成",
    heroComposingNoun: "你所需的任何工具",
    heroTablistLabel: "插件示例",
    heroFrameBadge: "插件",
    heroComposerPlaceholder: "描述你想构建的插件功能…",
    startFromExample: "从示例开始构建",
    exploreCapabilities: "探索插件扩展能力",
    pluginGuide: "插件开发指南",
    couldNotOpenPluginGuide: "无法打开插件开发指南",
    couldntRefreshPlugins: "刷新插件列表失败。",
    pluginSingular: "个插件",
    pluginPlural: "个插件",
    catalogUnavailable: "插件目录暂不可用。",
    shelfNotFound: "未找到该分类。",
    noPluginsMatchSearch: "没有匹配此搜索的插件。",
    searchUnavailable: "插件搜索暂不可用。",
    noPluginsMatchCategoryFilters: "没有符合当前分类筛选条件的插件。",
    loadingPlugins: "正在加载插件",
    viewAll: "查看全部",
    viewAllShelf: "查看全部 {shelf}",
    morePluginsShelf: "更多插件",
    searchInstalledPlugins: "搜索已安装插件",
    couldntLoadPlugins: "无法加载插件列表。",
    noPluginsMatchFilters: "没有符合当前筛选条件的插件。",
    noPluginsMatchQueryWithFilters:
      "在当前筛选条件下，没有匹配“{query}”的插件。",
    noPluginsMatchQuery: "没有匹配“{query}”的插件",
    noPluginsInstalled:
      "尚未安装任何插件。可浏览插件目录、创建新插件，或运行 bb plugin install <source>。",
    localSource: "本地",
    bbOfficial: "BB 官方",
    openPluginDetailsAria: "{name} 插件详情",
    openCatalogDetailsAria: "查看 {name} 详情",
    notRunning: "未运行",
    disablePluginAria: "停用 {name}",
    enablePluginAria: "启用 {name}",
    builtInBadge: "内置",
    newBadge: "新上架",
    installSingular: "次安装",
    installPlural: "次安装",
    fullTrustWarning:
      "插件以完全信任的代码在本地运行，可访问你的计算机。请仅从受信任的来源安装。",
    rollbackNote:
      "升级前会先创建插件数据快照 — 若 {toVersion} 启动失败，bb 会自动回滚至 {fromVersion} 及其数据。",
    jobQueued: "排队中",
    jobInstalling: "安装中…",
    jobCancelling: "取消中…",
    cancellingInstallTooltip: "正在取消安装 {name}",
    queuedInstallTooltip: "正在等待其他安装任务完成，点击可取消。",
    installingClickCancelTooltip: "正在安装 {name}，点击可取消。",
    cancellingInstallAria: "正在取消安装 {name}",
    cancelInstallingAria: "取消安装 {name}",
    includedWithBb: "随 BB 内置",
    installedLabel: "已安装",
    installLabel: "安装",
    unavailableForVersion: "当前 BB 版本不可用。",
    installNamed: "安装 {name}",
    namedInstalled: "{name} 已安装",
    installDialogNamedTitle: "安装 {name}？",
    addPluginTitle: "添加插件",
    addPluginDirectDesc: "从 npm、Git 仓库或本地路径安装插件。",
    installBundledDesc: "安装此随 BB 内置的插件。",
    installNpmDesc: "从列出的 npm 包安装此 {publisher} 插件。",
    installRepoDesc: "从列出的源码仓库安装此 {publisher} 插件。",
    pluginSourceAria: "插件来源",
    resolvingSource: "正在解析插件来源…",
    sourceAccessDenied: "无法访问来源，请检查仓库权限。",
    sourceNotFound: "未找到插件来源，请检查市场配置。",
    sourceUnavailable: "插件来源暂不可用，请重试。",
    sourceInvalid: "插件来源无效，请检查市场配置。",
    retry: "重试",
    cancel: "取消",
    copyMarketplaceLink: "复制插件市场链接",
    marketplaceLinkCopied: "已复制市场链接",
    failedToCopyMarketplaceLink: "复制市场链接失败。",
    removeFromBb: "从 bb 移除",
    uninstall: "卸载",
    removeLocalConfirmDesc:
      "确定要从 bb 移除“{id}”并删除其设置、密钥、存储文件和定时任务吗？磁盘上的源码文件将保留。如需迁移目录，请直接安装新路径以保留设置。",
    uninstallConfirmDesc:
      "确定要卸载“{id}”并删除其托管文件、设置、密钥、存储文件和定时任务吗？",
    removePluginTitle: "从 bb 移除插件？",
    uninstallPluginTitle: "卸载插件？",
    pluginRemovedToast: "已从 bb 移除插件",
    pluginUninstalledToast: "已卸载插件",
    pluginRemovalFailedToast: "移除插件失败",
    pluginUninstallFailedToast: "卸载插件失败",
    couldntLoadPlugin: "无法加载插件。",
    couldntLoadInstalledPlugin: "无法加载已安装的插件。",
    pluginNotFound: "未找到该插件。",
    sourceSection: "来源路径",
    openSource: "打开源码",
    noEditorConfigured: "未配置编辑器",
    copied: "已复制",
    copyPath: "复制路径",
    failedToCopyPath: "复制路径失败。",
    installFromSection: "安装来源",
    updateBbToInstall: "请更新 bb 以安装此插件",
    anotherPluginUsesId: "已有其他插件占用此 ID",
    viewInstalledPlugin: "查看已安装插件",
    viewListing: "查看市场详情",
    updatesWithBb: "随 bb 自动更新",
    loadingEllipsis: "加载中…",
    installDateUnavailable: "安装日期未知",
    edit: "编辑",
    includedDisableInstead: "随 BB 内置，若不使用可将其停用。",
    settingsTooltip: "设置",
    noPluginDescription: "此插件暂无描述。",
    detailsSection: "详细信息",
    deliveryLabel: "分发方式",
    versionLabel: "版本",
    installedByLabel: "安装方式",
    installedByAuto: "由 {source} 自动安装",
    installedByYou: "手动安装自 {source}",
    updateLabel: "更新",
    backgroundServices: "后台服务",
    scheduledJobs: "定时任务",
  },
  "zh-TW": {
    plugins: "外掛",
    browse: "瀏覽",
    installed: "已安裝",
    browsePlugins: "瀏覽外掛",
    installedPlugins: "已安裝外掛",
    createAPlugin: "建立外掛",
    pluginFallback: "外掛",
    pluginDetails: "外掛詳情",
    browseDescription:
      "探索適用於 bb 的外掛。直接安裝現成外掛，或用一句話描述需求讓代理為你打造。",
    installedDescription:
      "目前 bb 主機上已安裝的外掛。可在此啟用或停用外掛、套用更新，或檢視詳細設定。",
    newPlugin: "新增外掛",
    installFromSource: "從原始碼或網址安裝",
    examplesGroup: "範例範本",
    capabilitiesGroup: "外掛能力",
    heroAriaLabel: "使用 bb 外掛可以打造的功能",
    heroHeadlineLead: "將 bb 打造成",
    heroComposingNoun: "你所需的任何工具",
    heroTablistLabel: "外掛範例",
    heroFrameBadge: "外掛",
    heroComposerPlaceholder: "描述你想打造的外掛功能…",
    startFromExample: "從範例開始建立",
    exploreCapabilities: "探索外掛擴充能力",
    pluginGuide: "外掛開發指南",
    couldNotOpenPluginGuide: "無法開啟外掛開發指南",
    couldntRefreshPlugins: "重新整理外掛清單失敗。",
    pluginSingular: "個外掛",
    pluginPlural: "個外掛",
    catalogUnavailable: "外掛目錄目前無法使用。",
    shelfNotFound: "找不到此分類。",
    noPluginsMatchSearch: "沒有相符的外掛。",
    searchUnavailable: "外掛搜尋目前無法使用。",
    noPluginsMatchCategoryFilters: "沒有符合目前分類篩選條件的外掛。",
    loadingPlugins: "正在載入外掛",
    viewAll: "檢視全部",
    viewAllShelf: "檢視全部 {shelf}",
    morePluginsShelf: "更多外掛",
    searchInstalledPlugins: "搜尋已安裝外掛",
    couldntLoadPlugins: "無法載入外掛清單。",
    noPluginsMatchFilters: "沒有符合目前篩選條件的外掛。",
    noPluginsMatchQueryWithFilters:
      "在目前篩選條件下，沒有符合「{query}」的外掛。",
    noPluginsMatchQuery: "沒有符合「{query}」的外掛",
    noPluginsInstalled:
      "尚未安裝任何外掛。可瀏覽外掛目錄、建立新外掛，或執行 bb plugin install <source>。",
    localSource: "本機",
    bbOfficial: "BB 官方",
    openPluginDetailsAria: "{name} 外掛詳情",
    openCatalogDetailsAria: "檢視 {name} 詳情",
    notRunning: "未執行",
    disablePluginAria: "停用 {name}",
    enablePluginAria: "啟用 {name}",
    builtInBadge: "內建",
    newBadge: "新上架",
    installSingular: "次安裝",
    installPlural: "次安裝",
    fullTrustWarning:
      "外掛以完全信任的程式碼在本機執行，可存取你的電腦。請僅從受信任的來源安裝。",
    rollbackNote:
      "升級前會先建立外掛資料快照 — 若 {toVersion} 啟動失敗，bb 會自動還原至 {fromVersion} 及其資料。",
    jobQueued: "排隊中",
    jobInstalling: "安裝中…",
    jobCancelling: "取消中…",
    cancellingInstallTooltip: "正在取消安裝 {name}",
    queuedInstallTooltip: "正在等待其他安裝工作完成，點擊可取消。",
    installingClickCancelTooltip: "正在安裝 {name}，點擊可取消。",
    cancellingInstallAria: "正在取消安裝 {name}",
    cancelInstallingAria: "取消安裝 {name}",
    includedWithBb: "隨 BB 內建",
    installedLabel: "已安裝",
    installLabel: "安裝",
    unavailableForVersion: "目前 BB 版本無法使用。",
    installNamed: "安裝 {name}",
    namedInstalled: "{name} 已安裝",
    installDialogNamedTitle: "安裝 {name}？",
    addPluginTitle: "新增外掛",
    addPluginDirectDesc: "從 npm、Git 儲存庫或本機路徑安裝外掛。",
    installBundledDesc: "安裝此隨 BB 內建的外掛。",
    installNpmDesc: "從列出的 npm 套件安裝此 {publisher} 外掛。",
    installRepoDesc: "從列出的原始碼儲存庫安裝此 {publisher} 外掛。",
    pluginSourceAria: "外掛來源",
    resolvingSource: "正在解析外掛來源…",
    sourceAccessDenied: "無法存取來源，請檢查儲存庫權限。",
    sourceNotFound: "找不到外掛來源，請檢查市集設定。",
    sourceUnavailable: "外掛來源目前無法使用，請重試。",
    sourceInvalid: "外掛來源無效，請檢查市集設定。",
    retry: "重試",
    cancel: "取消",
    copyMarketplaceLink: "複製外掛市集連結",
    marketplaceLinkCopied: "已複製市集連結",
    failedToCopyMarketplaceLink: "複製市集連結失敗。",
    removeFromBb: "從 bb 移除",
    uninstall: "解除安裝",
    removeLocalConfirmDesc:
      "確定要從 bb 移除「{id}」並刪除其設定、密鑰、儲存檔案與排程嗎？磁碟上的原始碼檔案將保留。如需遷移目錄，請直接安裝新路徑以保留設定。",
    uninstallConfirmDesc:
      "確定要解除安裝「{id}」並刪除其託管檔案、設定、密鑰、儲存檔案與排程嗎？",
    removePluginTitle: "從 bb 移除外掛？",
    uninstallPluginTitle: "解除安裝外掛？",
    pluginRemovedToast: "已從 bb 移除外掛",
    pluginUninstalledToast: "已解除安裝外掛",
    pluginRemovalFailedToast: "移除外掛失敗",
    pluginUninstallFailedToast: "解除安裝外掛失敗",
    couldntLoadPlugin: "無法載入外掛。",
    couldntLoadInstalledPlugin: "無法載入已安裝的外掛。",
    pluginNotFound: "找不到此外掛。",
    sourceSection: "來源路徑",
    openSource: "開啟原始碼",
    noEditorConfigured: "未設定編輯器",
    copied: "已複製",
    copyPath: "複製路徑",
    failedToCopyPath: "複製路徑失敗。",
    installFromSection: "安裝來源",
    updateBbToInstall: "請更新 bb 以安裝此外掛",
    anotherPluginUsesId: "已有其他外掛使用此 ID",
    viewInstalledPlugin: "檢視已安裝外掛",
    viewListing: "檢視市集詳情",
    updatesWithBb: "隨 bb 自動更新",
    loadingEllipsis: "載入中…",
    installDateUnavailable: "安裝日期未知",
    edit: "編輯",
    includedDisableInstead: "隨 BB 內建，若不使用可將其停用。",
    settingsTooltip: "設定",
    noPluginDescription: "此外掛尚無描述。",
    detailsSection: "詳細資訊",
    deliveryLabel: "發佈方式",
    versionLabel: "版本",
    installedByLabel: "安裝方式",
    installedByAuto: "由 {source} 自動安裝",
    installedByYou: "手動安裝自 {source}",
    updateLabel: "更新",
    backgroundServices: "背景服務",
    scheduledJobs: "排程工作",
  },
});

const CATEGORY_TRANSLATIONS: Record<
  string,
  Record<"zh-CN" | "zh-TW", { label: string; description?: string }>
> = {
  "bb-official": {
    "zh-CN": { label: "BB 官方" },
    "zh-TW": { label: "BB 官方" },
  },
  "new-and-notable": {
    "zh-CN": { label: "最新精选" },
    "zh-TW": { label: "最新精選" },
  },
  "themes-and-appearance": {
    "zh-CN": {
      label: "主题与外观",
      description: "个性化定制 bb 的视觉主题与界面体验。",
    },
    "zh-TW": {
      label: "主題與外觀",
      description: "個人化自訂 bb 的視覺主題與介面體驗。",
    },
  },
  "thread-management": {
    "zh-CN": {
      label: "会话管理",
      description: "查找、标识、整理或归档会话。",
    },
    "zh-TW": {
      label: "對話管理",
      description: "尋找、標示、整理或封存對話。",
    },
  },
  "thread-content": {
    "zh-CN": {
      label: "会话内容",
      description: "扩展会话内的信息展示与交互操作。",
    },
    "zh-TW": {
      label: "對話內容",
      description: "擴充對話內的資訊呈現與互動操作。",
    },
  },
  "memory-and-context": {
    "zh-CN": {
      label: "记忆与上下文",
      description: "管理智能体可持续访问的知识库与常驻上下文。",
    },
    "zh-TW": {
      label: "記憶與上下文",
      description: "管理代理可持續存取的知識庫與常駐上下文。",
    },
  },
  security: {
    "zh-CN": {
      label: "安全防护",
      description: "保护凭据安全或拦截高风险代码。",
    },
    "zh-TW": {
      label: "安全防護",
      description: "保護憑證安全或攔截高風險程式碼。",
    },
  },
  "agents-and-providers": {
    "zh-CN": {
      label: "智能体与服务商",
      description: "添加、选择、配置或编排驱动会话的智能体。",
    },
    "zh-TW": {
      label: "代理與服務商",
      description: "新增、選擇、設定或編排驅動對話的代理。",
    },
  },
  environments: {
    "zh-CN": {
      label: "运行环境",
      description: "创建和管理会话运行的工作环境。",
    },
    "zh-TW": {
      label: "執行環境",
      description: "建立與管理對話執行的工作環境。",
    },
  },
  "token-usage-and-limits": {
    "zh-CN": {
      label: "用量与额度",
      description: "监控和管理 Token、上下文窗口及服务商配额。",
    },
    "zh-TW": {
      label: "用量與額度",
      description: "監控與管理 Token、上下文視窗及服務商配額。",
    },
  },
  notifications: {
    "zh-CN": {
      label: "消息通知",
      description: "及时获知任务完成、失败或需要介入的状态。",
    },
    "zh-TW": {
      label: "訊息通知",
      description: "即時獲知工作完成、失敗或需要介入的狀態。",
    },
  },
  "code-and-reviews": {
    "zh-CN": {
      label: "代码与评审",
      description: "围绕代码仓库、构建、变更、PR、Issue 与代码评审协作。",
    },
    "zh-TW": {
      label: "程式碼與審查",
      description: "圍繞儲存庫、建置、變更、PR、Issue 與程式碼審查協作。",
    },
  },
  "file-viewers-and-editors": {
    "zh-CN": {
      label: "文件预览与编辑",
      description: "浏览、打开、预览或编辑各类文件与文档库。",
    },
    "zh-TW": {
      label: "檔案預覽與編輯",
      description: "瀏覽、開啟、預覽或編輯各類檔案與文件庫。",
    },
  },
  "cloud-and-remote": {
    "zh-CN": {
      label: "云端与远程环境",
      description: "创建和管理本地或云端运行环境。",
    },
    "zh-TW": {
      label: "雲端與遠端環境",
      description: "建立與管理本機或雲端執行環境。",
    },
  },
  "command-line": {
    "zh-CN": {
      label: "命令行工具",
      description: "在 bb 中无缝使用终端与命令行程序。",
    },
    "zh-TW": {
      label: "命令列工具",
      description: "在 bb 中無縫使用終端機與命令列程式。",
    },
  },
  utilities: {
    "zh-CN": {
      label: "实用工具",
      description: "查看或控制运行 bb 的设备状态。",
    },
    "zh-TW": {
      label: "實用工具",
      description: "檢視或控制執行 bb 的裝置狀態。",
    },
  },
  "plugin-development": {
    "zh-CN": {
      label: "插件开发",
      description: "检查、构建和调试 bb 及其插件扩展点。",
    },
    "zh-TW": {
      label: "外掛開發",
      description: "檢查、建置與除錯 bb 及其外掛擴充點。",
    },
  },
  "tasks-and-workflows": {
    "zh-CN": {
      label: "任务与工作流",
      description: "规划、追踪、分发、定时或自动化执行工作。",
    },
    "zh-TW": {
      label: "工作與工作流",
      description: "規劃、追蹤、分派、排程或自動化執行工作。",
    },
  },
};

export function localizePluginShelfOrCategory(
  id: string | undefined,
  fallbackLabel: string,
  fallbackDescription?: string,
  locale: SharedUiLocale = getDocumentLocale(),
): { label: string; description?: string } {
  if (locale === "en" || id === undefined) {
    return { label: fallbackLabel, description: fallbackDescription };
  }
  const normalizedId = id.replace(/^(collection|category):/u, "");
  const entry = CATEGORY_TRANSLATIONS[normalizedId]?.[locale];
  if (entry === undefined) {
    return { label: fallbackLabel, description: fallbackDescription };
  }
  return {
    label: entry.label,
    description: entry.description ?? fallbackDescription,
  };
}

const ARCHETYPE_TRANSLATIONS: Record<
  string,
  Record<"zh-CN" | "zh-TW", { noun: string; title: string; hook: string }>
> = {
  "kanban-board": {
    "zh-CN": {
      noun: "看板面板",
      title: "看板面板",
      hook: "智能体在推进任务时自动在看板列之间流转卡片。",
    },
    "zh-TW": {
      noun: "看板面板",
      title: "看板面板",
      hook: "代理在推進工作時自動在看板欄位間流轉卡片。",
    },
  },
  "live-dashboard": {
    "zh-CN": {
      noun: "实时数据看板",
      title: "实时数据看板",
      hook: "把团队每天关注的核心指标直接呈现在 bb 首页。",
    },
    "zh-TW": {
      noun: "即時數據儀表板",
      title: "即時數據儀表板",
      hook: "把團隊每天關注的核心指標直接呈現在 bb 首頁。",
    },
  },
  "chief-of-staff": {
    "zh-CN": {
      noun: "专属幕僚长",
      title: "专属幕僚长",
      hook: "托管待办列表，仅在需要你拍板的关键节点向你汇报。",
    },
    "zh-TW": {
      noun: "專屬幕僚長",
      title: "專屬幕僚長",
      hook: "託管待辦清單，僅在需要你拍板的關鍵節點向你簡報。",
    },
  },
  "video-editor": {
    "zh-CN": {
      noun: "智能剪辑台",
      title: "智能剪辑台",
      hook: "拖入原始素材片段，让智能体自动剪出精修初稿。",
    },
    "zh-TW": {
      noun: "智慧剪輯台",
      title: "智慧剪輯台",
      hook: "拖入原始素材片段，讓代理自動剪出精修初稿。",
    },
  },
  "prototyping-lab": {
    "zh-CN": {
      noun: "原型实验室",
      title: "原型实验室",
      hook: "用自然语言描述产品流程，并排对比多个可交互原型。",
    },
    "zh-TW": {
      noun: "原型實驗室",
      title: "原型實驗室",
      hook: "用自然語言描述產品流程，並排對比多個可互動原型。",
    },
  },
  "support-inbox": {
    "zh-CN": {
      noun: "工单收件箱",
      title: "工单收件箱",
      hook: "无需离开 bb，直接将用户反馈分流并转化为修复会话。",
    },
    "zh-TW": {
      noun: "客服收件匣",
      title: "客服收件匣",
      hook: "無需離開 bb，直接將使用者回報分流並轉化為修復對話。",
    },
  },
};

const UTILITY_TRANSLATIONS: Record<
  string,
  Record<"zh-CN" | "zh-TW", { label: string; brief: string }>
> = {
  panel: {
    "zh-CN": {
      label: "侧栏面板",
      brief: "添加导航面板，列出常用提示词并点击一键插入输入框",
    },
    "zh-TW": {
      label: "側欄面板",
      brief: "新增導覽面板，列出常用提示詞並點擊一鍵插入輸入框",
    },
  },
  "homepage-section": {
    "zh-CN": {
      label: "首页模块",
      brief: "在首页展示昨日已合并的 PR 及我的待评审队列",
    },
    "zh-TW": {
      label: "首頁模組",
      brief: "在首頁顯示昨日已合併的 PR 及我的待審查佇列",
    },
  },
  "file-opener": {
    "zh-CN": {
      label: "文件打开器",
      brief: "将 CSV 文件渲染为支持排序和筛选的交互表格",
    },
    "zh-TW": {
      label: "檔案開啟器",
      brief: "將 CSV 檔案渲染為支援排序與篩選的互動表格",
    },
  },
  "cli-command": {
    "zh-CN": {
      label: "CLI 命令",
      brief: "新增 bb CLI 命令，将当前分支部署至预发环境并汇报状态",
    },
    "zh-TW": {
      label: "CLI 命令",
      brief: "新增 bb CLI 命令，將目前分支部署至測試環境並回報狀態",
    },
  },
  "background-service": {
    "zh-CN": {
      label: "后台服务",
      brief: "运行后台服务，在会话失败时自动发送通知到 Slack Webhook",
    },
    "zh-TW": {
      label: "背景服務",
      brief: "執行背景服務，在對話失敗時自動傳送通知至 Slack Webhook",
    },
  },
  "prompt-mentions": {
    "zh-CN": {
      label: "@提及数据源",
      brief: "将 Linear Issue 接入输入框，支持通过 @ 搜索引用",
    },
    "zh-TW": {
      label: "@提及資料源",
      brief: "將 Linear Issue 接入輸入框，支援透過 @ 搜尋引用",
    },
  },
};

export function getLocalizedBrowseArchetypes(
  locale: SharedUiLocale = getDocumentLocale(),
) {
  if (locale === "en") return BROWSE_ARCHETYPES;
  return BROWSE_ARCHETYPES.map((archetype) => {
    const translated = ARCHETYPE_TRANSLATIONS[archetype.id]?.[locale];
    return translated === undefined
      ? archetype
      : { ...archetype, ...translated };
  });
}

export function getLocalizedUtilityExamples(
  locale: SharedUiLocale = getDocumentLocale(),
) {
  if (locale === "en") return UTILITY_EXAMPLES;
  return UTILITY_EXAMPLES.map((example) => {
    const translated = UTILITY_TRANSLATIONS[example.id]?.[locale];
    return translated === undefined
      ? example
      : {
          ...example,
          label: translated.label,
          displayBrief: translated.brief,
        };
  });
}

export function getLocalizedPluginCreateTemplates(
  locale: SharedUiLocale = getDocumentLocale(),
) {
  const archetypes = getLocalizedBrowseArchetypes(locale);
  const examples = archetypes.map((example) => ({
    label: example.title,
    icon: example.icon,
    description: example.hook,
    prompt: briefPrompt(example),
  }));
  const utilities = UTILITY_EXAMPLES.map((example) => {
    const translated =
      locale === "en" ? undefined : UTILITY_TRANSLATIONS[example.id]?.[locale];
    return {
      label: translated?.label ?? example.label,
      icon: example.icon,
      description: translated?.brief ?? example.brief,
      prompt: briefPrompt(example),
    };
  });
  return {
    examples,
    groups: [
      {
        label: pluginsI18n.translate(locale, "examplesGroup"),
        templates: examples,
      },
      {
        label: pluginsI18n.translate(locale, "capabilitiesGroup"),
        templates: utilities,
      },
    ],
  };
}
