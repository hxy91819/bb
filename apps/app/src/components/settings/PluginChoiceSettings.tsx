import { useAtom, type WritableAtom } from "jotai";
import type { SetStateAction } from "react";
import {
  diffRendererProviderAtom,
  sourceCodeRendererProviderAtom,
} from "@/components/code/codeRendererProvider";
import { threadHeaderTitleProviderAtom } from "@/components/plugin/PluginThreadHeaderTitle";
import { threadRailOutlineProviderAtom } from "@/components/plugin/thread-rail-outline-pick";
import { composerRendererProviderAtom } from "@/components/promptbox/composer-provider";
import { sidebarNavigationProviderAtom } from "@/components/sidebar/sidebarNavigationProvider";
import { threadListProviderAtom } from "@/components/sidebar/threadListProvider";
import { createAppI18n } from "@/lib/i18n/create-namespace";
import { SettingsSection } from "@bb/shared-ui/settings-section";
import {
  fileOpenerByFilenameAtom,
  fileOpenerPreferenceAtom,
} from "@/lib/file-opener-preference";
import {
  codeFencePicksAtom,
  messageDirectivePicksAtom,
  MARKDOWN_SETTINGS_TITLE,
  FILE_OPENERS_TITLE,
} from "@/lib/plugin-choice-picks";
import {
  AUTOMATIC_REPLACEMENT_PROVIDER,
  NO_AUTOMATIC_RULE,
  PLUGIN_ONLY_RULE,
  replacementProviderKey,
  REPLACEMENT_RULE,
  type ExclusiveRule,
} from "@/lib/plugin-replacement-preference";
import { getPluginDisplayName } from "@/lib/plugin-logos";
import { usePluginSlotKind } from "@/lib/plugin-slots";
import {
  ReplacementProviderSetting,
  type BuiltInChoice,
} from "./ReplacementProviderSetting";

interface ChoiceClaimant {
  pluginId: string;
  id: string;
  title: string;
  description?: string;
}

type StringPickAtom = WritableAtom<string, [SetStateAction<string>], void>;
type PickMapAtom = WritableAtom<
  Readonly<Record<string, string>>,
  [SetStateAction<Readonly<Record<string, string>>>],
  void
>;

interface SlotChoice {
  kind: "slot";
  anchor: string;
  label: string;
  description: string;
  claimants: readonly ChoiceClaimant[];
  atom: StringPickAtom;
  rule: ExclusiveRule;
  builtIn: BuiltInChoice | null;
}

interface KeyedChoice {
  kind: "keyed";
  noun: (keys: readonly string[]) => string;
  description: string | null;
  claimantsByKey: ReadonlyMap<string, readonly ChoiceClaimant[]>;
  atom: PickMapAtom;
  rule: ExclusiveRule;
  builtIn: BuiltInChoice | null;
}

