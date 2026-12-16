export interface PluginSuccession {
  predecessor: string;
  successor: string | null;
  settings?: readonly string[];
  kv?: readonly string[];
}

export const PLUGIN_SUCCESSIONS: readonly PluginSuccession[] = [
  { predecessor: "thread-search", successor: null },
  { predecessor: "composer-tools", successor: "bb--composer" },
  { predecessor: "todo", successor: "todo" },
  { predecessor: "bookmarks", successor: "bookmarks" },
  {
    predecessor: "acp-extensions",
    successor: "provider-acp",
    settings: ["customAgents", "preferBundledAgy"],
  },
  {
    predecessor: "thread-list-extras",
    successor: "thread-list",
    kv: [
      "migration:ui-preferences:v1",
      "preference:showProviderIcons",
      "preference:dateGrouping",
      "preference:separateAutomationThreads",
      "preference:threadLifecycles",
      "preference:organizationMode",
      "preference:environmentGrouping",
      "preference:groupByReadStatus",
      "preference:chronologicalSort",
      "preference:sortDirection",
      "preference:sectionOrder",
      "preference:manualSectionOrder",
      "preference:machineSectionOrder",
      "preference:contributionGroupOrder",
      "preference:hiddenGroups",
      "preference:rowActions",
      "preference:collapsedSections",
      "preference:collapsedProjects",
      "preference:collapsedThreads",
      "preference:collapsedEnvironments",
      "preference:collapsedThreadSections",
      "preference:collapsedMachines",
      "preference:collapsedContributionGroups",
    ],
  },
];

export function builtinSourceId(pluginId: string): string {
  return PLUGIN_SUCCESSIONS.some(
    (rule) => rule.predecessor === pluginId && rule.successor === pluginId,
  )
    ? `bb:${pluginId}`
    : "bb";
}
