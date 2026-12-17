import {
  getDocumentLocale,
  type SharedUiLocale,
} from "@bb/shared-ui/lib/document-locale";
import { pluginsI18n } from "./plugins-i18n";

export const PLUGINS_BROWSE_DESCRIPTION =
  "Discover plugins for bb. Install one, or describe your own and build it from a prompt.";

export const PLUGINS_INSTALLED_DESCRIPTION =
  "The plugins installed on this bb host. Turn one on or off, apply updates, or open it for settings and details.";

export function getPluginsBrowseDescription(
  locale: SharedUiLocale = getDocumentLocale(),
): string {
  return pluginsI18n.translate(locale, "browseDescription");
}

export function getPluginsInstalledDescription(
  locale: SharedUiLocale = getDocumentLocale(),
): string {
  return pluginsI18n.translate(locale, "installedDescription");
}
