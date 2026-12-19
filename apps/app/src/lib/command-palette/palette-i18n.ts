import type { AppCommandId } from "@bb/domain";
import { createAppI18n } from "@/lib/i18n/create-namespace";
import { appI18next } from "@/lib/i18n/i18next";
import type { PaletteActionBucket } from "./palette-action";

export const commandPaletteI18n = createAppI18n("command-palette", {
  en: {
    quickPalette: "Quick palette",
    searchCommandsLabel: "Search commands",
    searchCommandsDesc: "Use Escape to close the command palette.",
    searchCommandsPlaceholder: "Search commands…",
    loadingCommands: "Loading commands",
    commandsListLabel: "Commands",
    noMatchingCommands: "No matching commands",
    opensSearchView: "Opens a search view",
    switchToServer: "Switch to {name}",
    serversGroup: "Servers",
    settingsActionTitle: "{label} settings",
    settingsGroup: "Settings",
    pluginSettingsGroup: "Plugin settings",
    pluginPagesGroup: "Plugin pages",
    bucketThreads: "Threads",
    bucketActions: "Actions",
    bucketSettings: "Settings",
    bucketPlugins: "Plugins",
    searchThreadsLabel: "Search threads",
    searchThreadsPlaceholder: "Search title, project, or message…",
    threadsModeLabel: "Threads",
    returnToCommands: "Return to commands",
    loadingThreads: "Loading threads",
    searchingThreads: "Searching threads",
    couldNotLoadThreads: "Couldn’t load threads",
    typeAtLeast2Chars: "Type at least 2 characters",
    noMatchingThreads: "No matching threads",
    threadSearchDescSplit:
      "Use {modifier}+Enter to open in split. Use Escape to return to commands.",
    threadSearchDescSimple: "Use Escape to return to commands.",
    showMoreArchivedThreads: "Show more archived threads",
    showMoreThreads: "Show more threads",
    showMore: "Show more",
    openInSplit: "Open in split",
    filterAndSort: "Filter and sort",
    filterAndSortAria: "Filter and sort: {filter}, {sort}{direction}",
    filter: "Filter",
    sortBy: "Sort by",
    relevance: "Relevance",
    updatedAt: "Updated at",
    createdAt: "Created at",
    ascending: "ascending",
    descending: "descending",
    sortOptionAria: "{label}, {direction}. Sort {nextDirection}",
    directionSuffix: ", {direction}",
    openThreadN: "Open thread {index}",
    focusPaneN: "Focus chat pane {index}",
    chooseAnswerN: "Choose answer {index}",
    openThreadNDesc: "Open visible sidebar thread {index}.",
    focusPaneNDesc: "Focus chat pane {index} in reading order.",
    chooseAnswerNDesc: "Choose visible answer {index} when bb asks a question.",
  },
  "zh-CN": {
    quickPalette: "快捷命令面板",
    searchCommandsLabel: "搜索命令",
    searchCommandsDesc: "按 Escape 关闭命令面板。",
    searchCommandsPlaceholder: "搜索命令…",
    loadingCommands: "正在加载命令",
    commandsListLabel: "命令列表",
    noMatchingCommands: "没有匹配的命令",
    opensSearchView: "打开搜索视图",
    switchToServer: "切换到 {name}",
    serversGroup: "服务器",
    settingsActionTitle: "{label}设置",
    settingsGroup: "设置",
    pluginSettingsGroup: "插件设置",
    pluginPagesGroup: "插件页面",
    bucketThreads: "会话",
    bucketActions: "操作",
    bucketSettings: "设置",
    bucketPlugins: "插件",
    searchThreadsLabel: "搜索会话",
    searchThreadsPlaceholder: "搜索标题、项目或消息内容…",
    threadsModeLabel: "会话",
    returnToCommands: "返回命令列表",
    loadingThreads: "正在加载会话",
    searchingThreads: "正在搜索会话",
    couldNotLoadThreads: "无法加载会话",
    typeAtLeast2Chars: "请至少输入 2 个字符",
    noMatchingThreads: "没有匹配的会话",
    threadSearchDescSplit:
      "按 {modifier}+Enter 分屏打开，按 Escape 返回命令列表。",
    threadSearchDescSimple: "按 Escape 返回命令列表。",
    showMoreArchivedThreads: "显示更多已归档会话",
    showMoreThreads: "显示更多会话",
    showMore: "显示更多",
    openInSplit: "分屏打开",
    filterAndSort: "筛选与排序",
    filterAndSortAria: "筛选与排序：{filter}，{sort}{direction}",
    filter: "筛选",
    sortBy: "排序方式",
    relevance: "相关度",
    updatedAt: "更新时间",
    createdAt: "创建时间",
    ascending: "升序",
    descending: "降序",
    sortOptionAria: "{label}，{direction}。切换为{nextDirection}",
    directionSuffix: "，{direction}",
    openThreadN: "打开第 {index} 个会话",
    focusPaneN: "聚焦第 {index} 个会话窗格",
    chooseAnswerN: "选择第 {index} 个选项",
    openThreadNDesc: "打开侧边栏中第 {index} 个可见会话。",
    focusPaneNDesc: "按阅读顺序聚焦第 {index} 个会话窗格。",
    chooseAnswerNDesc: "当 bb 提问时选择第 {index} 个可见选项。",
  },
  "zh-TW": {
    quickPalette: "快捷命令面板",
    searchCommandsLabel: "搜尋命令",
    searchCommandsDesc: "按 Escape 關閉命令面板。",
    searchCommandsPlaceholder: "搜尋命令…",
    loadingCommands: "正在載入命令",
    commandsListLabel: "命令清單",
    noMatchingCommands: "沒有符合的命令",
    opensSearchView: "開啟搜尋檢視",
    switchToServer: "切換至 {name}",
    serversGroup: "伺服器",
    settingsActionTitle: "{label}設定",
    settingsGroup: "設定",
    pluginSettingsGroup: "外掛設定",
    pluginPagesGroup: "外掛頁面",
    bucketThreads: "對話",
    bucketActions: "操作",
    bucketSettings: "設定",
    bucketPlugins: "外掛",
    searchThreadsLabel: "搜尋對話",
    searchThreadsPlaceholder: "搜尋標題、專案或訊息內容…",
    threadsModeLabel: "對話",
    returnToCommands: "返回命令清單",
    loadingThreads: "正在載入對話",
    searchingThreads: "正在搜尋對話",
    couldNotLoadThreads: "無法載入對話",
    typeAtLeast2Chars: "請至少輸入 2 個字元",
    noMatchingThreads: "沒有符合的對話",
    threadSearchDescSplit:
      "按 {modifier}+Enter 分割畫面開啟，按 Escape 返回命令清單。",
    threadSearchDescSimple: "按 Escape 返回命令清單。",
    showMoreArchivedThreads: "顯示更多已封存對話",
    showMoreThreads: "顯示更多對話",
    showMore: "顯示更多",
    openInSplit: "分割畫面開啟",
    filterAndSort: "篩選與排序",
    filterAndSortAria: "篩選與排序：{filter}，{sort}{direction}",
    filter: "篩選",
    sortBy: "排序方式",
    relevance: "相關性",
    updatedAt: "更新時間",
    createdAt: "建立時間",
    ascending: "升冪",
    descending: "降冪",
    sortOptionAria: "{label}，{direction}。切換為{nextDirection}",
    directionSuffix: "，{direction}",
    openThreadN: "開啟第 {index} 個對話",
    focusPaneN: "聚焦第 {index} 個對話窗格",
    chooseAnswerN: "選擇第 {index} 個選項",
    openThreadNDesc: "開啟側邊欄中第 {index} 個可見對話。",
    focusPaneNDesc: "依閱讀順序聚焦第 {index} 個對話窗格。",
    chooseAnswerNDesc: "當 bb 提問時選擇第 {index} 個可見選項。",
  },
});

