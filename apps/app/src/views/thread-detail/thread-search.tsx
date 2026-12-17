import type { ExperimentalPanelController } from "@get-bb/plugin-sdk";
import { Icon } from "@bb/shared-ui/icon";
import { lazyComponent } from "@/lib/lazy-component";
import type {
  PluginCommandPaletteActionSlot,
  PluginThreadTabSlot,
} from "@/lib/plugin-slots";

export const searchId = "thread-search";
export const searchPanels = new Map<
  string,
  { focus(): void; move(direction: 1 | -1): void }
>();
const title = "Find in conversation";
const actionId = "find";
const Panel = lazyComponent(() => import("./ConversationSearch"));

const tab = {
  id: actionId,
  context: { kind: "thread" },
  availability: "action",
} as const;
function openSearch(threadId: string, panel: ExperimentalPanelController) {
  if (panel.openTab({ tab })) searchPanels.get(threadId)?.focus();
}
export function SearchButton({
  threadId,
  panel,
}: {
  threadId: string;
  panel: ExperimentalPanelController;
}) {
  return (
    <button
      type="button"
      className="inline-flex size-7 items-center justify-center rounded hover:bg-state-hover"
      aria-label={title}
      onClick={() => {
        openSearch(threadId, panel);
      }}
    >
      <Icon name="Search" />
    </button>
  );
}

const owner = { pluginId: searchId, generation: 0 };
export const searchTab = {
  ...owner,
  ...tab,
  title,
  icon: "Search",
  layout: "flush",
  component: Panel,
} satisfies PluginThreadTabSlot;

const modifiers = { mod: true, control: false, meta: false, alt: false };
export const searchCommands: PluginCommandPaletteActionSlot[] = [
  {
    ...owner,
    target: "app",
    id: actionId,
    title,
    defaultShortcut: { ...modifiers, key: "f", shift: true },
    isAvailable: ({ threadId }) => threadId !== null,
    run: ({ threadId, panel }) => {
      if (threadId) openSearch(threadId, panel);
    },
  },
];
for (const [id, direction] of [
  ["next", 1],
  ["previous", -1],
] as const) {
  searchCommands.push({
    ...owner,
    target: "app",
    id,
    title: `Conversation search: ${id} matching message`,
    defaultShortcut: { ...modifiers, key: "g", shift: direction < 0 },
    isAvailable: ({ threadId }) =>
      threadId !== null && searchPanels.has(threadId),
    run: ({ threadId }) => {
      if (threadId) searchPanels.get(threadId)?.move(direction);
    },
  });
}