const pluginChoiceI18n = createAppI18n(
  "components-settings-plugin-choice-settings",
  {
    en: {
      bbBuiltIn: "bb (built-in)",
      builtInPreview: "Built-in preview",
      builtInPreviewDesc: "bb's file preview.",
      builtInCodeBlockDesc: "bb's code block.",
      showAsText: "Show as text",
      showAsTextDesc: "Shows the directive's source text.",
      navigationLabel: "Navigation",
      navigationDesc:
        "What draws New thread, Plugins, Skills, and plugin pages in the sidebar.",
      threadListLabel: "Sidebar thread list",
      threadListDesc: "Which plugin draws your threads in the sidebar.",
      sourceCodeLabel: "Source code",
      sourceCodeDesc: "Source files in the file preview and plugin views.",
      sourceCodeBuiltInDesc:
        "Syntax highlighting and gutters from the bb code theme.",
      diffsLabel: "Diffs",
      diffsDesc: "File diffs in threads, the diff panel, and plugin views.",
      diffsBuiltInDesc: "Unified and split diffs from the bb code theme.",
      composerLabel: "Composer",
      composerDesc:
        "The prompt box in threads, the New thread screen, and message editors.",
      threadHeaderLabel: "Thread header title",
      threadHeaderDesc: "The thread title at the top of a thread.",
      threadHeaderBuiltInDesc: "The thread's name, renamed in place.",
      threadOutlineLabel: "Thread outline",
      threadOutlineDesc: "The outline of your messages beside a thread.",
      threadOutlineBuiltInDesc:
        "A rail of your messages that jumps to each one.",
      extFilesNoun: "{extensions} files",
      namedFilesNoun: "Files named {names}",
      codeBlocksNoun: "{languages} code blocks",
      directivesNoun: "{directives} directives",
      pluginForAria: "Plugin for {label}",
      fileOpenersTitle: "File openers",
      fileOpenersDesc:
        "Automatically use matching plugins, or choose a viewer for each file type. Right-click a file link for a one-off choice.",
      markdownTitle: "Markdown",
      markdownDesc:
        "Choose how code blocks and directives are rendered in Markdown.",
    },
    "zh-CN": {
      bbBuiltIn: "bb（内置）",
      builtInPreview: "内置预览",
      builtInPreviewDesc: "bb 默认文件预览器。",
      builtInCodeBlockDesc: "bb 默认代码块。",
      showAsText: "作为纯文本显示",
      showAsTextDesc: "直接显示指令的原始文本。",
      navigationLabel: "导航栏",
      navigationDesc: "负责绘制侧边栏的新建会话、插件、技能与插件页面入口。",
      threadListLabel: "侧边栏会话列表",
      threadListDesc: "选择在侧边栏渲染会话列表的插件。",
      sourceCodeLabel: "源代码查看器",
      sourceCodeDesc: "文件预览与插件视图中的源代码展示。",
      sourceCodeBuiltInDesc: "使用 bb 代码主题的语法高亮与行号栏。",
      diffsLabel: "差异对比",
      diffsDesc: "会话内、差异面板与插件视图中的文件差异对比。",
      diffsBuiltInDesc: "使用 bb 代码主题的统一视图与并排分屏对比。",
      composerLabel: "消息输入框",
      composerDesc: "会话内、新建会话页及消息编辑时的输入组件。",
      threadHeaderLabel: "会话顶部标题",
      threadHeaderDesc: "显示在会话页面顶部的标题组件。",
      threadHeaderBuiltInDesc: "显示会话名称并支持原地重命名。",
      threadOutlineLabel: "会话消息大纲",
      threadOutlineDesc: "显示在会话侧旁的消息导航大纲。",
      threadOutlineBuiltInDesc: "支持点击快速跳转的消息侧栏大纲。",
      extFilesNoun: "{extensions} 文件",
      namedFilesNoun: "名为 {names} 的文件",
      codeBlocksNoun: "{languages} 代码块",
      directivesNoun: "{directives} 指令",
      pluginForAria: "{label} 使用的插件",
      fileOpenersTitle: "文件打开方式",
      fileOpenersDesc:
        "自动使用匹配的插件，或为每种文件类型指定查看器。右键点击文件链接可临时单次选择打开方式。",
      markdownTitle: "Markdown 渲染",
      markdownDesc: "选择 Markdown 中代码块与自定义指令的渲染方式。",
    },
    "zh-TW": {
      bbBuiltIn: "bb（內建）",
      builtInPreview: "內建預覽",
      builtInPreviewDesc: "bb 預設檔案預覽器。",
      builtInCodeBlockDesc: "bb 預設程式碼區塊。",
      showAsText: "以純文字顯示",
      showAsTextDesc: "直接顯示指令的原始文字。",
      navigationLabel: "導覽列",
      navigationDesc: "負責繪製側邊欄的新對話、外掛、技能與外掛頁面入口。",
      threadListLabel: "側邊欄對話清單",
      threadListDesc: "選擇在側邊欄繪製對話清單的外掛。",
      sourceCodeLabel: "原始碼檢視器",
      sourceCodeDesc: "檔案預覽與外掛檢視中的原始碼顯示。",
      sourceCodeBuiltInDesc: "使用 bb 程式碼主題的語法突顯與行號欄。",
      diffsLabel: "差異對比",
      diffsDesc: "對話內、差異面板與外掛檢視中的檔案差異對比。",
      diffsBuiltInDesc: "使用 bb 程式碼主題的整合檢視與並排分割對比。",
      composerLabel: "訊息輸入框",
      composerDesc: "對話內、新對話頁面及訊息編輯時的輸入元件。",
      threadHeaderLabel: "對話頂部標題",
      threadHeaderDesc: "顯示在對話頁面頂部的標題元件。",
      threadHeaderBuiltInDesc: "顯示對話名稱並支援原地重新命名。",
      threadOutlineLabel: "對話訊息大綱",
      threadOutlineDesc: "顯示在對話側旁的訊息導覽大綱。",
      threadOutlineBuiltInDesc: "支援點擊快速跳轉的訊息側欄大綱。",
      extFilesNoun: "{extensions} 檔案",
      namedFilesNoun: "名為 {names} 的檔案",
      codeBlocksNoun: "{languages} 程式碼區塊",
      directivesNoun: "{directives} 指令",
      pluginForAria: "{label} 使用的外掛",
      fileOpenersTitle: "檔案開啟方式",
      fileOpenersDesc:
        "自動使用相符的外掛，或為每種檔案類型指定檢視器。對檔案連結按右鍵可單次選擇開啟方式。",
      markdownTitle: "Markdown 算繪",
      markdownDesc: "選擇 Markdown 中程式碼區塊與自訂指令的算繪方式。",
    },
  },
);