export function localizePaletteBucket(
  bucket: PaletteActionBucket,
  locale: string,
): string {
  switch (bucket) {
    case "Threads":
      return commandPaletteI18n.translate(locale, "bucketThreads");
    case "Actions":
      return commandPaletteI18n.translate(locale, "bucketActions");
    case "Settings":
      return commandPaletteI18n.translate(locale, "bucketSettings");
    case "Plugins":
      return commandPaletteI18n.translate(locale, "bucketPlugins");
  }
}

const GROUP_TRANSLATIONS: Record<string, { "zh-CN": string; "zh-TW": string }> =
  {
    Threads: { "zh-CN": "会话", "zh-TW": "對話" },
    "Window and layout": { "zh-CN": "窗口与布局", "zh-TW": "視窗與版面配置" },
    "Files and terminal": { "zh-CN": "文件与终端", "zh-TW": "檔案與終端機" },
    "Composer and models": { "zh-CN": "输入框与模型", "zh-TW": "輸入框與模型" },
    Browser: { "zh-CN": "浏览器", "zh-TW": "瀏覽器" },
    Questions: { "zh-CN": "提问", "zh-TW": "提問" },
  };

const COMMAND_LABEL_TRANSLATIONS: Partial<
  Record<AppCommandId, { "zh-CN": string; "zh-TW": string }>
