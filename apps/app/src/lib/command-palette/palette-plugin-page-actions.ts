import {
  DEFAULT_LOCALE,
  type PluginLocaleCatalog,
  type SupportedLocale,
} from "@bb/domain";
import { getDocumentLocale } from "@bb/shared-ui/lib/document-locale";
import type { PluginNavPanelSlot } from "@/lib/plugin-slots";
import {
  getPluginLocalesSnapshot,
  localizePluginNavPanelTitle,
} from "@/lib/plugin-locales";
import { getPluginPanelRoutePath } from "@/lib/route-paths";
import type { PaletteAction } from "./palette-action";
import { commandPaletteI18n } from "./palette-i18n";

interface BuildPluginPagePaletteActionsArgs {
  navigate: (path: string) => void;
  panels: readonly PluginNavPanelSlot[];
  locale?: SupportedLocale;
  pluginLocales?: Readonly<Record<string, PluginLocaleCatalog>>;
}

export function buildPluginPagePaletteActions(
  args: BuildPluginPagePaletteActionsArgs,
): PaletteAction[] {
  const locale = args.locale ?? getDocumentLocale();
  const pluginLocales = args.pluginLocales ?? getPluginLocalesSnapshot();
  return args.panels
    .filter((panel) => panel.experimental_hideFromNavigation !== true)
    .map((panel) => {
      const title =
        locale === DEFAULT_LOCALE
          ? panel.title
          : localizePluginNavPanelTitle(
              panel.pluginId,
              panel.id,
              panel.title,
              pluginLocales,
            );
      return {
        id: `plugin-page:${panel.pluginId}/${panel.id}`,
        bucket: "Plugins" as const,
        group: commandPaletteI18n.translate(locale, "pluginPagesGroup"),
        title,
        ...(locale !== DEFAULT_LOCALE
          ? { aliases: [panel.title, "Plugin pages"] }
          : {}),
        shortcut: null,
        run: () =>
          args.navigate(
            getPluginPanelRoutePath({
              pluginId: panel.pluginId,
              path: panel.path,
            }),
          ),
      };
    });
}