function groupByKey<Registration extends { pluginId: string; id: string }>(
  registrations: readonly Registration[],
  keysOf: (registration: Registration) => readonly string[],
  titleOf: (registration: Registration, key: string) => ChoiceClaimant,
): ReadonlyMap<string, readonly ChoiceClaimant[]> {
  const grouped = new Map<string, ChoiceClaimant[]>();
  for (const registration of registrations) {
    for (const key of keysOf(registration)) {
      const claimants = grouped.get(key) ?? [];
      claimants.push(titleOf(registration, key));
      grouped.set(key, claimants);
    }
  }
  return grouped;
}

export interface PluginChoices {
  slots: readonly SlotChoice[];
  fileOpeners: KeyedChoice;
  fileOpenerFilenames: KeyedChoice;
  codeFences: KeyedChoice;
  directives: KeyedChoice;
}

export function usePluginChoices(): PluginChoices {
  const { t } = pluginChoiceI18n.useTranslate();
  const bbBuiltIn = t("bbBuiltIn");
  const navigations = usePluginSlotKind("experimentalSidebarNavigations");
  const threadLists = usePluginSlotKind("threadLists");
  const composers = usePluginSlotKind("composers");
  const diffRenderers = usePluginSlotKind("diffRenderers");
  const sourceCodeRenderers = usePluginSlotKind("sourceCodeRenderers");
  const threadHeaderTitles = usePluginSlotKind("threadHeaderTitles");
  const threadRailOutlines = usePluginSlotKind("threadRailOutlines");
  const fileOpenerSlots = usePluginSlotKind("fileOpeners");
  const codeFenceRenderers = usePluginSlotKind("codeFenceRenderers");
  const messageDirectives = usePluginSlotKind("messageDirectives");

  const slots: SlotChoice[] = [
    {
      kind: "slot",
      anchor: "Navigation",
      label: t("navigationLabel"),
      description: t("navigationDesc"),
      claimants: navigations,
      atom: sidebarNavigationProviderAtom,
      rule: PLUGIN_ONLY_RULE,
      builtIn: null,
    },
    {
      kind: "slot",
      anchor: "Sidebar thread list",
      label: t("threadListLabel"),
      description: t("threadListDesc"),
      claimants: threadLists,
      atom: threadListProviderAtom,
      rule: PLUGIN_ONLY_RULE,
      builtIn: null,
    },
    {
      kind: "slot",
      anchor: "Source code",
      label: t("sourceCodeLabel"),
      description: t("sourceCodeDesc"),
      claimants: sourceCodeRenderers,
      atom: sourceCodeRendererProviderAtom,
      rule: REPLACEMENT_RULE,
      builtIn: {
        title: bbBuiltIn,
        description: t("sourceCodeBuiltInDesc"),
      },
    },
    {
      kind: "slot",
      anchor: "Diffs",
      label: t("diffsLabel"),
      description: t("diffsDesc"),
      claimants: diffRenderers,
      atom: diffRendererProviderAtom,
      rule: REPLACEMENT_RULE,
      builtIn: {
        title: bbBuiltIn,
        description: t("diffsBuiltInDesc"),
      },
    },
    {
      kind: "slot",
      anchor: "Composer",
      label: t("composerLabel"),
      description: t("composerDesc"),
      claimants: composers,
      atom: composerRendererProviderAtom,
      rule: PLUGIN_ONLY_RULE,
      builtIn: null,
    },
    {
      kind: "slot",
      anchor: "Thread header title",
      label: t("threadHeaderLabel"),
      description: t("threadHeaderDesc"),
      claimants: threadHeaderTitles.map((slot) => ({
        pluginId: slot.pluginId,
        id: slot.id,
        title: getPluginDisplayName(slot.pluginId),
      })),
      atom: threadHeaderTitleProviderAtom,
      rule: REPLACEMENT_RULE,
      builtIn: {
        title: bbBuiltIn,
        description: t("threadHeaderBuiltInDesc"),
      },
    },
    {
      kind: "slot",
      anchor: "Thread outline",
      label: t("threadOutlineLabel"),
      description: t("threadOutlineDesc"),
      claimants: threadRailOutlines.map((slot) => ({
        pluginId: slot.pluginId,
        id: slot.id,
        title: getPluginDisplayName(slot.pluginId),
      })),
      atom: threadRailOutlineProviderAtom,
      rule: REPLACEMENT_RULE,
      builtIn: {
        title: bbBuiltIn,
        description: t("threadOutlineBuiltInDesc"),
      },
    },
  ];

  const fileOpeners: KeyedChoice = {
    kind: "keyed",
    noun: (keys) =>
      t("extFilesNoun", {
        extensions: keys.map((key) => `.${key}`).join(", "),
      }),
    description: null,
    claimantsByKey: groupByKey(
      fileOpenerSlots,
      (opener) => opener.extensions,
      (opener) => opener,
    ),
    atom: fileOpenerPreferenceAtom,
    rule: REPLACEMENT_RULE,
    builtIn: {
      title: t("builtInPreview"),
      description: t("builtInPreviewDesc"),
    },
  };
  const fileOpenerFilenames: KeyedChoice = {
    ...fileOpeners,
    noun: (keys) => t("namedFilesNoun", { names: keys.join(", ") }),
    claimantsByKey: groupByKey(
      fileOpenerSlots,
      (opener) => opener.filenames,
      (opener) => opener,
    ),
    atom: fileOpenerByFilenameAtom,
  };
  const codeFences: KeyedChoice = {
    kind: "keyed",
    noun: (keys) => t("codeBlocksNoun", { languages: keys.join(", ") }),
    description: null,
    claimantsByKey: groupByKey(
      codeFenceRenderers,
      (renderer) => renderer.languages,
      (renderer) => ({
        pluginId: renderer.pluginId,
        id: renderer.id,
        title: getPluginDisplayName(renderer.pluginId),
      }),
    ),
    atom: codeFencePicksAtom,
    rule: REPLACEMENT_RULE,
    builtIn: { title: bbBuiltIn, description: t("builtInCodeBlockDesc") },
  };
  const directives: KeyedChoice = {
    kind: "keyed",
    noun: (keys) =>
      t("directivesNoun", {
        directives: keys.map((key) => `::${key}`).join(", "),
      }),
    description: null,
    claimantsByKey: groupByKey(
      messageDirectives,
      (directive) => [directive.id],
      (directive) => ({
        pluginId: directive.pluginId,
        id: directive.id,
        title: getPluginDisplayName(directive.pluginId),
      }),
    ),
    atom: messageDirectivePicksAtom,
    rule: NO_AUTOMATIC_RULE,
    builtIn: {
      title: t("showAsText"),
      description: t("showAsTextDesc"),
    },
  };

  return {
    slots: slots.filter(
      (slot) => slot.claimants.length + (slot.builtIn === null ? 0 : 1) >= 2,
    ),
    fileOpeners,
    fileOpenerFilenames,
    codeFences,
    directives,
  };
}