> = {
  "thread.new": { "zh-CN": "新建会话", "zh-TW": "新增對話" },
  "thread.search": { "zh-CN": "搜索会话", "zh-TW": "搜尋對話" },
  "thread.rename": { "zh-CN": "重命名会话", "zh-TW": "重新命名對話" },
  "thread.archive": { "zh-CN": "归档会话", "zh-TW": "封存對話" },
  "thread.markRead": {
    "zh-CN": "标记会话已读或未读",
    "zh-TW": "標記對話已讀或未讀",
  },
  "thread.pin": {
    "zh-CN": "置顶或取消置顶会话",
    "zh-TW": "釘選或取消釘選對話",
  },
  "thread.previous": { "zh-CN": "上一个会话", "zh-TW": "上一個對話" },
  "thread.next": { "zh-CN": "下一个会话", "zh-TW": "下一個對話" },
  "palette.open": { "zh-CN": "打开快捷命令面板", "zh-TW": "開啟快捷命令面板" },
  "window.new": { "zh-CN": "新建窗口", "zh-TW": "新增視窗" },
  "window.find": { "zh-CN": "在窗口中查找", "zh-TW": "在視窗中尋找" },
  "window.reload": { "zh-CN": "重新加载窗口", "zh-TW": "重新載入視窗" },
  "window.forceReload": {
    "zh-CN": "强制重新加载窗口",
    "zh-TW": "強制重新載入視窗",
  },
  "history.back": { "zh-CN": "后退", "zh-TW": "返回上一頁" },
  "history.forward": { "zh-CN": "前进", "zh-TW": "前往下一頁" },
  "app.back": { "zh-CN": "返回应用", "zh-TW": "返回應用程式" },
  "settings.open": { "zh-CN": "打开设置", "zh-TW": "開啟設定" },
  "settings.openServers": {
    "zh-CN": "打开服务器设置",
    "zh-TW": "開啟伺服器設定",
  },
  "settings.search": { "zh-CN": "搜索设置", "zh-TW": "搜尋設定" },
  "sidebar.toggle": { "zh-CN": "切换侧边栏", "zh-TW": "切換側邊欄" },
  "panel.previousTab": {
    "zh-CN": "上一个面板标签页",
    "zh-TW": "上一個面板分頁",
  },
  "panel.nextTab": { "zh-CN": "下一个面板标签页", "zh-TW": "下一個面板分頁" },
  "panel.previousNewTabItem": {
    "zh-CN": "新标签页上一项",
    "zh-TW": "新分頁上一個項目",
  },
  "panel.nextNewTabItem": {
    "zh-CN": "新标签页下一项",
    "zh-TW": "新分頁下一個項目",
  },
  "panel.newTab": { "zh-CN": "新建面板标签页", "zh-TW": "新增面板分頁" },
  "panel.reopenClosedTab": {
    "zh-CN": "重新打开已关闭的面板标签页",
    "zh-TW": "重新開啟已關閉的面板分頁",
  },
  "panel.close": { "zh-CN": "关闭面板标签页", "zh-TW": "關閉面板分頁" },
  "panel.toggle": { "zh-CN": "切换右侧面板", "zh-TW": "切換右側面板" },
  "panel.fullScreen.toggle": {
    "zh-CN": "切换右侧面板全屏",
    "zh-TW": "切換右側面板全螢幕",
  },
  "pane.focus.left": {
    "zh-CN": "聚焦左侧会话窗格",
    "zh-TW": "聚焦左側對話窗格",
  },
  "pane.focus.right": {
    "zh-CN": "聚焦右侧会话窗格",
    "zh-TW": "聚焦右側對話窗格",
  },
  "pane.focus.up": { "zh-CN": "聚焦上方会话窗格", "zh-TW": "聚焦上方對話窗格" },
  "pane.focus.down": {
    "zh-CN": "聚焦下方会话窗格",
    "zh-TW": "聚焦下方對話窗格",
  },
  "pane.focus.previous": {
    "zh-CN": "聚焦上一个会话窗格",
    "zh-TW": "聚焦上一個對話窗格",
  },
  "pane.focus.next": {
    "zh-CN": "聚焦下一个会话窗格",
    "zh-TW": "聚焦下一個對話窗格",
  },
  "pane.maximize.toggle": {
    "zh-CN": "最大化或还原当前会话窗格",
    "zh-TW": "最大化或還原目前對話窗格",
  },
  "pane.close": { "zh-CN": "关闭当前会话窗格", "zh-TW": "關閉目前對話窗格" },
  "logs.openServerDaemon": {
    "zh-CN": "打开本地日志",
    "zh-TW": "開啟本機日誌",
  },
  "dataDirectory.open": {
    "zh-CN": "打开数据目录",
    "zh-TW": "開啟資料目錄",
  },
  "notifications.open": {
    "zh-CN": "显示全部通知",
    "zh-TW": "顯示所有通知",
  },
  "plugins.enterSafeMode": {
    "zh-CN": "开启插件安全模式",
    "zh-TW": "開啟外掛安全模式",
  },
  "plugins.exitSafeMode": {
    "zh-CN": "关闭插件安全模式",
    "zh-TW": "關閉外掛安全模式",
  },
  "plugins.pruneCache": {
    "zh-CN": "清理插件缓存",
    "zh-TW": "清理外掛快取",
  },
  "file.quickOpen": { "zh-CN": "快速打开文件", "zh-TW": "快速開啟檔案" },
  "terminal.open": { "zh-CN": "打开终端", "zh-TW": "開啟終端機" },
  "terminal.find": { "zh-CN": "在终端中查找", "zh-TW": "在終端機中尋找" },
  "workspace.openPreferred": {
    "zh-CN": "在首选应用中打开",
    "zh-TW": "在偏好應用程式中開啟",
  },
  "composer.focus": { "zh-CN": "聚焦输入框", "zh-TW": "聚焦輸入框" },
  "modelPicker.toggle": {
    "zh-CN": "切换模型选择器",
    "zh-TW": "切換模型選擇器",
  },
  "modelPicker.cycleModel": {
    "zh-CN": "切换到下一个模型",
    "zh-TW": "切換至下一個模型",
  },
  "modelPicker.cycleModelBackward": {
    "zh-CN": "切换到上一个模型",
    "zh-TW": "切換至上一個模型",
  },
  "modelPicker.cycleProvider": {
    "zh-CN": "切换到下一个提供商",
    "zh-TW": "切換至下一個供應商",
  },
  "modelPicker.cycleProviderBackward": {
    "zh-CN": "切换到上一个提供商",
    "zh-TW": "切換至上一個供應商",
  },
  "modelPicker.cycleReasoning": {
    "zh-CN": "提高推理强度",
    "zh-TW": "提高推理強度",
  },
  "modelPicker.cycleReasoningBackward": {
    "zh-CN": "降低推理强度",
    "zh-TW": "降低推理強度",
  },
  "browser.focusLocation": {
    "zh-CN": "聚焦地址栏",
    "zh-TW": "聚焦網址列",
  },
  "browser.reload": { "zh-CN": "刷新页面", "zh-TW": "重新整理頁面" },
  "browser.find": { "zh-CN": "在页面中查找", "zh-TW": "在頁面中尋找" },
  "question.submit": {
    "zh-CN": "提交回答或进入下一题",
    "zh-TW": "送出回答或前往下一題",
  },
  "question.previous": { "zh-CN": "上一题", "zh-TW": "上一題" },
  "question.next": { "zh-CN": "下一题", "zh-TW": "下一題" },
  "question.cancel": { "zh-CN": "取消提问", "zh-TW": "取消提問" },
};

