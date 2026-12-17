import { useCallback, useMemo } from "react";
import type { TypeaheadConfig } from "@/components/promptbox/ComposerBox";
import type { PromptMentionLinkResolver } from "@bb/client-core";
import type { PromptBoxAction } from "@/components/promptbox/ComposerBox";
import type { ProviderComposerAction } from "@bb/domain";
import type { ProviderCommand } from "@bb/server-contract";
import {
  buildProviderPromptActionProps,
  type ProviderCommandPanelAction,
  type ProviderCommandSuggestion,
} from "@bb/client-core";
import type { CommandSuggestionPanelCommand } from "@/hooks/useCommandSuggestions";
import { usePluginSlots, isThreadTab } from "@/lib/plugin-slots";
import { runPluginPanelAction } from "@/components/plugin/PluginPanelActions";
import { useAppNavigationHost } from "@/lib/app-navigation-host";
import { useBindPluginActionContext } from "@/lib/plugin-action-context-provider";
import { UNAVAILABLE_APP_PANEL_CONTROLLER } from "@/lib/app-fixed-tab-navigation";
import {
  SIDE_CHAT_COMMAND_NAME,
  SIDE_CHAT_PLUGIN_ID,
  SIDE_CHAT_PLUGIN_PANEL_ACTION_ID,
} from "@/lib/side-chat-plugin";
import { usePromptMentionTriggers } from "@/hooks/usePromptMentions";

interface UseComposerTypeaheadArgs {
  projectId: string;
  mentionsProjectId?: string;
  providerId: string;
  commandScope?: "new-thread" | "thread";
  environmentId: string | null;
  currentThreadId: string;
  selectedProviderComposerActions:
    | readonly ProviderComposerAction[]
    | undefined;
  threadProviderCommands?: readonly ProviderCommand[] | null;
  builtinCommands?: readonly ProviderCommandSuggestion[];
  resolveMentionLink: PromptMentionLinkResolver;
  sideChatCommand?: { enabled: boolean };
}

interface UseComposerTypeaheadResult {
  typeaheadConfig: TypeaheadConfig;
  promptActions: readonly PromptBoxAction[];
}

export function useComposerTypeahead({
  projectId,
  mentionsProjectId,
  providerId,
  commandScope = "thread",
  environmentId,
  currentThreadId,
  selectedProviderComposerActions,
  threadProviderCommands,
  builtinCommands,
  resolveMentionLink,
  sideChatCommand,
}: UseComposerTypeaheadArgs): UseComposerTypeaheadResult {
  const mentionTriggers = usePromptMentionTriggers();
  const providerPromptActions = useMemo(
    () => buildProviderPromptActionProps(selectedProviderComposerActions ?? []),
    [selectedProviderComposerActions],
  );
  const { promptActions, skillsTriggers } = providerPromptActions;
  const mentionSourceProjectId = mentionsProjectId ?? projectId;
  const host = useAppNavigationHost();
  const { panel } = host;
  const bindActionContext = useBindPluginActionContext();
  const { tabs } = usePluginSlots();
  const threadPanelActions = useMemo(
    () =>
      tabs.filter(isThreadTab).filter((tab) => tab.availability === "action"),
    [tabs],
  );
  const panelCommands = useMemo<
    readonly CommandSuggestionPanelCommand[] | undefined
  >(() => {
    if (
      sideChatCommand?.enabled !== true ||
      panel === UNAVAILABLE_APP_PANEL_CONTROLLER
    )
      return undefined;
    const action = threadPanelActions.find(
      (candidate) =>
        candidate.pluginId === SIDE_CHAT_PLUGIN_ID &&
        candidate.id === SIDE_CHAT_PLUGIN_PANEL_ACTION_ID,
    );
    return action
      ? [
          {
            name: SIDE_CHAT_COMMAND_NAME,
            pluginId: action.pluginId,
            actionId: action.id,
            description: action.title,
          },
        ]
      : undefined;
  }, [panel, sideChatCommand?.enabled, threadPanelActions]);
  const handlePanelAction = useCallback(
    (target: ProviderCommandPanelAction): boolean => {
      if (panel === UNAVAILABLE_APP_PANEL_CONTROLLER) return false;
      const action = threadPanelActions.find(
        (candidate) =>
          candidate.pluginId === target.pluginId &&
          candidate.id === target.actionId,
      );
      if (!action) return false;
      runPluginPanelAction({
        action,
        actionContext: bindActionContext(action.pluginId, () => host),
        context: {
          kind: "thread",
          threadId: currentThreadId,
          environment: environmentId === null ? null : { id: environmentId },
        },
      });
      return true;
    },
    [
      bindActionContext,
      currentThreadId,
      environmentId,
      host,
      panel,
      threadPanelActions,
    ],
  );

  const typeaheadConfig = useMemo<TypeaheadConfig>(
    () => ({
      mention: {
        triggers: mentionTriggers,
        source: {
          projectId: mentionSourceProjectId,
          currentThreadId,
          environmentId,
          threadStorageThreadId: currentThreadId,
        },
        resolveLink: resolveMentionLink,
      },
      command: {
        onPanelAction: handlePanelAction,
        source: {
          projectId,
          providerId,
          commandScope,
          skillsTriggers,
          promptActions,
          panelCommands,
          threadProviderCommands: threadProviderCommands ?? null,
          ...(builtinCommands === undefined ? {} : { builtinCommands }),
          environmentId,
        },
      },
    }),
    [
      builtinCommands,
      commandScope,
      handlePanelAction,
      panelCommands,
      currentThreadId,
      environmentId,
      mentionSourceProjectId,
      mentionTriggers,
      projectId,
      promptActions,
      providerId,
      resolveMentionLink,
      skillsTriggers,
      threadProviderCommands,
    ],
  );

  return { typeaheadConfig, promptActions };
}