export function hasKeyedChoices(choice: KeyedChoice): boolean {
  return choice.claimantsByKey.size > 0;
}

export function PluginSlotChoiceRows() {
  const { slots } = usePluginChoices();
  return slots.map((choice) => (
    <SlotChoiceRow key={choice.anchor} choice={choice} />
  ));
}

export function FileOpenerChoicesSection() {
  const { t } = pluginChoiceI18n.useTranslate();
  const { fileOpeners, fileOpenerFilenames } = usePluginChoices();
  if (!hasKeyedChoices(fileOpeners) && !hasKeyedChoices(fileOpenerFilenames)) {
    return null;
  }
  return (
    <SettingsSection
      anchor={FILE_OPENERS_TITLE}
      title={t("fileOpenersTitle")}
      description={t("fileOpenersDesc")}
    >
      <div className="space-y-5">
        <KeyedChoiceRows choice={fileOpeners} />
        <KeyedChoiceRows choice={fileOpenerFilenames} />
      </div>
    </SettingsSection>
  );
}

export function MarkdownRendererChoicesSection() {
  const { t } = pluginChoiceI18n.useTranslate();
  const { codeFences, directives } = usePluginChoices();
  if (!hasKeyedChoices(codeFences) && !hasKeyedChoices(directives)) {
    return null;
  }
  return (
    <SettingsSection
      anchor={MARKDOWN_SETTINGS_TITLE}
      title={t("markdownTitle")}
      description={t("markdownDesc")}
    >
      <div className="space-y-5">
        <KeyedChoiceRows choice={codeFences} />
        <KeyedChoiceRows choice={directives} />
      </div>
    </SettingsSection>
  );
}