const COMMAND_DESCRIPTION_TRANSLATIONS: Partial<
  Record<AppCommandId, { "zh-CN": string; "zh-TW": string }>
> = {
  "thread.new": {
    "zh-CN": "在当前项目中开始一个新会话。",
    "zh-TW": "在目前專案中開始一個新對話。",
  },
  "thread.search": {
    "zh-CN": "在快捷面板中搜索会话。",
    "zh-TW": "在快捷面板中搜尋對話。",
  },
  "thread.rename": {
    "zh-CN": "重命名当前聚焦的会话。",
    "zh-TW": "重新命名目前聚焦的對話。",
  },
  "thread.archive": {
    "zh-CN": "归档当前聚焦的会话。",
    "zh-TW": "封存目前聚焦的對話。",
  },
  "thread.markRead": {
    "zh-CN": "将当前聚焦的会话标记为已读或未读。",
    "zh-TW": "將目前聚焦的對話標記為已讀或未讀。",
  },
  "thread.pin": {
    "zh-CN": "置顶或取消置顶当前聚焦的会话。",
    "zh-TW": "釘選或取消釘選目前聚焦的對話。",
  },
  "thread.previous": {
    "zh-CN": "打开侧边栏中上一个可见会话。",
    "zh-TW": "開啟側邊欄中上一個可見對話。",
  },
  "thread.next": {
    "zh-CN": "打开侧边栏中下一个可见会话。",
    "zh-TW": "開啟側邊欄中下一個可見對話。",
  },
  "palette.open": {
    "zh-CN": "使用键盘搜索并运行 bb 命令。",
    "zh-TW": "使用鍵盤搜尋並執行 bb 命令。",
  },
  "window.new": {
    "zh-CN": "打开一个新的 bb 桌面窗口。",
    "zh-TW": "開啟另一個 bb 桌面視窗。",
  },
  "window.find": {
    "zh-CN": "搜索当前 bb 桌面窗口中显示的文本。",
    "zh-TW": "搜尋目前 bb 桌面視窗中顯示的文字。",
  },
  "window.reload": {
    "zh-CN": "重新加载当前 bb 桌面窗口。",
    "zh-TW": "重新載入目前 bb 桌面視窗。",
  },
  "window.forceReload": {
    "zh-CN": "绕过缓存并重新加载当前 bb 桌面窗口。",
    "zh-TW": "略過快取並重新載入目前 bb 桌面視窗。",
  },
  "history.back": {
    "zh-CN": "在当前窗口的历史记录中后退。",
    "zh-TW": "在此視窗的瀏覽記錄中返回上一頁。",
  },
  "history.forward": {
    "zh-CN": "在当前窗口的历史记录中前进。",
    "zh-TW": "在此視窗的瀏覽記錄中前往下一頁。",
  },
  "app.back": {
    "zh-CN": "从设置、插件、技能或自带侧边栏的插件页面返回主界面。",
    "zh-TW": "從設定、外掛、技能或擁有獨立側邊欄的外掛頁面返回主畫面。",
  },
  "settings.open": {
    "zh-CN": "打开 bb 设置。",
    "zh-TW": "開啟 bb 設定。",
  },
  "settings.openServers": {
    "zh-CN": "打开设置以添加或管理 bb 服务器。",
    "zh-TW": "開啟設定以新增或管理 bb 伺服器。",
  },
  "settings.search": {
    "zh-CN": "聚焦设置页面上的搜索输入框。",
    "zh-TW": "聚焦設定頁面上的搜尋輸入框。",
  },
  "sidebar.toggle": {
    "zh-CN": "显示或隐藏应用侧边栏。",
    "zh-TW": "顯示或隱藏應用程式側邊欄。",
  },
  "panel.previousTab": {
    "zh-CN": "选择右侧面板中上一个可见标签页（跨分屏循环切换）。",
    "zh-TW": "選取右側面板中上一個可見分頁（跨分割畫面循環切換）。",
  },
  "panel.nextTab": {
    "zh-CN": "选择右侧面板中下一个可见标签页（跨分屏循环切换）。",
    "zh-TW": "選取右側面板中下一個可見分頁（跨分割畫面循環切換）。",
  },
  "panel.previousNewTabItem": {
    "zh-CN": "在当前新标签页中聚焦上一个搜索项、操作或最近打开项。",
    "zh-TW": "在目前新分頁中聚焦上一個搜尋項目、操作或最近開啟項目。",
  },
  "panel.nextNewTabItem": {
    "zh-CN": "在当前新标签页中聚焦下一个搜索项、操作或最近打开项。",
    "zh-TW": "在目前新分頁中聚焦下一個搜尋項目、操作或最近開啟項目。",
  },
  "panel.newTab": {
    "zh-CN": "在右侧辅助面板中打开新标签页。",
    "zh-TW": "在右側輔助面板中開啟新分頁。",
  },
  "panel.reopenClosedTab": {
    "zh-CN": "重新打开右侧辅助面板中最近关闭的标签页。",
    "zh-TW": "重新開啟右側輔助面板中最近關閉的分頁。",
  },
  "panel.close": {
    "zh-CN": "关闭当前活动的面板标签页或终端。",
    "zh-TW": "關閉目前作用中的面板分頁或終端機。",
  },
  "panel.toggle": {
    "zh-CN": "显示或隐藏右侧辅助面板。",
    "zh-TW": "顯示或隱藏右側輔助面板。",
  },
  "panel.fullScreen.toggle": {
    "zh-CN": "将右侧面板全屏展开覆盖会话区，或恢复会话布局。",
    "zh-TW": "將右側面板全螢幕展開覆蓋對話區，或還原對話版面配置。",
  },
  "pane.focus.left": {
    "zh-CN": "聚焦当前窗格左侧的会话窗格。",
    "zh-TW": "聚焦目前窗格左側的對話窗格。",
  },
  "pane.focus.right": {
    "zh-CN": "聚焦当前窗格右侧的会话窗格。",
    "zh-TW": "聚焦目前窗格右側的對話窗格。",
  },
  "pane.focus.up": {
    "zh-CN": "聚焦当前窗格上方的会话窗格。",
    "zh-TW": "聚焦目前窗格上方的對話窗格。",
  },
  "pane.focus.down": {
    "zh-CN": "聚焦当前窗格下方的会话窗格。",
    "zh-TW": "聚焦目前窗格下方的對話窗格。",
  },
  "pane.focus.previous": {
    "zh-CN": "按阅读顺序聚焦上一个会话窗格。",
    "zh-TW": "依閱讀順序聚焦上一個對話窗格。",
  },
  "pane.focus.next": {
    "zh-CN": "按阅读顺序聚焦下一个会话窗格。",
    "zh-TW": "依閱讀順序聚焦下一個對話窗格。",
  },
  "pane.maximize.toggle": {
    "zh-CN": "最大化当前聚焦的会话窗格，或恢复其分屏布局。",
    "zh-TW": "最大化目前聚焦的對話窗格，或還原其分割版面配置。",
  },
  "pane.close": {
    "zh-CN": "当打开多个会话窗格时，关闭当前聚焦的会话窗格。",
    "zh-TW": "開啟多個對話窗格時，關閉目前聚焦的對話窗格。",
  },
  "logs.openServerDaemon": {
    "zh-CN": "打开本地桌面端、服务端与主机守护进程日志。",
    "zh-TW": "開啟本機桌面版、伺服器與主機背景程式日誌。",
  },
  "dataDirectory.open": {
    "zh-CN": "在系统文件管理器中显示 bb 数据目录。",
    "zh-TW": "在系統檔案管理員中顯示 bb 資料目錄。",
  },
  "notifications.open": {
    "zh-CN": "打开通知中心以查看并清理历史通知。",
    "zh-TW": "開啟通知中心以查看並清除歷史通知。",
  },
  "plugins.enterSafeMode": {
    "zh-CN": "暂停所有用户安装的插件并保留其启用状态；bb 内置插件继续运行。",
    "zh-TW": "暫停所有自行安裝的外掛並保留其啟用設定；bb 內建外掛繼續執行。",
  },
  "plugins.exitSafeMode": {
    "zh-CN": "重新启动进入安全模式前已启用的插件。",
    "zh-TW": "重新啟動進入安全模式前已啟用的外掛。",
  },
  "plugins.pruneCache": {
    "zh-CN": "清理由旧版本遗留、当前无已安装插件使用的缓存版本。",
    "zh-TW": "清理由舊版本遺留、目前無已安裝外掛使用的快取版本。",
  },
  "file.quickOpen": {
    "zh-CN": "在新的面板标签页中搜索当前会话的文件。",
    "zh-TW": "在新的面板分頁中搜尋目前對話的檔案。",
  },
  "terminal.open": {
    "zh-CN": "在右侧辅助面板中打开终端。",
    "zh-TW": "在右側輔助面板中開啟終端機。",
  },
  "terminal.find": {
    "zh-CN": "在当前聚焦的终端输出历史中搜索。",
    "zh-TW": "在目前聚焦的終端機輸出記錄中搜尋。",
  },
  "workspace.openPreferred": {
    "zh-CN": "在首选编辑器或终端中打开当前会话的工作目录。",
    "zh-TW": "在偏好編輯器或終端機中開啟目前對話的工作目錄。",
  },
  "composer.focus": {
    "zh-CN": "聚焦当前输入框并将光标移至末尾。",
    "zh-TW": "聚焦目前輸入框並將游標移至末尾。",
  },
  "modelPicker.toggle": {
    "zh-CN": "打开或关闭当前输入框的模型选择器。",
    "zh-TW": "開啟或關閉目前輸入框的模型選擇器。",
  },
  "modelPicker.cycleModel": {
    "zh-CN": "切换到当前服务商的下一个模型（到末尾后循环）。",
    "zh-TW": "切換至目前供應商的下一個模型（至末尾後循環）。",
  },
  "modelPicker.cycleModelBackward": {
    "zh-CN": "切换到当前服务商的上一个模型（到开头后循环）。",
    "zh-TW": "切換至目前供應商的上一個模型（至開頭後循環）。",
  },
  "modelPicker.cycleProvider": {
    "zh-CN": "切换到输入框的下一个服务商（到末尾后循环）。",
    "zh-TW": "切換至輸入框的下一個供應商（至末尾後循環）。",
  },
  "modelPicker.cycleProviderBackward": {
    "zh-CN": "切换到输入框的上一个服务商（到开头后循环）。",
    "zh-TW": "切換至輸入框的上一個供應商（至開頭後循環）。",
  },
  "modelPicker.cycleReasoning": {
    "zh-CN": "切换到更高一档支持的推理强度（到最高档后循环）。",
    "zh-TW": "切換至更高一檔支援的推理強度（至最高檔後循環）。",
  },
  "modelPicker.cycleReasoningBackward": {
    "zh-CN": "切换到更低一档支持的推理强度（到最低档后循环）。",
    "zh-TW": "切換至更低一檔支援的推理強度（至最低檔後循環）。",
  },
  "browser.focusLocation": {
    "zh-CN": "聚焦内置浏览器的地址栏。",
    "zh-TW": "聚焦內建瀏覽器的網址列。",
  },
  "browser.reload": {
    "zh-CN": "刷新当前活动的内置浏览器页面。",
    "zh-TW": "重新整理目前作用中的內建瀏覽器頁面。",
  },
  "browser.find": {
    "zh-CN": "打开当前内置浏览器页面的查找栏。",
    "zh-TW": "開啟目前內建瀏覽器頁面的尋找列。",
  },
  "question.submit": {
    "zh-CN": "触发问题卡片的“下一步”或“提交”按钮。",
    "zh-TW": "觸發問題卡片的「下一步」或「送出」按鈕。",
  },
  "question.previous": {
    "zh-CN": "在多问题卡片中显示上一道问题。",
    "zh-TW": "在多題問題卡片中顯示上一題。",
  },
  "question.next": {
    "zh-CN": "不提交当前回答并显示下一道问题。",
    "zh-TW": "不送出目前回答並顯示下一題。",
  },
  "question.cancel": {
    "zh-CN": "触发问题卡片的“取消”按钮。",
    "zh-TW": "觸發問題卡片的「取消」按鈕。",
  },
};

function registerLocalizedRecordNamespace(
  ns: string,
  entries: Readonly<
    Record<string, Readonly<Record<string, string>> | undefined>
  >,
): void {
  const bundlesByLocale = new Map<string, Record<string, string>>();
  for (const [key, translations] of Object.entries(entries)) {
    if (translations === undefined) continue;
    for (const [locale, text] of Object.entries(translations)) {
      let bundle = bundlesByLocale.get(locale);
      if (bundle === undefined) {
        bundle = {};
        bundlesByLocale.set(locale, bundle);
      }
      bundle[key] = text;
    }
  }
  for (const [locale, bundle] of bundlesByLocale) {
    appI18next.addResourceBundle(locale, ns, bundle, true, true);
  }
}

export const PALETTE_GROUPS_NS = "palette-groups";
export const PALETTE_COMMAND_LABELS_NS = "palette-command-labels";
export const PALETTE_COMMAND_DESCRIPTIONS_NS = "palette-command-descriptions";

registerLocalizedRecordNamespace(PALETTE_GROUPS_NS, GROUP_TRANSLATIONS);
registerLocalizedRecordNamespace(
  PALETTE_COMMAND_LABELS_NS,
  COMMAND_LABEL_TRANSLATIONS,
);
registerLocalizedRecordNamespace(
  PALETTE_COMMAND_DESCRIPTIONS_NS,
  COMMAND_DESCRIPTION_TRANSLATIONS,
);