function SlotChoiceRow({ choice }: { choice: SlotChoice }) {
  const [value, setValue] = useAtom(choice.atom);
  return (
    <ReplacementProviderSetting
      anchor={choice.anchor}
      label={choice.label}
      description={choice.description}
      triggerAriaLabel={choice.label}
      builtIn={choice.builtIn}
      rule={choice.rule}
      slots={choice.claimants}
      value={value}
      onSelect={setValue}
    />
  );
}

function claimantSetKey(claimants: readonly ChoiceClaimant[]): string {
  return claimants.map(replacementProviderKey).join("\n");
}

function KeyedChoiceRows({ choice }: { choice: KeyedChoice }) {
  const { t } = pluginChoiceI18n.useTranslate();
  const [picks, setPicks] = useAtom(choice.atom);
  const groups = new Map<
    string,
    { keys: string[]; claimants: readonly ChoiceClaimant[]; pick: string }
  >();
  for (const [key, claimants] of [...choice.claimantsByKey].sort(
    ([left], [right]) => left.localeCompare(right),
  )) {
    const pick = picks[key] ?? AUTOMATIC_REPLACEMENT_PROVIDER;
    const groupKey = `${claimantSetKey(claimants)}\n${pick}`;
    const group = groups.get(groupKey);
    if (group === undefined) {
      groups.set(groupKey, { keys: [key], claimants, pick });
    } else {
      group.keys.push(key);
    }
  }
  return [...groups.values()].map((group) => {
    const label = choice.noun(group.keys);
    return (
      <ReplacementProviderSetting
        key={group.keys.join(",")}
        label={label}
        description={choice.description}
        triggerAriaLabel={t("pluginForAria", { label })}
        builtIn={choice.builtIn}
        rule={
          choice.rule.automatic === "none" && group.claimants.length === 1
            ? { ...choice.rule, automatic: "ranked" }
            : choice.rule
        }
        slots={group.claimants}
        value={group.pick}
        onSelect={(selection) =>
          setPicks((previous) => {
            const next = { ...previous };
            for (const key of group.keys) {
              if (selection === AUTOMATIC_REPLACEMENT_PROVIDER) {
                delete next[key];
              } else {
                next[key] = selection;
              }
            }
            return next;
          })
        }
      />
    );
  });
}