export function localizeAppCommandGroupLabel(
  groupLabel: string,
  locale: string,
): string {
  return appI18next.t(groupLabel, {
    ns: PALETTE_GROUPS_NS,
    lng: locale,
    defaultValue: groupLabel,
  });
}

export function localizeAppCommandLabel(
  command: AppCommandId,
  englishLabel: string,
  locale: string,
): string {
  if (
    appI18next.exists(command, {
      ns: PALETTE_COMMAND_LABELS_NS,
      lng: locale,
    })
  ) {
    return appI18next.t(command, {
      ns: PALETTE_COMMAND_LABELS_NS,
      lng: locale,
      defaultValue: englishLabel,
    });
  }
  const openThreadMatch = /^Open thread (\d+)$/u.exec(englishLabel);
  if (openThreadMatch) {
    return commandPaletteI18n.translate(locale, "openThreadN", {
      index: openThreadMatch[1]!,
    });
  }
  const focusPaneMatch = /^Focus chat pane (\d+)$/u.exec(englishLabel);
  if (focusPaneMatch) {
    return commandPaletteI18n.translate(locale, "focusPaneN", {
      index: focusPaneMatch[1]!,
    });
  }
  const chooseAnswerMatch = /^Choose answer (\d+)$/u.exec(englishLabel);
  if (chooseAnswerMatch) {
    return commandPaletteI18n.translate(locale, "chooseAnswerN", {
      index: chooseAnswerMatch[1]!,
    });
  }
  return englishLabel;
}

export function localizeAppCommandDescription(
  command: AppCommandId,
  englishDescription: string,
  locale: string,
): string {
  if (
    appI18next.exists(command, {
      ns: PALETTE_COMMAND_DESCRIPTIONS_NS,
      lng: locale,
    })
  ) {
    return appI18next.t(command, {
      ns: PALETTE_COMMAND_DESCRIPTIONS_NS,
      lng: locale,
      defaultValue: englishDescription,
    });
  }
  const openThreadMatch = /^Open visible sidebar thread (\d+)\.$/u.exec(
    englishDescription,
  );
  if (openThreadMatch) {
    return commandPaletteI18n.translate(locale, "openThreadNDesc", {
      index: openThreadMatch[1]!,
    });
  }
  const focusPaneMatch = /^Focus chat pane (\d+) in reading order\.$/u.exec(
    englishDescription,
  );
  if (focusPaneMatch) {
    return commandPaletteI18n.translate(locale, "focusPaneNDesc", {
      index: focusPaneMatch[1]!,
    });
  }
  const chooseAnswerMatch =
    /^Choose visible answer (\d+) when bb asks a question\.$/u.exec(
      englishDescription,
    );
  if (chooseAnswerMatch) {
    return commandPaletteI18n.translate(locale, "chooseAnswerNDesc", {
      index: chooseAnswerMatch[1]!,
    });
  }
  return englishDescription;
}
